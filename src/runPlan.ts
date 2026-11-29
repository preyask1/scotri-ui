// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { PlanStep } from "./api/types";

const STATUSES: ReadonlySet<string> = new Set(["pending", "in_progress", "completed"]);

/** The steps of a `plan` event or snapshot, read defensively: anything that isn't a step is dropped. */
export function parsePlan(raw: unknown): PlanStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: PlanStep[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { content, status } = item as Record<string, unknown>;
    if (typeof content !== "string" || !content.trim()) continue;
    steps.push({
      content: content.trim(),
      status: typeof status === "string" && STATUSES.has(status) ? (status as PlanStep["status"]) : "pending",
    });
  }
  return steps;
}

/** "2 of 5 done", for the checklist's heading and its screen-reader label. */
export function planSummary(steps: PlanStep[]): string {
  const done = steps.filter((s) => s.status === "completed").length;
  return `${done} of ${steps.length} done`;
}
