// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { SubagentActivity } from "./api/types";
import {
  describeWork,
  formatCost,
  formatDuration,
  modelFamily,
  parseSubagent,
  parseSubagents,
  parseUsage,
  subagentTitle,
  totalTokens,
  upsertSubagent,
} from "./subagents";

const scout = (over: Partial<SubagentActivity> = {}): SubagentActivity => ({
  call_id: "c1",
  agent: "scotri-scout",
  label: "Scout",
  status: "running",
  model: null,
  started_at: "2026-10-23T09:00:00+00:00",
  duration_ms: null,
  tool_uses: null,
  work: [],
  files: [],
  ...over,
});

describe("parseSubagent", () => {
  it("keeps what the server sent and fills a label for a known helper", () => {
    const s = parseSubagent({ call_id: "c1", agent: "scotri-rootcause", status: "completed", model: "claude-opus-5-5",
      duration_ms: 1200, tool_uses: 4, work: [{ name: "mirror-read", count: 2 }, { name: "", count: 3 }, { name: "x", count: 0 }],
      files: ["a.md", 7] });
    expect(s).toMatchObject({ label: "Root Cause", status: "completed", work: [{ name: "mirror-read", count: 2 }], files: ["a.md"] });
  });

  it("turns an unknown status into incomplete and drops what isn't a subagent", () => {
    expect(parseSubagent({ agent: "scotri-scout", status: "exploded" })?.status).toBe("incomplete");
    expect(parseSubagent({ status: "running" })).toBeNull();
    expect(parseSubagents([null, { agent: "scotri-scribe" }, "x"])).toHaveLength(1);
    expect(parseSubagents({ not: "a list" })).toEqual([]);
  });
});

describe("labels and words", () => {
  it("names the helper on the model it ran on, else the one it usually runs on", () => {
    expect(subagentTitle({ agent: "scotri-scout", model: null })).toBe("Scout (Haiku)");
    expect(subagentTitle({ agent: "scotri-rootcause", model: null })).toBe("Root Cause (Opus)");
    expect(subagentTitle({ agent: "scotri-rootcause", model: "claude-sonnet-5-5" })).toBe("Root Cause (Sonnet)");
    expect(subagentTitle({ agent: "scotri-new", model: null })).toBe("scotri-new");
    expect(modelFamily("gpt-x")).toBe("gpt-x");
  });

  it("says what a helper did, adding up the same kind of work", () => {
    expect(describeWork(scout({ work: [{ name: "mirror-grep", count: 3 }] }))).toBe("performed 3 mirror searches");
    expect(describeWork(scout({ work: [{ name: "mirror-grep", count: 1 }, { name: "Read", count: 1 }, { name: "mirror-read", count: 2 }] })))
      .toBe("performed 1 mirror search and 3 file reads");
    expect(describeWork(scout({ work: [{ name: "Write", count: 1 }], files: ["ACME-1-handoff.md"] }))).toBe("assembled ACME-1-handoff.md");
    expect(describeWork(scout())).toBeNull();
  });

  it("formats time, cost and tokens", () => {
    expect(formatDuration(41_000)).toBe("41s");
    expect(formatDuration(125_000)).toBe("2m 05s");
    expect(formatDuration(null)).toBeNull();
    expect(formatCost(0.004)).toBe("<$0.01");
    expect(formatCost(1.5)).toBe("$1.50");
    expect(formatCost(null)).toBeNull();
  });
});

describe("upsertSubagent", () => {
  it("replaces a call by its id and adds a new one at the end", () => {
    const list = upsertSubagent([scout()], scout({ status: "completed" }));
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe("completed");
    expect(upsertSubagent(list, scout({ call_id: "c2" })).map((s) => s.call_id)).toEqual(["c1", "c2"]);
  });
});

describe("parseUsage", () => {
  it("reads the admin usage and adds its tokens up", () => {
    const u = parseUsage({ cost_usd: 0.42, input_tokens: 10, output_tokens: 20, cache_read_tokens: 30, cache_creation_tokens: 40,
      by_model: [{ model: "claude-sonnet-5-5", input_tokens: 10, cost_usd: 0.4 }, { nope: 1 }],
      subagents: [{ agent: "scotri-scout", model: "claude-haiku-5-5", status: "completed", output_tokens: 5, cost_usd: 0.02 }] });
    expect(u && totalTokens(u)).toBe(100);
    expect(u?.by_model).toHaveLength(1);
    expect(u?.subagents[0]).toMatchObject({ agent: "scotri-scout", output_tokens: 5, cost_usd: 0.02 });
    expect(parseUsage(null)).toBeNull();
  });
});
