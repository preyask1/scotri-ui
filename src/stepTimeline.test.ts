// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { Step } from "./api/types";
import { buildTimeline, capacityLabel, capacityOf, formatDuration, groupByKind, knownPhase, summaryOf } from "./stepTimeline";

const T0 = Date.parse("2026-10-04T09:00:00Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();
const call = (s: number, over: Partial<Step> = {}): Step => ({ kind: "tool_call", tool: "Bash", timestamp: at(s), ...over });
const rows = (steps: Step[]) => buildTimeline(steps)!.groups.flatMap((g) => g.rows);

describe("buildTimeline", () => {
  it("offsets and sizes bars against the whole run", () => {
    const [a, b] = rows([call(0, { duration_ms: 10_000, phase: "trace" }), call(50, { duration_ms: 50_000, phase: "trace" })]);
    expect(buildTimeline([call(0, { duration_ms: 10_000 }), call(50, { duration_ms: 50_000 })])!.totalMs).toBe(100_000);
    expect(a).toMatchObject({ placement: "bar", leftPct: 0, widthPct: 10, startMs: 0, durationMs: 10_000 });
    expect(b).toMatchObject({ placement: "bar", leftPct: 50, widthPct: 50 });
  });

  it("keeps a very short call visible and inside the track", () => {
    const [short, last] = rows([call(0, { duration_ms: 20 }), call(100, { duration_ms: 10 })]);
    expect(short.widthPct).toBe(0.8);
    expect(last.leftPct + last.widthPct).toBeLessThanOrEqual(100);
  });

  it("draws a step with no duration as a point, never a bar", () => {
    const r = rows([call(0, { duration_ms: 4_000 }), call(10, { duration_ms: null }), call(20)]);
    expect(r.map((x) => x.placement)).toEqual(["bar", "point", "point"]);
    expect(r[1].widthPct).toBe(0);
    expect(r[1].durationMs).toBeNull();
  });

  it("extends the axis to an unfinished last step's start", () => {
    const t = buildTimeline([call(0, { duration_ms: 1_000 }), call(30)])!;
    expect(t.totalMs).toBe(30_000);
  });

  it("lists a step with no readable start without placing it", () => {
    const r = rows([call(0, { duration_ms: 1_000 }), { kind: "tool_call", tool: "Read", duration_ms: 500 }, call(5, { timestamp: "garbage", duration_ms: 1 })]);
    expect(r.filter((x) => x.placement === "none")).toHaveLength(2);
    expect(r.find((x) => x.step.tool === "Read")!.startMs).toBeNull();
  });

  it("draws a governor wait as a stub, not a bar, even with a recorded round trip", () => {
    const r = rows([call(0, { duration_ms: 3_000 }), call(10, { duration_ms: 80, queued: true, wait_seconds: 40, queue_position: 2 })]);
    expect(r[1]).toMatchObject({ placement: "stub", widthPct: 0, capacity: { waitSeconds: 40, queuePosition: 2 } });
  });

  it("groups by kind of tool, in the order the run first used each, with the agent's notes last", () => {
    const cli = (cmd: string) => `cd /app/services && .venv/bin/python -P -m app.cli ${cmd} --x 1`;
    const t = buildTimeline([
      call(0, { duration_ms: 1, input_summary: cli("jira-get-issue ACME-1") }),
      call(1, { duration_ms: 1, tool: "Read" }),
      { kind: "message", timestamp: at(2), text: "hello" },
      call(3, { duration_ms: 1, input_summary: cli("databricks-select") }),
      call(4, { duration_ms: 1, input_summary: cli("jira-comment ACME-1") }),
      call(5, { duration_ms: 1, input_summary: cli("mirror-grep foo") }),
    ])!;
    expect(t.groups.map((g) => [g.kind, g.narration, g.rows.map((r) => r.index)])).toEqual([
      ["jira", false, [0, 4]],
      ["code", false, [1, 5]],
      ["queries", false, [3]],
      ["notes", true, [2]],
    ]);
    expect(t.groups[3].rows[0].placement).toBe("none");
  });

  it("keeps a phase this UI doesn't know off the row", () => {
    expect(knownPhase(call(0, { phase: "advise" as never }))).toBeNull();
    expect(knownPhase(call(0, { phase: "test" }))).toBe("test");
  });


  it("does not divide by zero when everything is at one instant", () => {
    const [r] = rows([call(0, { duration_ms: 0 })]);
    expect(r).toMatchObject({ placement: "bar", leftPct: 0, widthPct: 0.8 });
  });
});

describe("capacity", () => {
  it("prefers the server's queued fields", () => {
    expect(capacityOf(call(0, { queued: true, wait_seconds: 125 }))).toEqual({ waitSeconds: 125, queuePosition: null });
  });
  it("reads an older server's rejection from the preview", () => {
    const preview = JSON.stringify({ ok: false, category: "transient", queue_position: 3, wait_seconds: 40 });
    expect(capacityOf(call(0, { result_preview: preview }))).toEqual({ waitSeconds: 40, queuePosition: 3 });
    expect(capacityOf(call(0, { result_preview: '{"ok": true}' }))).toBeNull();
    expect(capacityOf(call(0, { result_preview: '{"ok": false, "categ' }))).toBeNull();
    expect(capacityOf({ kind: "message", text: "{}" })).toBeNull();
  });
  it("never invents a wait", () => {
    expect(capacityLabel({ waitSeconds: 40, queuePosition: 2 })).toBe("Waiting on capacity · ~40 s")
    expect(capacityLabel({ waitSeconds: 125, queuePosition: null })).toBe("Waiting on capacity · ~2 min 5 s");
    expect(capacityLabel({ waitSeconds: null, queuePosition: 2 })).toBe("Waiting on capacity · queued — position 2");
    expect(capacityLabel({ waitSeconds: null, queuePosition: null })).toBe("Waiting on capacity");
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0 ms"],
    [840, "840 ms"],
    [9_200, "9.2 s"],
    [41_000, "41 s"],
    [60_000, "1 min"],
    [125_000, "2 min 5 s"],
  ])("%d ms", (ms, text) => expect(formatDuration(ms)).toBe(text));
});

describe("summaryOf", () => {
  it("drops the cd and interpreter wrapper from an app.cli call", () => {
    const cmd = 'cd "/w/services" && "/w/services/.venv/bin/python" -P -m app.cli mirror-grep --pattern x';
    expect(summaryOf(call(0, { input_summary: cmd }))).toBe("mirror-grep --pattern x");
  });
  it("leaves anything else as recorded", () => {
    expect(summaryOf(call(0, { input_summary: "echo -m app.cli retrieve" }))).toBe("echo -m app.cli retrieve");
    expect(summaryOf(call(0, { input_summary: "/w/docs/a.md" }))).toBe("/w/docs/a.md");
    expect(summaryOf(call(0))).toBeUndefined();
  });
});

describe("groupByKind", () => {
  const tool = (name: string): Step => ({ kind: "tool_call", tool: name });



  it("groups without timing data too, and leaves out empty groups", () => {
    const groups = groupByKind([{ step: tool("Read") }, { step: tool("Grep") }]);
    expect(groups.map((g) => [g.kind, g.items.length])).toEqual([["code", 2]]);
    expect(groupByKind([])).toEqual([]);
  });
});
