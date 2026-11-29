// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { SweepRun } from "./api/types";
import { groupByDay } from "./sweepDays";

const run = (job_id: string, created_at: string): SweepRun => ({
  job_id, created_at, conversation_id: `c-${job_id}`, ticket_key: "ACME-1", title: null, summary: null, verdict: null,
  confidence: null, root_cause_category: null, status: "succeeded", continuations: [],
});

describe("Jira sweeps list grouping", () => {
  const now = new Date(2026, 10, 26, 15, 0);

  it("orders newest first and groups runs of one day together", () => {
    const groups = groupByDay(
      [run("b", new Date(2026, 10, 26, 10).toISOString()), run("c", new Date(2026, 10, 25, 11).toISOString()),
       run("a", new Date(2026, 10, 26, 11).toISOString())],
      now,
    );
    expect(groups.map((g) => [g.day, g.runs.map((r) => r.job_id)])).toEqual([["Today", ["a", "b"]], ["Yesterday", ["c"]]]);
  });
});
