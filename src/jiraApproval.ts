// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { JiraApproval } from "./api/types";
import type { Turn } from "./history/useHistoryStore";
import { ticketKeys } from "./ticketKeys";
import { PRODUCT } from "./brand";

/**
 * Approving Jira writes. Scotri never posts to Jira because someone typed "yes": the agent
 * shows a draft in a fenced block and ends its turn, and only a click here lets the next turn post it.
 * `jira_approval` comes from those clicks alone (Approve and post, the composer toggle), never from the
 * text of a message, and no automated path (answering questions, a typed "retry") ever sends it.
 */

/** What the Approve button sends as the message. The approval itself is the `jira_approval` field. */
export const APPROVE_PROMPT = "Approved: post the draft(s) above.";

/** Shown before the standing toggle is first turned on, and while it is on. */
export const standingNotice = (): string =>
  `${PRODUCT} may comment, edit its own comment, file a Bug or attach a file on Jira without showing you each draft first, for this message only.`;

// A fenced block, as Scotri's domain/jira_write_gate.py finds them: up to three spaces, ``` or ~~~, then the
// same fence closing it. The info string is kept to leave out blocks this page draws as something else.
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)^[ \t]{0,3}\1[ \t]*$/gm;
// The jira-write skill shows a draft "in a fenced `text` block" (Markdown too, at a pinch); a block marked
// as code (sql, python, json, ...) is a query or a result, never something Scotri proposes to post.
const DRAFT_INFO = /^\s*(text|txt|plain|plaintext|markdown|md)?\s*$/i;
// Words next to a draft that say it is for Jira: the skill's "Requested by" note, a comment, a Bug, an attachment.
const JIRA_WRITE =
  /\b(jira|requested by|comment|post(s|ed|ing)?|(file|create|raise|open)\s+(a|the)\s+bug|bug\s+(summary|description)|attach(ment|ed|ing)?)\b/i;

/** What an answer proposes to write to Jira: the tickets it names and the draft bodies it shows for them. */
export interface JiraProposal {
  tickets: string[];
  drafts: string[];
}

/**
 * The Jira write an answer proposes, or null when it proposes none. It needs all of:
 * - a ticket key the answer names that the conversation already referenced (`known`): never a key-shaped
 *   token the answer alone made up, and nothing at all in a conversation with no ticket;
 * - a draft: a plain-text fenced block (not code, a diagram or a question card) with prose next to it
 *   that says it goes to Jira (a comment, a Bug, an attachment, the "Requested by" line).
 * Only those blocks are offered as the draft; the rest of the answer never is.
 */
export function jiraProposal(result: string | null | undefined, known: readonly string[]): JiraProposal | null {
  if (!result || known.length === 0) return null;
  const blocks = [...result.matchAll(FENCE)];
  // the prose around the blocks: each block is judged by the prose just before and just after it
  const gaps: string[] = [];
  let at = 0;
  for (const m of blocks) {
    gaps.push(result.slice(at, m.index));
    at = m.index + m[0].length;
  }
  gaps.push(result.slice(at));
  const tickets = ticketKeys(gaps.join("\n"), Infinity).filter((k) => known.includes(k));
  if (tickets.length === 0) return null;
  const drafts = blocks.flatMap((m, i) =>
    DRAFT_INFO.test(m[2]) && m[3].trim() && JIRA_WRITE.test(`${gaps[i]}\n${gaps[i + 1]}`) ? [m[3].replace(/\n$/, "")] : [],
  );
  return drafts.length > 0 ? { tickets, drafts } : null;
}

/**
 * Every ticket key the branch shown has referenced before its latest answer: the user's messages, and the
 * answers before the latest (a key Scotri found and the user carried on with). The latest answer's own
 * keys don't count, so an answer can't make a ticket real by naming it.
 */
export function conversationTickets(turns: readonly Turn[]): string[] {
  const text = turns.map((t, i) => (i < turns.length - 1 ? `${t.input}\n${t.result ?? ""}` : t.input)).join("\n");
  return ticketKeys(text, Infinity);
}

