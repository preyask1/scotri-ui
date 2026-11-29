// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { holdLearning, listHeldLearnings, releaseLearning } from "./api/scotriClient";
import type { Learning } from "./api/types";
import { ScotriApiError } from "./api/types";
import { afterHoldChange, filterLearnings } from "./learnings";

afterEach(() => vi.unstubAllGlobals());

const base: Learning = {
  job_id: "j1",
  ticket_key: "ACME-7128",
  title: "Doubled totals in the sales report",
  verdict: "confirmed_bug",
  symptom: "Totals are twice the export",
  checked: [],
  root_cause_category: null,
  root_cause: "A join fans out",
  confidence: "high",
  takeaways: ["check the join keys"],
  entities: ["visit_summary"],
  investigated_by: "Alice",
  created_at: "2026-11-10T10:00:00Z",
  review_outcome: "unreviewed",
  held: false,
};
const other: Learning = { ...base, job_id: "j2", ticket_key: "ACME-7191", title: "Missing rows", verdict: "not_a_bug", entities: [] };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("hold and release a learning", () => {
  it("posts to the admin hold and release routes", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => json(200, { job_id: "j1", held: true }));
    vi.stubGlobal("fetch", fetchMock);
    await holdLearning("tok", "j1");
    await releaseLearning("tok", "j1");
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ["/v1/admin/learnings/j1/hold", "POST"],
      ["/v1/admin/learnings/j1/release", "POST"],
    ]);
  });

  it("reads the admin's held list and surfaces a 403 for anyone else", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(200, { count: 1, learnings: [{ ...base, held: true }] }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await listHeldLearnings("tok");
    expect(fetchMock.mock.calls[0][0]).toBe("/v1/admin/learnings/held?limit=100");
    expect(res.learnings[0].held).toBe(true);

    fetchMock.mockResolvedValueOnce(json(403, { detail: "admin only" }));
    const err = await listHeldLearnings("tok").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    expect((err as ScotriApiError).status).toBe(403);
  });

  it("filters the held list by every search word and by verdict", () => {
    expect(filterLearnings([base, other], "", "")).toEqual([base, other]);
    expect(filterLearnings([base, other], "acme-7128", "")).toEqual([base]);
    expect(filterLearnings([base, other], "join VISIT_SUMMARY", "")).toEqual([base]);
    expect(filterLearnings([base, other], "join nothing-like-this", "")).toEqual([]);
    expect(filterLearnings([base, other], "", "not_a_bug")).toEqual([other]);
  });

  it("drops a held learning from the team list, a released one from the held list, and flips the marker in mine", () => {
    expect(afterHoldChange([base, other], "team", "j1", true)).toEqual([other]);
    expect(afterHoldChange([{ ...base, held: true }, other], "held", "j1", false)).toEqual([other]);
    expect(afterHoldChange([base, other], "mine", "j1", true)).toEqual([{ ...base, held: true }, other]);
    expect(afterHoldChange([{ ...base, held: true }], "mine", "j1", false)).toEqual([base]);
  });
});
