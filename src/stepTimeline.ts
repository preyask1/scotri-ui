// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Step, StepPhase } from "./api/types";
import { PRODUCT } from "./brand";

/** Bar opacity per phase, Trace to Verify. Shade, not hue: teal means "checked". */
export const PHASE_OPACITY: Record<StepPhase, number> = { trace: 0.4, analyze: 0.6, test: 0.8, verify: 1 };
export const PHASE_LABEL: Record<StepPhase, string> = { trace: "Trace", analyze: "Analyze", test: "Test", verify: "Verify" };
const PHASE_ORDER: StepPhase[] = ["trace", "analyze", "test", "verify"];

/** A bar never gets thinner than this share of the track, so a 40 ms call stays visible and clickable. */
const MIN_BAR_PCT = 0.8;

type Placement =
  | "bar" //     started and finished: offset and width are measured
  | "point" //   started, no duration recorded (old run, unfinished, no result): a marker, never a bar
  | "stub" //    turned away by the governor: a marker at the call, the advised wait is in the label only
  | "none"; //   no readable start time: listed, not placed on the axis

interface Capacity {
  waitSeconds: number | null;
  queuePosition: number | null;
}

export interface TimelineRow {
  index: number; // position in the server's step list
  step: Step;
  placement: Placement;
  leftPct: number; // 0-100 along the track (0 when not placed)
  widthPct: number; // 0 unless a bar
  startMs: number | null; // offset from the first step
  durationMs: number | null;
  capacity: Capacity | null;
}

export interface TimelineGroup {
  /** What kind of tool the group's calls used; "notes" is the agent's own messages. */
  kind: StepKind;
  /** narration: the agent's own messages, which have no phase */
  narration: boolean;
  rows: TimelineRow[];
}

interface Timeline {
  groups: TimelineGroup[];
  totalMs: number;
}

const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * The governor's "rate-limited / waiting on capacity" envelope in a tool result preview. Only for a
 * server that predates the `queued` field; a truncated preview that no longer parses is not one.
 */
function parseCapacity(preview: string | undefined): Capacity | null {
  if (!preview) return null;
  const trimmed = preview.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const v = JSON.parse(trimmed) as Record<string, unknown>;
    if (v.ok !== false || v.category !== "transient") return null;
    if (!("wait_seconds" in v || "queue_position" in v)) return null;
    return { waitSeconds: num(v.wait_seconds), queuePosition: num(v.queue_position) };
  } catch {
    return null;
  }
}

export function capacityOf(step: Step): Capacity | null {
  if (step.kind === "message") return null;
  if (step.queued) return { waitSeconds: num(step.wait_seconds), queuePosition: num(step.queue_position) };
  return parseCapacity(step.result_preview);
}

export function capacityLabel({ waitSeconds, queuePosition }: Capacity): string {
  // never invent a time: only wait_seconds produces one
  if (waitSeconds !== null) return `Waiting on capacity · ~${formatDuration(waitSeconds * 1000)}`;
  if (queuePosition !== null) return `Waiting on capacity · queued — position ${queuePosition}`;
  return "Waiting on capacity";
}

/** "840 ms", "9.2 s", "2 min 5 s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 === 0 ? `${m} min` : `${m} min ${s % 60} s`;
}

const startOf = (step: Step): number | null => {
  if (!step.timestamp) return null;
  const t = Date.parse(step.timestamp);
  return Number.isFinite(t) ? t : null;
};

const durationOf = (step: Step): number | null => {
  const d = num(step.duration_ms);
  return d !== null && d >= 0 ? d : null;
};

/** Whether any tool call carries a measured duration. Without one the waterfall has nothing to draw. */
function hasTimingData(steps: Step[]): boolean {
  return steps.some((s) => s.kind === "tool_call" && durationOf(s) !== null && startOf(s) !== null);
}

/**
 * Lay the steps out as a waterfall: each tool call at its start offset, as wide as its measured
 * duration, grouped by phase (Trace to Verify, then calls with no phase, then narration). Within a
 * group the order is the order the agent did them. Returns null when no step has timing data, so the
 * caller falls back to the flat list.
 */
export function buildTimeline(steps: Step[]): Timeline | null {
  if (!hasTimingData(steps)) return null;

  const starts = steps.map(startOf);
  const placed = starts.filter((t): t is number => t !== null);
  const origin = Math.min(...placed);
  let end = origin;
  steps.forEach((step, i) => {
    const t = starts[i];
    if (t === null) return;
    end = Math.max(end, t + (step.kind === "tool_call" ? (durationOf(step) ?? 0) : 0));
  });
  const totalMs = end - origin;

  const rows: TimelineRow[] = steps.map((step, index) => {
    const t = starts[index];
    const durationMs = step.kind === "tool_call" ? durationOf(step) : null;
    const capacity = capacityOf(step);
    const base = { index, step, durationMs, capacity, startMs: t === null ? null : t - origin };
    if (step.kind === "message" || t === null) return { ...base, placement: "none", leftPct: 0, widthPct: 0 };
    const leftPct = totalMs > 0 ? ((t - origin) / totalMs) * 100 : 0;
    if (capacity) return { ...base, placement: "stub", leftPct: Math.min(leftPct, 100 - MIN_BAR_PCT), widthPct: 0 };
    if (durationMs === null) return { ...base, placement: "point", leftPct: Math.min(leftPct, 100 - MIN_BAR_PCT), widthPct: 0 };
    const widthPct = Math.max(totalMs > 0 ? (durationMs / totalMs) * 100 : 0, MIN_BAR_PCT);
    return { ...base, placement: "bar", leftPct: Math.min(leftPct, 100 - widthPct), widthPct: Math.min(widthPct, 100) };
  });

  const groups = groupByKind(rows).map(({ kind, items }) => ({ kind, narration: kind === "notes", rows: items }));
  return { groups, totalMs };
}

