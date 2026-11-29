// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import type { PlanStep } from "../api/types";
import { planSummary } from "../runPlan";
import { Icon } from "./ui";

function StepMark({ status, live }: { status: PlanStep["status"]; live: boolean }) {
  if (status === "completed") {
    return (
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ok/15 text-ok">
        <Icon name="check" className="h-3 w-3" />
      </span>
    );
  }
  if (status === "in_progress" && live) {
    return (
      <span
        aria-hidden
        className="h-4 w-4 shrink-0 rounded-full border-2 border-line-strong border-t-fg motion-safe:animate-spin"
      />
    );
  }
  if (status === "in_progress") {
    // the run ended with this step under way: it stopped there, so no spinner
    return (
      <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-[1.5px] border-warn/70">
        <span className="h-1.5 w-1.5 rounded-full bg-warn/80" />
      </span>
    );
  }
  return <span aria-hidden className="h-4 w-4 shrink-0 rounded-full border-[1.5px] border-dashed border-muted/70" />;
}

function statusWords(status: PlanStep["status"], live: boolean): string {
  if (status === "completed") return "done";
  if (status === "in_progress") return live ? "in progress" : "not finished";
  return live ? "to do" : "not reached";
}

/**
 * The agent's own step list (backend #117): what it plans to do, ticked off as it goes. While the run
 * works the live `step` line stays under it as "what it is doing right now"; once it ends the list stays
 * on the turn, open by default and folded with its heading, with any step it didn't reach marked so.
 */
export function PlanChecklist({
  steps,
  live = true,
  className = "",
}: {
  steps: PlanStep[];
  /** The run is still going: the current step spins. A finished run's list can be folded. */
  live?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(true);
  if (steps.length === 0) return null;
  const summary = planSummary(steps);
  const heading = (
    <>
      Plan <span className="normal-case tracking-normal tabular-nums">· {summary}</span>
    </>
  );
  return (
    <div className={`rounded-xl border border-line bg-canvas/40 px-3 py-2.5 ${className}`}>
      {live ? (
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{heading}</p>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`flex w-full items-center gap-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-muted hover:text-fg ${open ? "mb-1.5" : ""}`}
        >
          <Icon name="chevronDown" className={`h-3 w-3 transition-transform ${open ? "" : "-rotate-90"}`} />
          <span>{heading}</span>
        </button>
      )}
      {(live || open) && (
        <ol className="flex flex-col gap-1.5" aria-label={`Plan, ${summary}`}>
          {steps.map((step, i) => (
            <li
              key={`${i}-${step.content}`}
              aria-current={live && step.status === "in_progress" ? "step" : undefined}
              className="flex items-start gap-2 text-[13px] leading-5"
            >
              <span className="mt-0.5 flex">
                <StepMark status={step.status} live={live} />
              </span>
              <span
                className={
                  step.status === "completed"
                    ? "text-muted"
                    : step.status === "in_progress" && live
                      ? "font-medium text-fg"
                      : "text-fg/80"
                }
              >
                {step.content}
                <span className="sr-only"> ({statusWords(step.status, live)})</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