// Scotri's refusals ("… needs the user's approval, and this turn carries none", "… is not what the user
// approved"), as the agent passes them on, in its own words or the CLI's.
const REFUSAL =
  /\b(needs?|requires?|without)\s+(the user's|your|explicit)\s+approval\b|\bnot what (the user|you) approved\b|\bapproval (is )?(needed|required)\b|\bapprove (it|them|the drafts?) (from|in) (your|the) (client|app)\b/i;

/**
 * True when a finished answer says a Jira write was refused for want of approval. An approval needed for
 * something else (a deployment, a change request) isn't one: the answer must say Jira, or name a ticket
 * the conversation referenced (`known`).
 */
export function isApprovalRefusal(result: string | null | undefined, known: readonly string[] = []): boolean {
  if (!result || !REFUSAL.test(result)) return false;
  return /\bjira\b/i.test(result) || ticketKeys(result, Infinity).some((k) => known.includes(k));
}

/**
 * What the Approve button on this turn would approve, or null when it doesn't belong: a finished chat
 * answer that proposes a Jira write (jiraProposal) and is the latest turn of the branch shown (the next
 * turn follows it, so "drafts" approves exactly what it showed). Never on a conversation that is someone
 * else's (a history admin reading it can't continue it).
 */
export function proposalToApprove(turn: Turn, isLatest: boolean, known: readonly string[], notMine = false): JiraProposal | null {
  if (!isLatest || notMine || turn.kind !== "chat" || turn.status !== "succeeded") return null;
  return jiraProposal(turn.result, known);
}

/** Where a message is being sent from: the only thing that decides whether it carries an approval. */
type SendSource =
  /** The composer's send, with the "Let Scotri post to Jira this turn" toggle on or off. */
  | { via: "composer"; standing: boolean }
  /** The Approve and post button. */
  | { via: "approve" }
  /** The Retry / Send again button on a turn: the same message, so the same approval. */
  | { via: "retry"; turn: Turn }
  /** Save & resend of an edited message, with "Keep the Jira approval" ticked or not. */
  | { via: "edit"; turn: Turn; keep: boolean }
  /** Answers to Scotri's questions, "Show the draft again", and "retry" typed in the box. */
  | { via: "automatic" };

/** The `jira_approval` a send carries: set only by a click that means it, never by what was typed. */
export function approvalFor(source: SendSource): JiraApproval | undefined {
  switch (source.via) {
    case "composer":
      return source.standing ? "standing" : undefined;
    case "approve":
      return "drafts";
    case "retry":
      return source.turn.jiraApproval;
    case "edit":
      return source.keep ? source.turn.jiraApproval : undefined;
    case "automatic":
      return undefined;
  }
}

/** A short label for a turn sent with an approval. */
export const APPROVAL_LABEL: Record<JiraApproval, string> = {
  drafts: "Drafts approved for Jira",
  standing: "Allowed to post to Jira",
};

const STANDING_ACK_KEY = "scotri.jiraStandingAck";

/** Whether the person has seen and accepted the standing-permission notice once. */
export function standingAcknowledged(): boolean {
  try {
    return localStorage.getItem(STANDING_ACK_KEY) === "1";
  } catch {
    return false;
  }
}

export function acknowledgeStanding(): void {
  try {
    localStorage.setItem(STANDING_ACK_KEY, "1");
  } catch {
    // ignore (private mode, storage disabled, etc.)
  }
}

/** The plain-words message for an approval Scotri refused at the door. */
export function approvalErrorText(status: number, approval: JiraApproval, serverMessage: string): string | null {
  if (status === 422 && approval === "drafts") {
    return `There's no earlier answer in this conversation for ${PRODUCT} to post from, so nothing was approved. Ask ${PRODUCT} to draft the Jira update first, then approve it.`;
  }
  if (status === 403 && /jira|service/i.test(serverMessage)) {
    return `${PRODUCT} won't take Jira approval from this app: ${serverMessage}`;
  }
  return null;
}
