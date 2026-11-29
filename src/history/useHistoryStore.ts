// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useRef, useState } from "react";
import { mergeServerTurns } from "./branches";
import { localDataWiped } from "../auth/localData";
import type { CancelReason, Effort, EngagementKind, EngagementStatus, JiraApproval, JobProgress, PlanStep, QueueInfo, ContextUsage, SubagentActivity, TurnChecks, TurnUsage } from "../api/types";
import { PRODUCT } from "../brand";

/** Each account's history lives under `scotri.conversations:<accountId>`. */
const STORAGE_KEY = "scotri.conversations";
/** The most conversations kept in the browser: older ones still open from the server's history. */
const MAX_STORED_CONVERSATIONS = 50;
const SAVE_DEBOUNCE_MS = 1000;

export interface Turn {
  jobId: string;
  kind: EngagementKind;
  input: string; // the prompt, or the ticket_key
  status: EngagementStatus;
  result: string | null;
  error: string | null;
  collisionNotice?: string;
  /** Set when this chat turn could not continue the agent's session from the turn right before it. */
  contextNotice?: string;
  /** Files the user attached to this prompt (uploaded before sending). */
  attachments?: { uploadId: string; filename: string }[];
  createdAt: number;
  /**
   * The server's created_at (ms), once known: from GET /v1/conversations/{id}. Branches are ordered
   * by server time, so another device's clock (or this one's) can't pick the wrong newest.
   */
  serverCreatedAt?: number;
  /** The server's progress.started_at (ms) for a turn sent here: its server time until created_at is known. */
  serverStartedAt?: number;
  /** Latest live progress from polling, with the browser time it arrived (to age last_activity_at without trusting clock sync). */
  progress?: JobProgress | null;
  progressReceivedAt?: number;
  /** Browser time of the latest step from the live stream: activity the last snapshot's progress doesn't show. */
  activityAt?: number;
  /** Why it was cancelled, when it was. */
  cancelReason?: CancelReason | null;
  /** Place in line while it waits for a free slot. */
  queue?: QueueInfo | null;
  /**
   * The turn this one follows (null for a first turn): the conversation is a tree, see history/branches.ts.
   * Undefined for turns recorded before the tree was, which follow the turn before them.
   */
  parentJobId?: string | null;
  /** Set when this turn is an edit: the version of the message it replaced (a sibling: same parent). */
  editOfJobId?: string | null;
  /** The older, browser-only form of `editOfJobId` (the first version's job id), kept for saved history. */
  variantOf?: string;
  /** The level the user chose for this turn; null or absent when it ran at the server's default. */
  effort?: Effort | null;
  /** Sent with the user's Jira approval (an Approve click or the composer toggle); absent otherwise. */
  jiraApproval?: JiraApproval;
  /**
   * Sent as a test run (`evaluation`): its learning is held out of the team list and recall. Kept here
   * because the server doesn't echo it; a follow-up in the same conversation is sent as one too.
   */
  evaluation?: boolean;
  /** "Start fresh": the ticket keys sent as `recall_exclude` on this first turn; reused by a retry or an edit of it. */
  recallExclude?: string[];
  /** What the finished answer went through (the "checked" strip); absent until known. */
  checks?: TurnChecks | null;
  /** How full the run's context window is: live while it runs, its last size once it ended. Null until known. */
  context?: ContextUsage | null;
  /**
   * The agent's step list as the run left it, kept so the checklist stays after the answer arrives. Only
   * the live stream carries it, so a turn followed on another device (or before this was kept) has none.
   */
  plan?: PlanStep[];
  /** The turn's subagent calls; absent for older turns and servers. */
  subagents?: SubagentActivity[];
  /** The finished turn's priced usage, sent to admins only; null or absent otherwise. */
  usage?: TurnUsage | null;
}

export interface Conversation {
  /**
   * Its own id, independent of any job id (the URL is /c/<id>). Generated in the browser — the
   * server has no conversation concept. Conversations saved before this existed, and ones rebuilt
   * from a bare job link, use their first turn's jobId as their id instead.
   */
  id: string;
  turns: Turn[];
  updatedAt: number;
  /** The server's conversation_id (from POST /v1/chat) — sent on follow-ups to keep the thread server-side. */
  serverConversationId?: string;
  /** The name the agent gave this conversation after its first turn; null/absent until then. */
  title?: string | null;
  /** The owner's own name for it (a rename); wins over `title`. */
  customTitle?: string | null;
  /** True for a conversation opened from someone else's link (an admin reading it): not renameable here. */
  notMine?: boolean;
  /** Whose it is, for one that is notMine: the owner's name (else their id), and whether it is the ticket sweep's. */
  owner?: { name: string; sweep: boolean } | null;
  /** The ticket sweep run this conversation continues, shown as a link back to it. */
  continuedFrom?: { jobId: string; ticketKey: string | null; conversationId?: string | null } | null;
}

