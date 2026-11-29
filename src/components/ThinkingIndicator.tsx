// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import type { JobProgress, PlanStep, QueueInfo, SubagentActivity } from "../api/types";
import { PlanChecklist } from "./PlanChecklist";
import { SubagentActivityList } from "./SubagentBadge";
import { ScotriMark } from "./ScotriMark";
import { Icon } from "./ui";
import { useCapabilities } from "../auth/capabilities";
import { PRODUCT } from "../brand";

// Short names for the lifecycle stages in the stage row. The server's own `phase_label` is the
// main line; these only need to fit in a chip. An unknown phase falls back to its phase_label.
const STAGE_CHIPS: Record<string, string> = {
  intake: "Intake",
  verdict: "Verdict",
  impact: "Impact",
  plan: "Plan",
  testing: "Tests",
  proposal: "Proposal",
  handoff: "Handoff",
  jira_update: "Jira",
};

// No tool call for this long while still "running" is worth a hint: a hung run otherwise looks
// identical to a slow one until the server's 20-minute limit ends it.
const STALL_AFTER_MS = 3 * 60 * 1000;

// Before the first progress arrives (queued, or a server without live progress), these are
// playful, meaning-free filler words shown on a timer purely to
// signal "still actively working" — not a claim about what's actually happening right now.
const PHASES = [
  "Pondering…",
  "Noodling…",
  "Percolating…",
  "Marinating…",
  "Puzzling…",
  "Conjuring…",
  "Tinkering…",
  "Meandering…",
  "Wondering…",
  "Herding thoughts…",
  "Moseying along…",
  "Foraging for answers…",
  "Mulling it over…",
  "Brewing…",
  "Churning…",
  "Coalescing…",
  "Doodling…",
  "Dreaming…",
  "Forging ahead…",
  "Gathering thoughts…",
  "Juggling ideas…",
  "Mapping it out…",
  "Sparking ideas…",
  "Stirring the pot…",
  "Untangling…",
  "Weaving it together…",
  "Zooming in…",
  "Thinking…",
  "Working on it…",
  "One moment…",
];

// Scotri-brand-flavored status lines (query governor, write block, aperture, etc.) — flavor
// text in the product's own voice, not a live readout of the current job's actual state.
const LIFECYCLE = [
  "Establishing the lens…",
  "Tracing repository boundaries.",
  "Presence claimed.",
  "Holding investigation slot.",
  "Heartbeat synchronized.",
  "Claim released cleanly.",
  "Held by query governor.",
  "Stepping at the gate.",
  "Awaiting concurrency slot.",
  "Quota safe. Resuming scan.",
  "Request deferred to avoid saturation.",
  "Opening the aperture.",
  "Reading the mirror.",
  "Scanning production telemetry.",
  "Drilling into partition details.",
  "Reconciling registry twins.",
  "Evaluating history window.",
  "Write block active. Stopping at paper.",
  "Enforcing SELECT-only guard.",
  "Operation halted: the seam remains open.",
  "Bypassing write engine: no traces left behind.",
  "Settling on single finding.",
  "Assertion passed.",
  "Truth verified.",
  "Scan complete. Findings ink-stamped.",
  "Redacting session secrets.",
];

const MESSAGES = [...PHASES, ...LIFECYCLE];
// A business user sees no developer wording: none of the lifecycle lines.
const BUSINESS_MESSAGES = PHASES;

// The "queued" state (held at the concurrency governor, not yet running) gets its own small,
// themed pool — previously this was a single hardcoded string, so it never varied.
const QUEUED_MESSAGES = [
  "Queued — waiting for a free slot…",
  "Held by query governor.",
  "Awaiting concurrency slot.",
  "Stepping at the gate.",
  "Quota safe — hang tight.",
  "Request deferred to avoid saturation.",
];

