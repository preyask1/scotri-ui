// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { CancelReason, EngagementStatus } from "../api/types";
import type { CueId } from "./scotriSound";

/**
 * Which cue a turn's lifecycle plays. Pure, so the rules test without a
 * browser; App.tsx and usePolling.ts call these at the transitions and play what comes back.
 */

/** A turn that just changed status. "success" means: look up its verdict first (successCue). */
export function cueForTransition(
  before: EngagementStatus,
  after: EngagementStatus,
  cancelReason?: CancelReason | null,
): CueId | "success" | null {
  if (before === after) return null;
  if (before === "queued" && after === "running") return "runStarted";
  if (before !== "queued" && before !== "running") return null; // already over: nothing new happened
  switch (after) {
    case "succeeded":
      return "success";
    case "failed":
      return "gate";
    case "cancelled":
      // stopped by its owner is their own doing; refused, timed out in line or removed by an admin is a gate
      return cancelReason === "user" ? null : "gate";
    case "incomplete":
      return "successInconclusive";
    default:
      return null;
  }
}

/** The finished-answer cue for a run's learning verdict (null: plain chat, or none recorded). */
function cueForVerdict(verdict: string | null): CueId {
  switch (verdict) {
    case "not_a_bug":
      return "successNotABug";
    case "inconclusive":
      return "successInconclusive";
    default:
      // confirmed_bug, story, a traced question, or no learning: the work is done
      return "successConfirmed";
  }
}

/**
 * The cue for a succeeded turn. An answer that asks the person something plays the question cue; else
 * the run's verdict picks it. The engine marks a job succeeded before it writes the durable history
 * row and the learning, so a first read can be empty or a 404: either is tried once more, and a
 * second miss plays the plain "done" cue.
 */
export async function successCue(
  hasQuestions: boolean,
  lookupVerdict: () => Promise<string | null>,
  retryMs = 600,
): Promise<CueId> {
  if (hasQuestions) return "question";
  const read = () => lookupVerdict().catch(() => null);
  let verdict = await read();
  if (verdict === null && retryMs > 0) {
    await new Promise((r) => setTimeout(r, retryMs));
    verdict = await read();
  }
  return cueForVerdict(verdict);
}

/** A refused submit: busy (429/503 with details), rate-limited or rejected by a gate (422). */
export const isGateRefusal = (status: number, busy: boolean): boolean => busy || status === 422 || status === 429;
