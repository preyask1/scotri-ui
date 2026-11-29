// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useMemo, useSyncExternalStore } from "react";
import type { PlanStep, SubagentActivity } from "../api/types";
import { SUBAGENTS, isSubagentName, upsertSubagent } from "../subagents";

/**
 * What a running turn is showing right now, from its event stream: the answer so far, the latest step.
 * It is a preview only (the finished `result` replaces it), so it lives in memory and never in history.
 */
interface LiveRun {
  text: string;
  /** Plain words for the latest thing the agent did, e.g. "Running a query". */
  step: string | null;
  /** The agent's own step list (backend #117), shown as a checklist; empty until it writes one. */
  plan: PlanStep[];
  /**
   * The answer went back to the agent for another turn and the text so far was dropped: the answer check,
   * the DAX floor (a dashboard bug verdict that never queried the published model), or the rebuttal turn
   * after a second opinion. The stream doesn't say which; `rebuttal` tells the last one apart.
   */
  revising: boolean;
  /** This revision came after a second opinion: the agent's one rebuttal turn, running the check it asked for. */
  rebuttal: boolean;
  /** A second opinion on the verdict is running; the text so far stands. */
  verifying: boolean;
  /** The connection dropped and is being re-opened. */
  reconnecting: boolean;
  /** Each subagent call so far, in call order, as the stream last described it. */
  subagents: SubagentActivity[];
}

const EMPTY: LiveRun = { text: "", step: null, plan: [], revising: false, rebuttal: false, verifying: false, reconnecting: false, subagents: [] };
const THROTTLE_MS = 100;

const runs = new Map<string, LiveRun>();
const listeners = new Map<string, Set<() => void>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

// What the screen sees. `runs` takes every delta at once; `shown` catches up at most every THROTTLE_MS,
// so a fast stream re-parses the Markdown ten times a second, not once per line.
const shown = new Map<string, LiveRun>();

function publish(jobId: string) {
  const run = runs.get(jobId);
  if (run) shown.set(jobId, run);
  else shown.delete(jobId);
  listeners.get(jobId)?.forEach((l) => l());
}

function schedule(jobId: string) {
  if (timers.has(jobId)) return;
  timers.set(
    jobId,
    setTimeout(() => {
      timers.delete(jobId);
      publish(jobId);
    }, THROTTLE_MS),
  );
}

function update(jobId: string, patch: (run: LiveRun) => LiveRun, now = false) {
  runs.set(jobId, patch(runs.get(jobId) ?? EMPTY));
  if (now) {
    clearTimeout(timers.get(jobId));
    timers.delete(jobId);
    publish(jobId);
  } else schedule(jobId);
}

export const liveRuns = {
  appendText: (jobId: string, delta: string) => update(jobId, (r) => ({ ...r, text: r.text + delta, revising: false })),
  setStep: (jobId: string, step: string) => update(jobId, (r) => ({ ...r, step }), true),
  setPlan: (jobId: string, plan: PlanStep[]) => update(jobId, (r) => ({ ...r, plan }), true),
  /** One subagent call's latest state: replaces its earlier one, or adds it. */
  setSubagent: (jobId: string, subagent: SubagentActivity) =>
    update(jobId, (r) => ({ ...r, subagents: upsertSubagent(r.subagents, subagent) }), true),
  /** Every call at once, from a snapshot: a client that joined late; replayed events then bring it up to date. */
  setSubagents: (jobId: string, subagents: SubagentActivity[]) => update(jobId, (r) => ({ ...r, subagents }), true),
  /** The label of the subagent a step came from ("Scout"), or null when it isn't one this run knows. */
  subagentLabel(jobId: string, callId: string | null): string | null {
    if (!callId) return null;
    const found = (runs.get(jobId) ?? EMPTY).subagents.find((s) => s.call_id === callId);
    if (!found) return null;
    return isSubagentName(found.agent) ? SUBAGENTS[found.agent].label : found.label;
  },
  /** Another turn replaces the answer. After a second opinion that turn is the rebuttal: the review is over until it ends. */
  revise: (jobId: string) =>
    update(jobId, (r) => ({ ...r, text: "", revising: true, rebuttal: r.rebuttal || r.verifying, verifying: false }), true),
  setVerifying: (jobId: string) => update(jobId, (r) => ({ ...r, revising: false, verifying: true }), true),
  setReconnecting(jobId: string, reconnecting: boolean) {
    if ((runs.get(jobId) ?? EMPTY).reconnecting === reconnecting) return;
    update(jobId, (r) => ({ ...r, reconnecting }), true);
  },
  /** The step list as last received (not the throttled one on screen): what the turn keeps once the run ends. */
  planOf: (jobId: string): PlanStep[] => (runs.get(jobId) ?? EMPTY).plan,
  /** The run is over (finished, cancelled, or followed by polling instead): forget the preview. */
  clear(jobId: string) {
    clearTimeout(timers.get(jobId));
    timers.delete(jobId);
    runs.delete(jobId);
    publish(jobId);
  },
};

const subscribe = (jobId: string) => (listener: () => void) => {
  let set = listeners.get(jobId);
  if (!set) listeners.set(jobId, (set = new Set()));
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(jobId);
  };
};

export function useLiveRun(jobId: string): LiveRun {
  // one subscribe function per job id: a new one each render would unsubscribe and resubscribe every time
  const subscribeToJob = useMemo(() => subscribe(jobId), [jobId]);
  return useSyncExternalStore(subscribeToJob, () => shown.get(jobId) ?? EMPTY);
}

// --- plain words for the agent's tools (names only: a tool's input is never shown) -----------------

const TOOL_WORDS: Record<string, string> = {
  Bash: "Running a command",
  Read: "Reading a file",
  Grep: "Searching the code",
  Glob: "Looking for files",
  WebFetch: "Reading a web page",
  WebSearch: "Searching the web",
  Write: "Writing a file",
  Edit: "Writing a file",
  Task: "Asking a helper",
  Agent: "Asking a helper",
};

export function stepLabel(tool: string, skill: string | null): string {
  if (tool === "Skill") return skill ? `Using ${skill}` : "Using a skill";
  if (TOOL_WORDS[tool]) return TOOL_WORDS[tool];
  if (tool.startsWith("mcp__")) return "Checking a connected system";
  return "Working";
}