// --- what kind of tool a step used, for grouping the trace ------------------------------------------

export type StepKind =
  | "jira"
  | "queries"
  | "runs"
  | "code"
  | "lineage"
  | "writing"
  | "web"
  | "helpers"
  | "skills"
  | "connected"
  | "commands"
  | "other"
  | "notes";

export const STEP_KIND_LABEL: Record<StepKind, string> = {
  jira: "Jira",
  queries: "Queries",
  runs: "Pipeline and job runs",
  code: "Code and files",
  lineage: "Lineage and reports",
  writing: "Writing files",
  web: "Web",
  helpers: "Helpers",
  skills: "Skills",
  connected: "Connected systems",
  commands: "Other commands",
  other: "Other steps",
  get notes() {
    return `${PRODUCT}'s notes`;
  },
};

/** Scotri's own commands (`python -m app.cli <command>`), by what they touch. */
const CLI_KIND: [RegExp, StepKind][] = [
  [/^jira-/, "jira"],
  [/^(databricks-select|dax-execute|reproduce-view|table-usage|kpi-lookup)$/, "queries"],
  [/^(job-trace|pipeline-runs|activity-runs|trigger-runs|job-runs|job-run-detail|refresh-history)$/, "runs"],
  [/^(mirror-|live-|registry-resolve$|retrieve$|docs-check$)/, "code"],
  [/^(lineage-|report-bindings$|platform-map-link$)/, "lineage"],
  [/^(export-doc|diagram-lint)$/, "writing"],
];

const TOOL_KIND: Record<string, StepKind> = {
  Read: "code",
  Grep: "code",
  Glob: "code",
  Write: "writing",
  Edit: "writing",
  MultiEdit: "writing",
  NotebookEdit: "writing",
  WebFetch: "web",
  WebSearch: "web",
  Task: "helpers",
  Agent: "helpers",
  Skill: "skills",
};

/** The `app.cli` command a Bash step ran, if it ran one ("jira-get-issue"); null otherwise. */
export function cliCommand(step: Step): string | null {
  const m = /-m\s+app\.cli\s+([a-z0-9-]+)/.exec(step.input_summary ?? "");
  return m ? m[1] : null;
}

function stepKind(step: Step): StepKind {
  if (step.kind === "message") return "notes";
  const tool = step.tool ?? "";
  if (tool === "Bash") {
    const command = cliCommand(step);
    if (command) return CLI_KIND.find(([re]) => re.test(command))?.[1] ?? "commands";
    return "commands";
  }
  if (TOOL_KIND[tool]) return TOOL_KIND[tool];
  if (tool.startsWith("mcp__")) return /jira|atlassian/i.test(tool) ? "jira" : "connected";
  return "other";
}

/**
 * The steps grouped by the kind of tool they used, groups in the order the run first used them (so the
 * list still reads as the story of the run), each group in the order the agent did them; the agent's
 * own notes come last.
 */
export function groupByKind<T extends { step: Step }>(items: T[]): { kind: StepKind; items: T[] }[] {
  const groups = new Map<StepKind, T[]>();
  for (const item of items) {
    const kind = stepKind(item.step);
    if (kind === "notes") continue;
    const list = groups.get(kind);
    if (list) list.push(item);
    else groups.set(kind, [item]);
  }
  const notes = items.filter((i) => i.step.kind === "message");
  const out = [...groups].map(([kind, list]) => ({ kind, items: list }));
  return notes.length ? [...out, { kind: "notes" as const, items: notes }] : out;
}

/** The phase a step belongs to, when the server named one this UI knows. */
export function knownPhase(step: Step): StepPhase | null {
  return step.phase && PHASE_ORDER.includes(step.phase) ? step.phase : null;
}

/** What a step did, short: an `app.cli` call reads as the command and its arguments, not the
 * `cd … && …/python -P -m` it is wrapped in. Anything else is shown as recorded. */
export function summaryOf(step: Step): string | undefined {
  const text = step.input_summary;
  if (!text) return undefined;
  const m = /-m\s+app\.cli\s+(.+)$/s.exec(text);
  return m && /python/i.test(text.slice(0, m.index)) ? m[1] : text;
}
