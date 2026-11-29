// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ConversationTurnResponse } from "../api/types";
import type { Conversation, Turn } from "./useHistoryStore";
import { serverMillis, toMillis } from "./useServerHistory";

/**
 * A conversation is a tree of turns. Each turn follows a parent turn; turns
 * that share a parent are versions of one message, so editing a message adds a sibling and leaves the
 * old version, and everything after it, as another branch. One branch shows at a time: the path from
 * a tip turn up to the root, by default from the newest turn.
 */

/** One message on the branch being shown, with the other versions of it. */
interface BranchStep {
  turn: Turn;
  /** Every version of this message (turns with the same parent), oldest first; includes `turn`. */
  versions: Turn[];
  /** Where `turn` sits in `versions`. */
  index: number;
}

/**
 * The turn each turn follows, by job id (null for a first turn). An edit sits beside the turn it
 * replaced, whatever parent was recorded for it. Otherwise the recorded parent, when it is a turn of
 * this conversation; failing that (a turn recorded before parents were, or one sent from an older
 * version of this page), the turn before it, as the server does.
 */
function parentMap(turns: Turn[]): Map<string, string | null> {
  const ids = new Set(turns.map((t) => t.jobId));
  const parents = new Map<string, string | null>();
  turns.forEach((turn, i) => {
    const replaced = turn.editOfJobId ?? turn.variantOf;
    let parent: string | null;
    if (replaced && parents.has(replaced)) parent = parents.get(replaced) ?? null;
    else if (turn.parentJobId === null) parent = null;
    else if (turn.parentJobId && ids.has(turn.parentJobId) && turn.parentJobId !== turn.jobId) parent = turn.parentJobId;
    else parent = i > 0 ? turns[i - 1].jobId : null;
    parents.set(turn.jobId, parent);
  });
  return parents;
}

/**
 * When each turn was made, for ordering, by job id. The server's clock wherever it is known: its
 * created_at, else the run's started_at. A browser's clock can be off, and turns come from several
 * browsers, so comparing them would pick the wrong newest branch. The browser's time is the
 * fallback, for a turn the server hasn't timed yet (just sent, still queued): as this page adds its
 * turns as they are sent, such a turn is never taken as older than the turns listed before it.
 */
function turnTimes(turns: Turn[]): Map<string, number> {
  const times = new Map<string, number>();
  let floor = -Infinity;
  for (const t of turns) {
    const time = t.serverCreatedAt ?? t.serverStartedAt ?? Math.max(t.createdAt, floor);
    times.set(t.jobId, time);
    floor = Math.max(floor, time);
  }
  return times;
}

/** The turns oldest first, by turnTimes; turns at the same time keep their order. */
function byTime(turns: Turn[]): Turn[] {
  const times = turnTimes(turns);
  return [...turns].sort((a, b) => (times.get(a.jobId) ?? 0) - (times.get(b.jobId) ?? 0));
}

/** The newest turn: the default tip. */
function newest(turns: Turn[]): Turn | undefined {
  const ordered = byTime(turns);
  return ordered[ordered.length - 1];
}

/** The newest turn among `jobId` and everything below it: where switching to that version lands. */
export function newestUnder(turns: Turn[], jobId: string): string {
  const parents = parentMap(turns);
  const under = (id: string): boolean => {
    const seen = new Set<string>();
    for (let cur: string | null | undefined = id; cur; cur = parents.get(cur)) {
      if (cur === jobId) return true;
      if (seen.has(cur)) return false;
      seen.add(cur);
    }
    return false;
  };
  const ordered = byTime(turns);
  for (let i = ordered.length - 1; i >= 0; i--) if (under(ordered[i].jobId)) return ordered[i].jobId;
  return jobId;
}

/** The branch ending at `tipJobId` (the newest turn when unset or unknown), root first. */
export function branchPath(turns: Turn[], tipJobId?: string | null): BranchStep[] {
  const tip = turns.find((t) => t.jobId === tipJobId) ?? newest(turns);
  if (!tip) return [];
  const parents = parentMap(turns);
  const byId = new Map(turns.map((t) => [t.jobId, t]));
  const children = new Map<string | null, Turn[]>();
  for (const t of byTime(turns)) {
    const p = parents.get(t.jobId) ?? null;
    children.set(p, [...(children.get(p) ?? []), t]);
  }
  const path: BranchStep[] = [];
  const seen = new Set<string>();
  for (let cur: Turn | undefined = tip; cur && !seen.has(cur.jobId); ) {
    seen.add(cur.jobId);
    const parent: string | null = parents.get(cur.jobId) ?? null;
    const versions = children.get(parent) ?? [cur];
    path.push({ turn: cur, versions, index: versions.indexOf(cur) });
    cur = parent ? byId.get(parent) : undefined;
  }
  return path.reverse();
}

/** The turns of the branch being shown, root first (for export, sharing and the message count). */
export function branchTurns(conversation: Conversation, tipJobId?: string | null): Turn[] {
  return branchPath(conversation.turns, tipJobId).map((s) => s.turn);
}

/** What a new message sends to sit after the branch being shown. */
interface FollowUp {
  /** The completed chat reply whose agent session the message continues. */
  resumeFrom?: Turn;
  /**
   * Set when nothing on the branch can be continued and it starts with a chat message (whose first
   * reply failed or was stopped): the new message is sent as another version of that first message,
   * so the server files it on this branch rather than after the conversation's newest turn.
   */
  replaces?: Turn;
}

/**
 * Where a follow-up continues from: the tip of the branch being shown when it is a completed chat reply,
 * else the latest completed chat reply above it (the server has no session for a turn that did not
 * finish, and a ticket run cannot be continued).
 */
