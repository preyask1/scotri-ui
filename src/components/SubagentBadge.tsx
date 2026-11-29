// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useId, useRef, useState } from "react";
import type { SubagentActivity, TurnUsage } from "../api/types";
import {
  SUBAGENTS,
  describeWork,
  formatCost,
  formatDuration,
  formatTokenCount,
  isActive,
  isSubagentName,
  modelFamily,
  statusWords,
  subagentTitle,
  totalTokens,
} from "../subagents";
import { Icon } from "./ui";

// Each helper's accent (index.css: --color-agent-*). Spelled out so Tailwind sees every class.
const ACCENT: Record<string, { text: string; chip: string; dot: string }> = {
  "agent-scout": { text: "text-agent-scout", chip: "border-agent-scout/35 bg-agent-scout/10", dot: "bg-agent-scout" },
  "agent-scribe": { text: "text-agent-scribe", chip: "border-agent-scribe/35 bg-agent-scribe/10", dot: "bg-agent-scribe" },
  "agent-rootcause": { text: "text-agent-rootcause", chip: "border-agent-rootcause/35 bg-agent-rootcause/10", dot: "bg-agent-rootcause" },
  other: { text: "text-muted", chip: "border-line-strong bg-fg/[0.04]", dot: "bg-muted" },
};

const accentFor = (agent: string) => ACCENT[isSubagentName(agent) ? SUBAGENTS[agent].accent : "other"];

function StatusMark({ activity }: { activity: SubagentActivity }) {
  const accent = accentFor(activity.agent);
  if (isActive(activity.status)) {
    return (
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
        <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${accent.dot}`} />
        <span className={`relative inline-flex h-2 w-2 rounded-full ${accent.dot}`} />
      </span>
    );
  }
  if (activity.status === "completed") return <Icon name="check" className="h-3 w-3 shrink-0 text-ok" />;
  return <Icon name="alert" className="h-3 w-3 shrink-0 text-warn" />;
}

/** A small name tag for a step a helper made (or handed to one): "Scout", in its accent. */
export function AgentTag({ agent, handoff = false }: { agent: string; handoff?: boolean }) {
  const meta = isSubagentName(agent) ? SUBAGENTS[agent] : null;
  const accent = accentFor(agent);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-medium ${accent.chip}`}
      data-agent={agent}
    >
      <Icon name={meta?.icon ?? "spark"} className={`h-2.5 w-2.5 ${accent.text}`} />
      <span className="text-fg">{handoff ? `→ ${meta?.label ?? agent}` : meta?.label ?? agent}</span>
    </span>
  );
}