function pickNextIndex(current: number, length: number): number {
  if (length <= 1) return 0;
  let next = Math.floor(Math.random() * length);
  while (next === current) next = Math.floor(Math.random() * length);
  return next;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function StageRow({ progress }: { progress: JobProgress }) {
  // Only stages actually reached are shown: the lifecycle skips stages (a "not a bug" verdict
  // ends early), so listing every possible stage would promise steps that may never come.
  const stages = progress.phases_seen.filter((p) => p !== "starting" && p !== "working");
  if (stages.length === 0) return null;
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label="Stages reached">
      {stages.map((stage, i) => {
        const current = stage === progress.phase;
        return (
          <li key={stage} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden className="text-[10px] text-muted">›</span>}
            <span
              aria-current={current ? "step" : undefined}
              className={
                current
                  ? "rounded-full border border-line-strong bg-fg/[0.06] px-2 py-0.5 text-[11px] font-medium text-fg"
                  : "rounded-full px-2 py-0.5 text-[11px] text-muted"
              }
            >
              {!current && <span aria-hidden>✓ </span>}
              {STAGE_CHIPS[stage] ?? (current ? progress.phase_label : stage)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** "Scotri is busy — you're #2 in line (3 of 3 running)", from the server's queue view. */
function queueMessage(queue: QueueInfo): string {
  const busy = queue.max_running > 0 ? ` (${queue.running} of ${queue.max_running} running)` : "";
  return `${PRODUCT} is busy — you're #${queue.position} in line${busy}. It starts on its own when a slot frees up.`;
}

export function ThinkingIndicator({
  startedAt,
  queued,
  queue,
  progress,
  progressReceivedAt,
  activityAt,
  step,
  plan = [],
  subagents = [],
  revising,
  rebuttal,
  verifying,
  reconnecting,
  onStop,
}: {
  startedAt: number;
  queued: boolean;
  /** Place in line when Scotri is busy and this job waits for a free slot. */
  queue?: QueueInfo | null;
  progress?: JobProgress | null;
  progressReceivedAt?: number;
  /** Browser time of the latest streamed step; newer than the progress reading, it resets the idle clock. */
  activityAt?: number;
  /** The latest step from the live stream, in plain words. */
  step?: string | null;
  /** The agent's own step list from the live stream; shown instead of the stage row once there is one. */
  plan?: PlanStep[];
  /** The helpers the main agent called so far live from the stream. */
  subagents?: SubagentActivity[];
  /** The answer went back for another turn (answer check, DAX floor or rebuttal); the streamed text was dropped. */
  revising?: boolean;
  /** That turn is the rebuttal after a second opinion. */
  rebuttal?: boolean;
  /** A second model is checking the verdict against the run's evidence. */
  verifying?: boolean;
  /** The live connection dropped and is being re-opened. */
  reconnecting?: boolean;
  onStop?: () => Promise<void>;
}) {
  const [stopping, setStopping] = useState(false);
  // A business user sees neither tool names ("Using databricks-query") nor the lifecycle stage row.
  const business = useCapabilities().business_profile;
  const messages = business ? BUSINESS_MESSAGES : MESSAGES;
  const [now, setNow] = useState(() => Date.now());
  const [phaseIndex, setPhaseIndex] = useState(() => Math.floor(Math.random() * MESSAGES.length));
  const [queuedIndex, setQueuedIndex] = useState(() => Math.floor(Math.random() * QUEUED_MESSAGES.length));

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const cycle = setInterval(() => {
      if (queued) setQueuedIndex((i) => pickNextIndex(i, QUEUED_MESSAGES.length));
      else setPhaseIndex((i) => pickNextIndex(i, messages.length));
    }, 4000);
    return () => clearInterval(cycle);
  }, [queued, messages.length]);

  const live = !queued && progress ? progress : null;
  // Idle time measured from the server's own clock at poll time, then aged with the browser clock
  // since that poll arrived, so a skewed client clock can't fake (or hide) a stall.
  // A streamed step after that reading is activity the reading can't show: count idle from the step instead.
  const idleMs = !live
    ? 0
    : activityAt && activityAt > (progressReceivedAt ?? 0)
      ? Math.max(0, now - activityAt)
      : Math.max(
          0,
          live.elapsed_seconds * 1000 -
            (Date.parse(live.last_activity_at) - Date.parse(live.started_at)) +
            (progressReceivedAt ? now - progressReceivedAt : 0),
        );
  const stalled = live !== null && idleMs >= STALL_AFTER_MS;

  return (
    <div className="flex flex-col gap-3" role="status">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas/60">
          <ScotriMark size={22} state={queued ? "queued" : verifying ? "aperture" : "scan"} className="text-fg/80" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium" aria-live="polite">
            {queued && queue
              ? queueMessage(queue)
              : queued
                ? QUEUED_MESSAGES[queuedIndex]
                : reconnecting
                  ? "Reconnecting…"
                  : revising
                  ? rebuttal
                    ? "Running the check the second opinion asked for…"
                    : "Revising the answer…"
                  : verifying
                  ? "Getting a second opinion on the verdict…"
                  : step
                    ? business ? "Looking up the figures…" : `${step}…`
                    : live
                  ? `${live.phase_label}…`
                  : messages[phaseIndex % messages.length]}
          </p>
          <p className="mt-0.5 flex items-center gap-2 text-xs tabular-nums text-muted">
            <span>{formatElapsed(now - startedAt)}</span>
            {live && live.tool_calls > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>
                  {live.tool_calls} {live.tool_calls === 1 ? "step" : "steps"}
                </span>
              </>
            )}
          </p>
        </div>
        {onStop && (
          <button
            type="button"
            disabled={stopping}
            onClick={async () => {
              setStopping(true);
              try {
                await onStop();
              } finally {
                setStopping(false);
              }
            }}
            className="btn btn-secondary btn-sm shrink-0"
          >
            {queued && queue ? (stopping ? "Cancelling…" : "Cancel") : stopping ? "Stopping…" : "Stop"}
          </button>
        )}
      </div>
      {plan.length > 0 ? <PlanChecklist steps={plan} /> : live && !business && <StageRow progress={live} />}
      {!business && <SubagentActivityList subagents={subagents} live />}
      {/* an indeterminate shimmer: the run has no known length, so no fake percentage */}
      <div aria-hidden className="skeleton h-1 w-full rounded-full" />
      {stalled && (
        <p className="flex items-center gap-2 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" />
          No activity for {formatElapsed(idleMs)} — it may be stuck. You can stop it and send it again.
        </p>
      )}
    </div>
  );
}