export function followUpPoint(conversation: Conversation, tipJobId?: string | null): FollowUp {
  const path = branchTurns(conversation, tipJobId);
  for (let i = path.length - 1; i >= 0; i--) {
    if (path[i].kind === "chat" && path[i].status === "succeeded") return { resumeFrom: path[i] };
  }
  return { replaces: path[0]?.kind === "chat" ? path[0] : undefined };
}

/**
 * Fills in what the server knows about a conversation's turns: their parents (the tree), and turns
 * this browser has not seen (sent from another device or tab). Local turns are kept as they are
 * otherwise; returns the same object when nothing changed.
 */
export function mergeServerTurns(conversation: Conversation, server: Turn[]): Conversation {
  const known = new Map(conversation.turns.map((t) => [t.jobId, t]));
  let changed = false;
  const turns = conversation.turns.map((t) => {
    const s = server.find((x) => x.jobId === t.jobId);
    const learnsEffort = t.effort === undefined && s?.effort !== undefined;
    const learnsTime = t.serverCreatedAt === undefined && s?.serverCreatedAt !== undefined;
    const learnsChecks = !t.checks && Boolean(s?.checks);
    if (!s || (t.parentJobId !== undefined && t.editOfJobId !== undefined && !learnsEffort && !learnsTime && !learnsChecks)) {
      return t;
    }
    changed = true;
    return {
      ...t,
      parentJobId: t.parentJobId ?? s.parentJobId,
      editOfJobId: t.editOfJobId ?? s.editOfJobId,
      effort: t.effort ?? s.effort,
      serverCreatedAt: t.serverCreatedAt ?? s.serverCreatedAt,
      checks: t.checks ?? s.checks,
    };
  });
  const added = server.filter((s) => !known.has(s.jobId));
  if (added.length === 0 && !changed) return conversation;
  // in server time: a turn's place can change once its server time is known
  return { ...conversation, turns: byTime([...turns, ...added]) };
}

/** The latest completed chat reply above `turn` on its branch: where resending it continues from. */
function succeededAbove(conversation: Conversation, turn: Turn): Turn | undefined {
  const path = branchTurns(conversation, turn.jobId);
  for (let i = path.length - 2; i >= 0; i--) {
    if (path[i].kind === "chat" && path[i].status === "succeeded") return path[i];
  }
  return undefined;
}

/** What sending a message asks of the server, and where the new turn sits in the tree. */
interface TurnPlan {
  /** POST /v1/chat `resume_job_id`: the completed reply whose session a follow-up continues. */
  resumeJobId?: string;
  /** POST /v1/chat `edit_job_id`: the turn an edit replaces (never sent with resumeJobId). */
  editJobId?: string;
  /** True when the new turn should carry earlier context: `resumed: false` then means it was lost. */
  resumesSession: boolean;
  /** The new turn's place, as this page draws it. */
  parentJobId: string | null;
  editOfJobId: string | null;
}

/**
 * Plans a new message in `conversation` (null for a new one), sent while the branch ending at
 * `tipJobId` is shown. `replacing` makes it another version of that turn (an edit, or a retry).
 *
 * Only a chat message talks to the agent's session (see Scotri's services/app/api.py). A follow-up
 * resumes the branch's latest completed chat reply (the server has no session for one that did not
 * finish) and sits after the branch's last turn. An edit sends edit_job_id: the server continues from
 * the edited turn's parent and keeps the old version as a branch; it sits
 * beside the turn it replaces.
 */
export function planTurn(
  conversation: Conversation | null,
  kind: Turn["kind"],
  tipJobId?: string | null,
  replacing?: Turn,
): TurnPlan {
  if (!conversation) return { resumesSession: false, parentJobId: null, editOfJobId: null };
  const shown = branchTurns(conversation, tipJobId);
  const follow = kind === "chat" && !replacing ? followUpPoint(conversation, tipJobId) : {};
  const editOf = replacing ?? follow.replaces;
  if (!editOf) {
    return {
      resumeJobId: follow.resumeFrom?.jobId,
      resumesSession: Boolean(follow.resumeFrom),
      parentJobId: shown[shown.length - 1]?.jobId ?? null,
      editOfJobId: null,
    };
  }
  const parentJobId = parentMap(conversation.turns).get(editOf.jobId) ?? null;
  const base = { parentJobId, editOfJobId: editOf.jobId };
  if (kind !== "chat") return { ...base, resumesSession: false };
  // a turn refused at the door never ran, so the server has nothing to branch from: resend it after its parent
  if (editOf.kind !== "chat" || editOf.cancelReason === "busy") {
    const above = succeededAbove(conversation, editOf);
    return { ...base, resumeJobId: above?.jobId, resumesSession: Boolean(above) };
  }
  return { ...base, editJobId: editOf.jobId, resumesSession: parentJobId !== null };
}

/**
 * Which two of a message's `count` versions to compare first: the one on screen (`current`) against
 * the one before it, or, for the first version, the one after it. Earlier version on the left.
 */
export function comparePair(count: number, current: number): [number, number] {
  const at = Math.min(Math.max(current, 0), Math.max(count - 1, 0));
  const other = at > 0 ? at - 1 : Math.min(1, count - 1);
  return at < other ? [at, other] : [other, at];
}

/** A turn of GET /v1/conversations/{id}, as this page stores it. */
export function serverTurn(t: ConversationTurnResponse): Turn {
  return {
    jobId: t.job_id,
    kind: "chat",
    input: t.prompt,
    status: t.status,
    result: t.result,
    error: t.error,
    createdAt: toMillis(t.created_at), // the one reading of server times: numbers may be seconds
    serverCreatedAt: serverMillis(t.created_at),
    parentJobId: t.parent_job_id,
    editOfJobId: t.edit_of_job_id,
    effort: t.effort ?? null,
    checks: t.checks ?? null,
  };
}
