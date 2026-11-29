// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { learningKeys, learningRun } from "./learnings";

afterEach(() => vi.unstubAllGlobals());

const base = {
  ticket_key: "PROJ-2041",
  title: "Report shows doubled totals",
  verdict: "confirmed_bug",
  symptom: "…",
  checked: [],
  root_cause_category: null,
  root_cause: "…",
  confidence: "high",
  takeaways: [],
  entities: [],
  investigated_by: "someone",
  created_at: "2026-10-16T10:00:00Z",
  review_outcome: "unreviewed",
};



describe("team learnings with job_id: null", () => {
  // the shape the server sends today: no learning_id, and job_id null for someone else's run
  const team = [
    { ...base, job_id: "job_mine" },
    { ...base, job_id: null, investigated_by: "colleague-a", title: "Missing rows in VISITS" },
    { ...base, job_id: null, investigated_by: "colleague-b", title: "Missing rows in VISITS" },
    { ...base, job_id: null, investigated_by: "colleague-b", title: "Missing rows in VISITS" },
  ];

  it("gives every item a distinct, non-empty key", () => {
    const keys = learningKeys(team);
    expect(keys.every((k) => k.length > 0)).toBe(true);
    expect(new Set(keys).size).toBe(team.length);
    expect(keys[0]).toBe("job_mine");
  });

  it("links only the items that carry a job_id", () => {
    expect(team.map(learningRun)).toEqual(["job_mine", null, null, null]);
  });

  it("keeps a key stable when the list around it changes", () => {
    const [, a, b] = learningKeys(team);
    expect(learningKeys([team[2], team[1]])).toEqual([b, a]);
  });
});
