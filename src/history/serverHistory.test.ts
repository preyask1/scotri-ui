// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { HistoryEngagement } from "../api/types";
import { idsToUnhide } from "./useServerHistory";

const run = (job_id: string, conversation_id: string | null, created_at = 1_700_000_000): HistoryEngagement => ({
  job_id,
  conversation_id,
  prompt: `prompt ${job_id}`,
  status: "succeeded",
  created_at,
  review_outcome: "unreviewed",
  verdict: null,
  reviewable: false,
});

describe("idsToUnhide", () => {
  const removedAt = 1_700_000_000_000;
  const at = (jobId: string, conversationId: string | null, createdAt: number) => run(jobId, conversationId, createdAt);

  it("brings a conversation back, with all its runs' ids, when a run is newer than the removal", () => {
    const hiddenAt = { conv: removedAt, old: removedAt };
    const ids = idsToUnhide(hiddenAt, [at("old", "conv", removedAt - 5000), at("new", "conv", removedAt + (2 * 60 * 1000) + 1000)]);
    expect(ids.sort()).toEqual(["conv", "old"]);
  });

  it("leaves it hidden when every run existed at the removal, even with a little clock skew", () => {
    const hiddenAt = { conv: removedAt };
    expect(idsToUnhide(hiddenAt, [at("a", "conv", removedAt - 1000), at("b", "conv", removedAt + (2 * 60 * 1000) - 1000)])).toEqual([]);
  });

  it("matches a run with no conversation by its job id, and ignores runs that are not hidden or have no readable time", () => {
    const hiddenAt = { solo: removedAt };
    expect(idsToUnhide(hiddenAt, [at("solo", null, removedAt + (2 * 60 * 1000) + 1), at("other", null, removedAt + 10 * (2 * 60 * 1000))])).toEqual(["solo"]);
    expect(idsToUnhide(hiddenAt, [{ ...at("solo", null, 0), created_at: "not a date" }])).toEqual([]);
  });
});