const storageKey = (accountId: string) => `${STORAGE_KEY}:${accountId}`;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The entries of saved history that have the shape the app renders: an id and turns that each have a
 * job id. Anything else (not an array, a hand-edited or half-written entry) is dropped, so a corrupt
 * save can't crash every page load.
 */
function validConversations(parsed: unknown): Conversation[] {
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (c): c is Conversation =>
      isRecord(c) &&
      typeof c.id === "string" &&
      typeof c.updatedAt === "number" &&
      Array.isArray(c.turns) &&
      c.turns.every((t) => isRecord(t) && typeof t.jobId === "string" && typeof t.input === "string"),
  );
}

/** This account's saved conversations. No account (not signed in yet): nothing, and nothing is saved. */
function loadConversations(accountId: string): Conversation[] {
  if (!accountId) return [];
  try {
    const raw = localStorage.getItem(storageKey(accountId));
    return raw ? validConversations(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

/** Live state a poll or stream restores; it is large and stale a moment later, so it is not stored. */
const TRANSIENT_TURN_FIELDS = ["progress", "progressReceivedAt", "activityAt", "queue"] as const;

/** What goes to storage: no conversation opened read-only from someone else's link, no live progress or queue. */
function storable(conversations: Conversation[]): Conversation[] {
  return conversations
    .filter((c) => !c.notMine)
    .map((c) => ({
      ...c,
      turns: c.turns.map((t) => {
        if (!TRANSIENT_TURN_FIELDS.some((f) => f in t)) return t;
        const copy: Turn = { ...t };
        for (const f of TRANSIENT_TURN_FIELDS) delete copy[f];
        return copy;
      }),
    }));
}

const isQuotaError = (e: unknown) =>
  e instanceof DOMException && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED");

/**
 * Writes the account's newest MAX_STORED_CONVERSATIONS conversations (in their own order). When the
 * browser's quota is full it keeps halving that number until the write fits. False when nothing was
 * saved: no account, signed out on this page, or storage unavailable.
 */
function saveConversations(accountId: string, conversations: Conversation[]): boolean {
  if (!accountId || localDataWiped()) return false;
  const storing = storable(conversations);
  const byRecency = [...storing].sort((a, b) => b.updatedAt - a.updatedAt);
  let keep = Math.min(storing.length, MAX_STORED_CONVERSATIONS);
  for (;;) {
    const kept = new Set(byRecency.slice(0, keep));
    try {
      localStorage.setItem(storageKey(accountId), JSON.stringify(storing.filter((c) => kept.has(c))));
      return true;
    } catch (e) {
      if (!isQuotaError(e) || keep === 0) {
        console.warn(`${PRODUCT}: conversation history could not be saved in this browser`, e);
        return false;
      }
      keep = Math.floor(keep / 2);
    }
  }
}

export function lastTurn(conversation: Conversation): Turn | undefined {
  return conversation.turns[conversation.turns.length - 1];
}

/** 12 hex chars — deliberately shorter than a 32-char job id so the two are told apart at a glance. */
export function newConversationId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

/** The conversation a URL/job id refers to: by its own id, or by any of its turns' job ids. */
export function findConversation(conversations: Conversation[], id: string): Conversation | undefined {
  return (
    conversations.find((c) => c.id === id) ??
    // a server conversation id (a Usage link, a thread shared from another browser): the copy this
    // browser already holds, rather than importing a second one
    conversations.find((c) => c.serverConversationId === id) ??
    conversations.find((c) => c.turns.some((t) => t.jobId === id))
  );
}

/**
 * `accountId` keys where the history is kept (see AuthContextValue.accountId). `onSaveFailed` is called
 * once per run of failed saves (after the quota pruning has already shrunk what is kept), so the app can
 * tell the user their history isn't being kept; it is called again only after a save has worked.
 */
export function useHistoryStore(accountId: string, onSaveFailed?: () => void) {
  const onSaveFailedRef = useRef(onSaveFailed);
  useEffect(() => {
    onSaveFailedRef.current = onSaveFailed;
  });
  const failing = useRef(false);
  const [loadedFor, setLoadedFor] = useState(accountId);
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations(accountId));
  if (loadedFor !== accountId) {
    setLoadedFor(accountId);
    setConversations(loadConversations(accountId));
  }

  // Saves are debounced: a streaming turn updates many times a second. What is still unsaved, by
  // account, is written when the page is hidden or closed, and when the store unmounts.
  const unsaved = useRef(new Map<string, Conversation[]>());
  const flush = useCallback(() => {
    for (const [account, list] of unsaved.current) {
      if (saveConversations(account, list)) failing.current = false;
      else if (account && !localDataWiped() && !failing.current) {
        failing.current = true;
        onSaveFailedRef.current?.();
      }
    }
    unsaved.current.clear();
  }, []);

  useEffect(() => {
    unsaved.current.set(loadedFor, conversations);
    const timer = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [loadedFor, conversations, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  /** Appends a turn to the conversation with this id, creating that conversation if it doesn't exist yet. */
  const addTurn = useCallback((conversationId: string, turn: Turn) => {
    setConversations((prev) => {
      if (!prev.some((c) => c.id === conversationId)) {
        const fresh: Conversation = { id: conversationId, turns: [turn], updatedAt: Date.now() };
        return [fresh, ...prev];
      }
      const updated = prev.map((c) =>
        c.id === conversationId ? { ...c, turns: [...c.turns, turn], updatedAt: Date.now() } : c,
      );
      // bump the touched conversation to the top, like a real chat history list
      const touched = updated.find((c) => c.id === conversationId);
      const rest = updated.filter((c) => c.id !== conversationId);
      return touched ? [touched, ...rest] : updated;
    });
  }, []);

  const setServerConversationId = useCallback((conversationId: string, serverId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId && !c.serverConversationId ? { ...c, serverConversationId: serverId } : c)),
    );
  }, []);

  /** `title` rides along with a turn update: it is the conversation's only when it comes from its first turn. */
  const updateTurn = useCallback((conversationId: string, jobId: string, patch: Partial<Turn> & { title?: string | null }) => {
    const { title, ...turnPatch } = patch;
    setConversations((prev) =>
      prev.map((c) =>
        c.id !== conversationId
          ? c
          : {
              ...c,
              ...(title && c.turns[0]?.jobId === jobId && c.title !== title ? { title } : {}),
              turns: c.turns.map((t) => (t.jobId === jobId ? { ...t, ...turnPatch } : t)),
            },
      ),
    );
  }, []);

  /** Sets the agent's title and/or the owner's rename on one conversation (only if something changed). */
  const setTitles = useCallback(
    (conversationId: string, patch: { title?: string | null; customTitle?: string | null }) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => (c[k] ?? null) !== (patch[k] ?? null));
          return changed ? { ...c, ...patch } : c;
        }),
      );
    },
    [],
  );

  /** Applies titles learned from the server history to many conversations in one update. */
  const applyServerTitles = useCallback(
    (updates: Record<string, { title?: string | null; customTitle?: string | null }>) => {
      setConversations((prev) => {
        let any = false;
        const next = prev.map((c) => {
          const u = updates[c.id];
          if (!u) return c;
          const changed = (Object.keys(u) as (keyof typeof u)[]).some((k) => (c[k] ?? null) !== (u[k] ?? null));
          if (!changed) return c;
          any = true;
          return { ...c, ...u };
        });
        return any ? next : prev;
      });
    },
    [],
  );

  /** Adds a conversation reconstructed from the server (a link opened in a browser with no local history). */
  const importConversation = useCallback((conversation: Conversation) => {
    setConversations((prev) => (prev.some((c) => c.id === conversation.id) ? prev : [conversation, ...prev]));
  }, []);

  /** Brings a conversation up to date with the server's copy of it (see mergeServerTurns). */
  const mergeServer = useCallback((conversationId: string, serverTurns: Turn[]) => {
    setConversations((prev) => {
      let any = false;
      const next = prev.map((c) => {
        if (c.id !== conversationId) return c;
        const merged = mergeServerTurns(c, serverTurns);
        if (merged !== c) any = true;
        return merged;
      });
      return any ? next : prev;
    });
  }, []);

  /** Records the sweep run a conversation continues (from POST /v1/chat, or the server's copy of it). */
  const setContinuedFrom = useCallback((conversationId: string, from: Conversation["continuedFrom"]) => {
    setConversations((prev) => {
      const current = prev.find((c) => c.id === conversationId);
      if (
        !current ||
        ((current.continuedFrom?.jobId ?? null) === (from?.jobId ?? null) &&
          (current.continuedFrom?.conversationId ?? null) === (from?.conversationId ?? null))
      )
        return prev;
      return prev.map((c) => (c.id === conversationId ? { ...c, continuedFrom: from } : c));
    });
  }, []);

  const removeConversation = useCallback((conversationId: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== conversationId));
  }, []);

  const clearAll = useCallback(() => setConversations([]), []);

  return {
    conversations,
    addTurn,
    setServerConversationId,
    updateTurn,
    setTitles,
    applyServerTitles,
    importConversation,
    mergeServer,
    setContinuedFrom,
    removeConversation,
    clearAll,
  };
}
