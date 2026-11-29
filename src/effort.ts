// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Effort } from "./api/types";

export const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];

/** What the server runs at when a turn names no level (its ENGAGEMENT_EFFORT default). */
const DEFAULT_EFFORT: Effort = "medium";

export const EFFORT_LABEL: Record<Effort, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

export const EFFORT_HINT: Record<Effort, string> = {
  low: "Quickest and cheapest: a lookup or a yes/no",
  medium: "The everyday default",
  high: "A root-cause investigation or a disputed number",
  xhigh: "Very slow and costly: a hard multi-repo bug",
  max: "Slowest and costliest: a hard multi-repo bug",
};

const isEffort = (v: unknown): v is Effort => typeof v === "string" && (EFFORTS as readonly string[]).includes(v);

const STORAGE_KEY = "scotri.effort";

/** The user's last pick, or null when they never made one (or storage is unavailable or holds junk). */
function loadEffort(): Effort | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return isEffort(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveEffort(effort: Effort): void {
  try {
    localStorage.setItem(STORAGE_KEY, effort);
  } catch {
    // ignore (private mode, storage disabled, etc.)
  }
}

/**
 * The picker's state. `level` is what it shows; `chosen` says whether the user (now or earlier)
 * picked it, which decides whether a send names the level. Unchosen means "the server's default",
 * so a change to that default still reaches them.
 */
export interface EffortChoice {
  level: Effort;
  chosen: boolean;
}

/** The picker for a new conversation: the user's last pick, else the unchosen default. */
export function newConversationEffort(): EffortChoice {
  const stored = loadEffort();
  return stored ? { level: stored, chosen: true } : { level: DEFAULT_EFFORT, chosen: false };
}

/** The picker for a reopened conversation: its latest turn's level; null (or none yet) is the default. */
export function effortForTurn(effort: Effort | null | undefined): EffortChoice {
  return isEffort(effort) ? { level: effort, chosen: true } : { level: DEFAULT_EFFORT, chosen: false };
}

/** The `effort` a send carries: only what the user chose. */
export function effortToSend(choice: EffortChoice): Effort | undefined {
  return choice.chosen ? choice.level : undefined;
}

/** Levels that earn a chip on a turn: the ones that cost noticeably more. */
export const isHighEffort = (effort: Effort | null | undefined): effort is "high" | "xhigh" | "max" =>
  effort === "high" || effort === "xhigh" || effort === "max";
