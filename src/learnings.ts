// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Learning } from "./api/types";

type Keyed = Pick<Learning, "learning_id" | "job_id" | "created_at" | "investigated_by" | "title">;

/**
 * A learning's key in lists: its own `learning_id`, else its `job_id`. On `scope=team` the server sends
 * neither for another person's run (`job_id: null`), so their recording time,
 * author and title stand in.
 */
const learningKey = (l: Keyed): string =>
  l.learning_id ?? l.job_id ?? `${l.created_at}|${l.investigated_by}|${l.title}`;

/** Keys for a whole list, unique even when two id-less learnings share time, author and title. */
export function learningKeys(items: Keyed[]): string[] {
  const seen = new Map<string, number>();
  return items.map((l) => {
    const key = learningKey(l);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n === 0 ? key : `${key}#${n}`;
  });
}

/** What the Learnings page lists: your own, the team's, or (admins) every held learning. */
export type LearningsViewScope = "mine" | "team" | "held";

/** The Held list comes whole from the server, so its search and verdict filter run here: every word of
 * the search must appear somewhere in the learning's text. */
export function filterLearnings(items: Learning[], query: string, verdict: string): Learning[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((l) => {
    if (verdict && l.verdict !== verdict) return false;
    if (!words.length) return true;
    const text = [l.title, l.ticket_key ?? "", l.symptom, l.root_cause, l.investigated_by, ...l.takeaways, ...l.entities]
      .join(" ")
      .toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The list after an admin held or released one learning. A held learning leaves the team list, a
 * released one leaves the Held list; your own list keeps it and flips its marker. */
export function afterHoldChange(items: Learning[], scope: LearningsViewScope, jobId: string, held: boolean): Learning[] {
  if ((scope === "team" && held) || (scope === "held" && !held)) return items.filter((l) => l.job_id !== jobId);
  return items.map((l) => (l.job_id === jobId ? { ...l, held } : l));
}

/** The run to open from a learning: only your own (or a history admin's view) carry a `job_id`, so
 * another person's links nowhere. */
export const learningRun = (l: Pick<Learning, "job_id">): string | null => l.job_id ?? null;
