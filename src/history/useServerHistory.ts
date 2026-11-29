// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useMemo, useState } from "react";
import { getHistory } from "../api/scotriClient";
import type { HistoryEngagement } from "../api/types";
import { isRetryable, ScotriApiError } from "../api/types";
import type { Conversation } from "./useHistoryStore";

const REFRESH_MS = 30000;
/** After an error a retry won't fix soon (403, 404, 422, ...): try again, but rarely. */
const SLOW_REFRESH_MS = 5 * 60 * 1000;
const HISTORY_LIMIT = 50;

/** How long until the next refresh after one that failed with `err`; null to wait for a new token. */
function refreshDelayAfter(err: unknown): number | null {
  if (err instanceof ScotriApiError && err.status === 401) return null;
  return isRetryable(err) ? REFRESH_MS : SLOW_REFRESH_MS;
}

export function toMillis(value: string | number): number {
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value; // seconds vs ms
  return Date.parse(value) || Date.now();
}

/** A server time in ms, or undefined when it can't be read (never the browser's clock in its place). */
export function serverMillis(value: string | number | null | undefined): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? toMillis(value) : undefined;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : undefined;
}

/**
 * The caller's own history from GET /v1/history, so threads started in another browser (or after
 * clearing local storage) still show in the sidebar. Refreshes on an interval and whenever the token
 * changes; a failed refresh keeps the last good list. `refresh` reloads now (e.g. after a review).
 */
export function useServerHistory(token: string) {
  const [engagements, setEngagements] = useState<HistoryEngagement[]>([]);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!token.trim()) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      let delay: number | null = REFRESH_MS;
      try {
        const res = await getHistory(token, HISTORY_LIMIT);
        if (cancelled) return;
        setEngagements(res.engagements);
      } catch (err) {
        if (cancelled) return;
        delay = refreshDelayAfter(err);
        if (delay === null) return; // no point retrying until the token changes
      }
      timer = setTimeout(load, delay);
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, reloads]);

  return { engagements, refresh: useCallback(() => setReloads((n) => n + 1), []) };
}

/**
 * The titles the server knows for conversations this browser already holds: the agent's name (from
 * the first turn's run) and the owner's rename (shared by every run of the conversation). A
 * conversation the history doesn't mention is left alone, and a missing agent title never erases one
 * we already have; a missing rename does clear it, because that is how a restore on another device arrives.
 */
export function serverTitlesFor(
  local: Conversation[],
  engagements: HistoryEngagement[],
): Record<string, { title?: string | null; customTitle?: string | null }> {
  const out: Record<string, { title?: string | null; customTitle?: string | null }> = {};
  for (const c of local) {
    const mine = engagements.filter(
      (e) => (c.serverConversationId && e.conversation_id === c.serverConversationId) || c.turns.some((t) => t.jobId === e.job_id),
    );
    if (mine.length === 0) continue;
    const first = mine.find((e) => e.job_id === c.turns[0]?.jobId) ?? [...mine].sort((a, b) => toMillis(a.created_at) - toMillis(b.created_at))[0];
    const update: { title?: string | null; customTitle?: string | null } = {
      customTitle: mine.find((e) => e.conversation_title)?.conversation_title ?? null,
    };
    if (first?.title) update.title = first.title;
    out[c.id] = update;
  }
  return out;
}

const EMPTY: ReadonlySet<string> = new Set();

/**
 * The ids to remember as removed when `conversation` is taken off the sidebar: its own id, the
 * server's conversation id and every turn's job id, so no run of it comes back as a server stub.
 */
export function hiddenIdsFor(conversation: Conversation): string[] {
  const ids = [conversation.id, ...conversation.turns.map((t) => t.jobId)];
  if (conversation.serverConversationId) ids.push(conversation.serverConversationId);
  return ids;
}

/**
 * How far past its removal a run must have been created to bring a removed conversation back: the
 * removal time is the browser's and `created_at` the server's, so a little clock difference must not
 * unhide a conversation whose runs all existed when it was removed.
 */
const UNHIDE_SKEW_MS = 2 * 60 * 1000;

/**
 * The hidden ids to forget: for each server run whose conversation or job id was removed here,
 * the run's own ids when it was created after the removal. A conversation removed here then returns to
 * the sidebar once another device adds a turn to it.
 */
export function idsToUnhide(hiddenAt: Readonly<Record<string, number>>, engagements: HistoryEngagement[]): string[] {
  const reviveKeys = new Set<string>();
  for (const e of engagements) {
    const ids = [e.conversation_id, e.job_id].filter((id): id is string => typeof id === "string" && id in hiddenAt);
    if (ids.length === 0) continue;
    const created = serverMillis(e.created_at);
    if (created === undefined) continue;
    if (created > Math.max(...ids.map((id) => hiddenAt[id])) + UNHIDE_SKEW_MS) reviveKeys.add(e.conversation_id || e.job_id);
  }
  if (reviveKeys.size === 0) return [];
  // the whole conversation comes back, so its older runs' ids go too (the merge skips a run with a hidden id)
  const out = new Set<string>();
  for (const e of engagements) {
    if (!reviveKeys.has(e.conversation_id || e.job_id)) continue;
    for (const id of [e.conversation_id, e.job_id]) if (typeof id === "string" && id in hiddenAt) out.add(id);
  }
  return [...out];
}

/**
 * Local conversations plus stubs for server-known threads this browser doesn't hold. A stub carries
 * only prompts and statuses; selecting one loads its full turns via the existing import path.
 * Runs whose conversation or job id is in `hidden` (removed by the user here) get no stub.
 */
export function useMergedConversations(
  local: Conversation[],
  engagements: HistoryEngagement[],
  hidden: ReadonlySet<string> = EMPTY,
): Conversation[] {
  return useMemo(() => mergeConversations(local, engagements, hidden), [local, engagements, hidden]);
}

/** useMergedConversations' merge, outside React. */
function mergeConversations(
  local: Conversation[],
  engagements: HistoryEngagement[],
  hidden: ReadonlySet<string> = EMPTY,
): Conversation[] {
  const knownIds = new Set<string>();
  const knownJobs = new Set<string>();
  for (const c of local) {
    knownIds.add(c.id);
    if (c.serverConversationId) knownIds.add(c.serverConversationId);
    for (const t of c.turns) knownJobs.add(t.jobId);
  }

  const stubs = new Map<string, Conversation>();
  // oldest first, so each stub's turns come out in chronological order
  const ordered = [...engagements].sort((a, b) => toMillis(a.created_at) - toMillis(b.created_at));
  for (const e of ordered) {
    const id = e.conversation_id || e.job_id;
    if (knownIds.has(id) || knownJobs.has(e.job_id)) continue;
    if (hidden.has(id) || hidden.has(e.job_id)) continue;
    const createdAt = toMillis(e.created_at);
    const turn = {
      jobId: e.job_id,
      kind: "chat" as const,
      input: e.prompt,
      status: e.status,
      result: null,
      error: null,
      createdAt,
    };
    const existing = stubs.get(id);
    if (existing) {
      existing.turns.push(turn);
      existing.updatedAt = createdAt;
    } else {
      stubs.set(id, {
        id,
        serverConversationId: e.conversation_id ?? undefined,
        turns: [turn],
        updatedAt: createdAt,
        title: e.title ?? null,
        customTitle: e.conversation_title ?? null,
      });
    }
    // a later run of the same stub may be the one that carries the rename
    const stub = stubs.get(id);
    if (stub && !stub.customTitle && e.conversation_title) stub.customTitle = e.conversation_title;
  }

  if (stubs.size === 0) return local;
  return [...local, ...stubs.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