/** One helper as a chip: its icon in its accent, "Scout (Haiku)", and where it is (working, done, failed…). */
export function SubagentBadge({ activity }: { activity: SubagentActivity }) {
  const meta = isSubagentName(activity.agent) ? SUBAGENTS[activity.agent] : null;
  const accent = accentFor(activity.agent);
  const title = subagentTitle(activity);
  const words = statusWords(activity.status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${accent.chip}`}
      data-agent={activity.agent}
      data-status={activity.status}
    >
      <Icon name={meta?.icon ?? "spark"} className={`h-3 w-3 shrink-0 ${accent.text}`} />
      <span className="text-fg">{title}</span>
      <StatusMark activity={activity} />
      <span className="sr-only">{words}</span>
    </span>
  );
}

/**
 * Each helper the main agent called this turn: a badge and what it did, opening to the detail (its
 * model, time, tool calls, the kinds of work and the file it wrote). While the run is `live` a helper
 * still working reads "working…" and its row starts open; afterwards every row starts closed.
 */
export function SubagentActivityList({
  subagents,
  live = false,
  className = "",
}: {
  subagents: SubagentActivity[] | undefined;
  live?: boolean;
  className?: string;
}) {
  if (!subagents?.length) return null;
  const working = subagents.filter((s) => isActive(s.status)).length;
  const heading = live && working
    ? `${working} ${working === 1 ? "helper" : "helpers"} working`
    : `${subagents.length} ${subagents.length === 1 ? "helper" : "helpers"} called`;
  return (
    <div className={className}>
      <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{heading}</p>
      <ul className="flex flex-col gap-1" aria-label="Subagents">
        {subagents.map((s, i) => (
          <SubagentRow key={s.call_id ?? `${s.agent}-${i}`} activity={s} live={live} />
        ))}
      </ul>
    </div>
  );
}

function SubagentRow({ activity, live }: { activity: SubagentActivity; live: boolean }) {
  const active = isActive(activity.status);
  const work = describeWork(activity);
  const summary = active ? (work ? `${work}…` : "working…") : work ?? statusWords(activity.status).toLowerCase();
  const duration = formatDuration(activity.duration_ms);
  const family = modelFamily(activity.model);
  return (
    <li>
      <details open={live && active} className="group rounded-lg border border-line bg-canvas/40 px-2.5 py-1.5">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-xs [&::-webkit-details-marker]:hidden">
          <Icon name="chevronRight" className="h-3 w-3 shrink-0 text-muted transition-transform group-open:rotate-90" />
          <SubagentBadge activity={activity} />
          <span className="min-w-0 flex-1 truncate text-muted">{summary}</span>
          {duration && <span className="shrink-0 tabular-nums text-muted">{duration}</span>}
        </summary>
        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 pl-5 text-[11px] text-muted">
          <dt>Status</dt>
          <dd className="text-fg">{statusWords(activity.status)}</dd>
          {family && (
            <>
              <dt>Model</dt>
              <dd className="text-fg">{family}</dd>
            </>
          )}
          {activity.tool_uses != null && (
            <>
              <dt>Tool calls</dt>
              <dd className="tabular-nums text-fg">{activity.tool_uses}</dd>
            </>
          )}
          {activity.work.length > 0 && (
            <>
              <dt>Used</dt>
              <dd className="text-fg">{activity.work.map((w) => `${w.name} ×${w.count}`).join(", ")}</dd>
            </>
          )}
          {activity.files.length > 0 && (
            <>
              <dt>Wrote</dt>
              <dd className="font-mono text-fg">{activity.files.join(", ")}</dd>
            </>
          )}
        </dl>
      </details>
    </li>
  );
}

/**
 * The finished turn's tokens and cost as a pill, opening to the split by model and by helper. The server
 * sends `usage` to admins only, so for anyone else there is nothing to draw.
 */
export function TurnUsagePill({ usage }: { usage: TurnUsage | null | undefined }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!usage) return null;
  const tokens = totalTokens(usage);
  const cost = formatCost(usage.cost_usd);
  const label = [cost, `${formatTokenCount(tokens)} tokens`].filter(Boolean).join(" · ");
  return (
    <span ref={root} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        title="This turn's tokens and cost (admins only)"
        className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] tabular-nums text-muted hover:border-line-strong hover:text-fg"
      >
        <Icon name="chart" className="h-3 w-3" />
        {label}
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Turn usage"
          className="absolute bottom-full right-0 z-30 mb-2 w-72 rounded-xl border border-line bg-surface p-3 text-[11px] shadow-pop"
        >
          <UsageTable
            title="By model"
            rows={usage.by_model.map((m) => ({ key: m.model, name: modelFamily(m.model) ?? m.model, tokens: totalTokens(m), cost: m.cost_usd }))}
          />
          {usage.subagents.length > 0 && (
            <UsageTable
              title="By helper"
              rows={usage.subagents.map((s, i) => ({
                key: `${s.agent}-${i}`,
                name: subagentTitle(s),
                tokens: totalTokens(s),
                cost: s.cost_usd,
              }))}
            />
          )}
          <p className="mt-2 text-muted">Priced from the token counts with the server's price table.</p>
        </div>
      )}
    </span>
  );
}

function UsageTable({ title, rows }: { title: string; rows: { key: string; name: string; tokens: number; cost: number | null }[] }) {
  if (!rows.length) return null;
  return (
    <table className="mb-2 w-full">
      <caption className="mb-1 text-left font-medium text-fg">{title}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td className="py-0.5 pr-2 text-fg">{r.name}</td>
            <td className="py-0.5 pr-2 text-right tabular-nums text-muted">{formatTokenCount(r.tokens)}</td>
            <td className="py-0.5 text-right tabular-nums text-fg">{formatCost(r.cost) ?? "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
