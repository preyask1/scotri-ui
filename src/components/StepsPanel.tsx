// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { getSteps } from "../api/scotriClient";
import type { EngagementStatus, Step } from "../api/types";
import { isRetryable, ScotriApiError } from "../api/types";
import {
  buildTimeline,
  capacityLabel,
  cliCommand,
  groupByKind,
  knownPhase,
  STEP_KIND_LABEL,
  type StepKind,
  capacityOf,
  formatDuration,
  PHASE_LABEL,
  PHASE_OPACITY,
  summaryOf,
  type TimelineGroup,
  type TimelineRow,
} from "../stepTimeline";
import { handedTo } from "../subagents";
import { AgentTag } from "./SubagentBadge";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { Icon } from "./ui";
import { PRODUCT } from "../brand";

const STEPS_INTERVAL_MS = 1500;
const MAX_BACKOFF_MS = 15000;

const isTerminal = (status: EngagementStatus) => status !== "queued" && status !== "running";

function StepView({ step, last, live }: { step: Step; last: boolean; live: boolean }) {
  const capacity = capacityOf(step);
  const isMessage = step.kind === "message";
  return (
    <li className="relative pb-3 pl-7 last:pb-0">
      {!last && <span aria-hidden className="absolute bottom-0 left-[9px] top-5 w-px bg-line-strong" />}
      <span
        aria-hidden
        className={`absolute left-0 top-1 flex h-[19px] w-[19px] items-center justify-center rounded-full border bg-surface ${
          capacity ? "border-warn/50 text-warn" : "border-line-strong text-muted"
        }`}
      >
        {last && live ? (
          <span className="h-1.5 w-1.5 animate-breathe rounded-full bg-fg" />
        ) : (
          <Icon name={isMessage ? "spark" : capacity ? "alert" : "check"} className="h-2.5 w-2.5" />
        )}
      </span>
      {isMessage ? (
        <div className="reply step-note pt-0.5">
          <ScotriMarkdown>{step.text ?? ""}</ScotriMarkdown>
        </div>
      ) : (
        <details className="group/step">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 pt-0.5 text-xs [&::-webkit-details-marker]:hidden">
            <span className="font-mono font-medium">{cliCommand(step) ?? step.tool ?? "tool"}</span>
            {capacity && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn">{capacityLabel(capacity)}</span>}
            {step.input_summary && (
              <span className="min-w-0 max-w-[22rem] truncate font-mono text-[11px] text-muted group-open/step:hidden">{step.input_summary}</span>
            )}
            <span className="ml-auto flex items-center gap-2 text-[11px] text-muted">
              {step.timestamp && new Date(step.timestamp).toLocaleTimeString()}
              <Icon name="chevronDown" className="h-3 w-3 transition-transform group-open/step:rotate-180" />
            </span>
          </summary>
          <div className="mt-2 space-y-1.5">
            {step.input_summary && (
              <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11px] text-muted">
                {step.input_summary}
              </pre>
            )}
            {step.result_preview && !capacity && (
              <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11px]">
                {step.result_preview}
              </pre>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

function rowSummary(row: TimelineRow): string {
  if (row.capacity) return "queued by the governor";
  if (row.durationMs !== null) return formatDuration(row.durationMs);
  return "no duration recorded";
}

function rowLabel(row: TimelineRow, phase: string): string {
  const start = row.startMs === null ? "start time unknown" : `started at ${formatDuration(row.startMs)}`;
  const by = row.step.agent ? `${row.step.agent}, ` : "";
  return `${by}${cliCommand(row.step) ?? row.step.tool ?? "tool"}, ${phase}, ${rowSummary(row)}, ${start}`;
}

function WaterfallRow({ row }: { row: TimelineRow }) {
  const { step, capacity, placement } = row;
  const phase = knownPhase(step);
  const phaseName = phase ? PHASE_LABEL[phase] : "no phase";
  // the command is the row's name already: the summary shows only its arguments
  const command = cliCommand(step);
  const full = summaryOf(step);
  const summary = command && full?.startsWith(command) ? full.slice(command.length).trim() : full;
  const opacity = step.phase ? PHASE_OPACITY[step.phase] : 0.25;
  const handed = step.agent ? null : handedTo(step.tool, step.input_summary);
  return (
    <li>
      <details className="group/step">
        <summary
          className="block cursor-pointer list-none rounded-md px-1 py-1.5 hover:bg-fg/[0.04] [&::-webkit-details-marker]:hidden"
          aria-label={rowLabel(row, phaseName)}
        >
          <span className="flex flex-wrap items-baseline gap-x-2 text-xs">
            {/* who made the step: a helper's own call is tagged with its name; main's hand-off names the helper */}
            {step.agent && <AgentTag agent={step.agent} />}
            {handed && <AgentTag agent={handed} handoff />}
            <span className="font-mono font-medium">{cliCommand(step) ?? step.tool ?? "tool"}</span>
            {phase && (
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <span aria-hidden className="inline-block h-1.5 w-3 rounded-full bg-fg" style={{ opacity: PHASE_OPACITY[phase] }} />
                {PHASE_LABEL[phase]}
              </span>
            )}
            <span className="tabular-nums text-[11px] text-muted">{rowSummary(row)}</span>
            {capacity && <span className="rounded-full bg-warn/15 px-2 py-0.5 text-[11px] text-warn">{capacityLabel(capacity)}</span>}
            {summary && (
              <span className="min-w-0 max-w-full flex-1 truncate font-mono text-[11px] text-muted group-open/step:hidden">{summary}</span>
            )}
          </span>
          <span aria-hidden className={`relative mt-1 block h-2 rounded-full bg-sunken ${capacity ? "scotri-queued" : ""}`}>
            {placement === "bar" && (
              <span className="absolute inset-y-0 rounded-full bg-fg" style={{ left: `${row.leftPct}%`, width: `${row.widthPct}%`, opacity }} />
            )}
            {placement === "point" && (
              <span
                className="absolute top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full border border-fg bg-surface"
                style={{ left: `${row.leftPct}%` }}
              />
            )}
            {placement === "stub" && (
              <span
                className="absolute inset-y-0 w-2 rounded-sm border border-dashed border-warn bg-warn/20"
                style={{ left: `${row.leftPct}%` }}
              />
            )}
          </span>
        </summary>
        <div className="mt-1 space-y-1.5 px-1 pb-1">
          {step.input_summary && (
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11px] text-muted">
              {step.input_summary}
            </pre>
          )}
          {step.result_preview && !capacity && (
            <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-sunken p-2.5 font-mono text-[11px]">
              {step.result_preview}
            </pre>
          )}
        </div>
      </details>
    </li>
  );
}

/** "Jira · 3": a group's heading, the same in the waterfall and the plain list. */
function GroupHeading({ kind, count }: { kind: StepKind; count: number }) {
  return (
    <h3 className="mb-0.5 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-muted">
      {STEP_KIND_LABEL[kind]}
      <span className="font-normal normal-case tracking-normal">· {count}</span>
    </h3>
  );
}

const groupLabel = (kind: StepKind, count: number) => `${STEP_KIND_LABEL[kind]}, ${count} ${count === 1 ? "step" : "steps"}`;

/**
 * One bar per tool call, offset by its start and sized by its measured duration, grouped by the kind of
 * tool (Jira, queries, code, …) and shaded by lifecycle phase with the mark's stroke opacities (Trace
 * faintest, Verify full). No teal: that colour is reserved for "checked". Each row names its phase in
 * text, so shade is never the only cue.
 */
function Waterfall({ groups, totalMs }: { groups: TimelineGroup[]; totalMs: number }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-[11px] tabular-nums text-muted" aria-hidden>
        <span>0</span>
        <span>{formatDuration(totalMs)}</span>
      </div>
      {groups.map((group) => {
        return (
          <section key={group.kind} aria-label={groupLabel(group.kind, group.rows.length)} className="mb-3 last:mb-0">
            <GroupHeading kind={group.kind} count={group.rows.length} />
            {group.narration ? (
              <ul className="space-y-1.5">
                {group.rows.map((r) => (
                  <li key={r.index} className="px-1">
                    {r.step.agent && (
                      <span className="mb-0.5 inline-block">
                        <AgentTag agent={r.step.agent} />
                      </span>
                    )}
                    {/* the agent writes its notes in Markdown: headings, lists, tables, code */}
                    <div className="reply step-note">
                      <ScotriMarkdown>{r.step.text ?? ""}</ScotriMarkdown>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {group.rows.map((r) => (
                  <WaterfallRow key={r.index} row={r} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * The agent's step-by-step trace for one job. Mounted only while expanded, so collapsed turns make no
 * requests. Polls while the job is live (so the trace streams in) and stops once it's terminal.
 */
export function StepsPanel({
  token,
  jobId,
  status,
  embedded = false,
}: {
  token: string;
  jobId: string;
  status: EngagementStatus;
  /** Inside the Details panel: no card of its own. */
  embedded?: boolean;
}) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  });
  const terminal = isTerminal(status);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = STEPS_INTERVAL_MS;

    const tick = async () => {
      if (cancelled) return;
      // the job status the fetch started under: if it was already terminal, this is the final fetch
      const wasTerminal = isTerminal(statusRef.current);
      try {
        const res = await getSteps(token, jobId);
        if (cancelled) return;
        setSteps(res.steps);
        setProblem(null);
        setRetrying(false);
        delay = STEPS_INTERVAL_MS;
        if (wasTerminal || isTerminal(res.status)) return;
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ScotriApiError && err.status === 401) {
          setProblem("Your session token is missing or invalid — update it in Settings.");
          return;
        }
        if (err instanceof ScotriApiError && err.status === 403) {
          setProblem("The step trace is only visible to the person who started this run.");
          return;
        }
        if (err instanceof ScotriApiError && err.status === 404) {
          if (!wasTerminal) {
            // A run in flight has no trace until the agent's session starts: not an error, keep polling.
            setSteps((prev) => prev ?? []);
            setProblem(null);
            setRetrying(false);
            delay = STEPS_INTERVAL_MS;
            timer = setTimeout(tick, delay);
            return;
          }
          // Finished: the server's own reason (job expired, transcript gone, never got a session).
          setProblem(`Step trace not available — ${err.message}`);
          return;
        }
        if (!isRetryable(err)) {
          setProblem(err instanceof Error ? err.message : "Could not load the step trace.");
          return;
        }
        setRetrying(true);
        delay = Math.min(delay * 2, MAX_BACKOFF_MS);
      }
      timer = setTimeout(tick, delay);
    };

    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // re-run when the job flips to terminal so one last fetch captures the final steps
  }, [token, jobId, terminal]);

  const live = !isTerminal(status);
  const timeline = useMemo(() => (steps ? buildTimeline(steps) : null), [steps]);
  return (
    <section aria-label="Steps" className={embedded ? "" : "card mt-1 p-4"}>
      <div className="mb-3 flex items-center justify-between">
        <span className="eyebrow">How {PRODUCT} got here</span>
        {steps && steps.length > 0 && (
          <span className="text-[11px] text-muted">
            {steps.length} {steps.length === 1 ? "step" : "steps"}
            {live && " so far"}
          </span>
        )}
      </div>
      {problem ? (
        <p className="text-xs text-muted">{problem}</p>
      ) : steps === null ? (
        <div className="space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-5" style={{ animationDelay: `${i * 120}ms`, width: `${90 - i * 18}%` }} />
          ))}
        </div>
      ) : steps.length === 0 ? (
        <p className="text-xs text-muted">{live ? "No steps yet…" : "No steps were recorded."}</p>
      ) : timeline ? (
        <Waterfall groups={timeline.groups} totalMs={timeline.totalMs} />
      ) : (
        groupByKind(steps.map((step, index) => ({ step, index }))).map((group) => (
          <section key={group.kind} aria-label={groupLabel(group.kind, group.items.length)} className="mb-3 last:mb-0">
            <GroupHeading kind={group.kind} count={group.items.length} />
            <ol className="mt-1.5">
              {group.items.map(({ step, index }, i) => (
                <StepView key={index} step={step} last={i === group.items.length - 1} live={live && index === steps.length - 1} />
              ))}
            </ol>
          </section>
        ))
      )}
      {retrying && !problem && <p className="mt-2 text-[11px] text-muted">Connection hiccup — retrying…</p>}
    </section>
  );
}
