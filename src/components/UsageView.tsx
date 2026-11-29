// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useState } from "react";
import { getMyUsage } from "../api/scotriClient";
import type { UsageResponse } from "../api/types";
import { EmptyState, ErrorBanner, Icon, Page, PageHeader, SkeletonRows } from "./ui";
import type { IconName } from "./ui";

const usd = (x: number | null | undefined) => (x === null || x === undefined ? "–" : `$${x.toFixed(x < 1 ? 3 : 2)}`);
const took = (ms: number | null | undefined) =>
  ms === null || ms === undefined ? "–" : ms >= 60000 ? `${(ms / 60000).toFixed(1)} min` : `${Math.round(ms / 1000)} s`;

const num = (x: number | null | undefined) => (x === null || x === undefined ? "–" : x.toLocaleString());

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon: IconName }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between text-muted">
        <span className="eyebrow">{label}</span>
        <Icon name={icon} className="h-4 w-4" />
      </div>
      <div className="mt-2 font-display text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Daily spend as bars: one bar per day in the period, so a spike (or a quiet week) shows at a glance. */
function DailySpend({ runs, days }: { runs: UsageResponse["runs"]; days: number }) {
  const series = useMemo(() => {
    const byDay = new Map<string, { cost: number; runs: number }>();
    for (const r of runs) {
      const d = new Date(r.created_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const cur = byDay.get(key) ?? { cost: 0, runs: 0 };
      cur.cost += r.cost_usd ?? 0;
      cur.runs += 1;
      byDay.set(key, cur);
    }
    const out: { key: string; label: string; cost: number; runs: number }[] = [];
    const today = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push({ key, label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), ...(byDay.get(key) ?? { cost: 0, runs: 0 }) });
    }
    return out;
  }, [runs, days]);
  const max = Math.max(...series.map((d) => d.cost), 0.000001);
  const total = series.reduce((a, d) => a + d.cost, 0);
  if (total === 0 && series.every((d) => d.runs === 0)) return null;
  return (
    <section aria-label="Daily spend" className="card mb-6 p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-display text-sm font-semibold">Daily spend</h2>
        <span className="text-xs text-muted">peak {usd(max)}</span>
      </div>
      <div role="img" aria-label={`Daily spend over the last ${days} days, total ${usd(total)}`} className="flex h-28 items-end gap-[3px]">
        {series.map((d) => (
          <div key={d.key} className="group/bar relative flex h-full min-w-0 flex-1 items-end" title={`${d.label}: ${usd(d.cost)} across ${d.runs} ${d.runs === 1 ? "run" : "runs"}`}>
            <div
              className={`w-full rounded-t-[3px] transition-colors ${d.cost > 0 ? "bg-fg/70 group-hover/bar:bg-fg" : d.runs > 0 ? "bg-fg/20" : "bg-fg/[0.07]"}`}
              style={{ height: `${Math.max(d.cost > 0 ? 4 : 2, (d.cost / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted">
        <span>{series[0]?.label}</span>
        <span>{series[series.length - 1]?.label}</span>
      </div>
    </section>
  );
}

/** A developer's own usage: what their runs cost and how long they took.
 * Each cost is that turn's own share, so a follow-up counts only what it added. */
export function UsageView({
  token,
  onOpenJob,
}: {
  token: string;
  /** `conversationId`, when the server sent one, still opens the run after the job store forgets it. */
  onOpenJob: (jobId: string, conversationId?: string | null) => void;
}) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<UsageResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getMyUsage(token, days)
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setError(null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        else setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [token, days]);

  const t = data?.summary.totals;
  return (
    <Page wide>
      <PageHeader
        icon="chart"
        title="My usage"
        description="What your runs cost. A follow-up in a conversation counts only what it added."
        actions={
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Period"
            className="field h-9 w-auto py-0 pr-8 text-[13px]"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        }
      />
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {!data && !error && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[104px]" style={{ animationDelay: `${i * 100}ms` }} />
            ))}
          </div>
          <SkeletonRows rows={4} className="h-11" />
        </div>
      )}
      {t && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon="chart" label="Spent" value={t.runs_with_cost ? usd(t.cost_usd) : "–"} />
            <Stat icon="spark" label="Runs" value={String(t.runs)} sub={t.follow_ups ? `${t.follow_ups} follow-ups` : undefined} />
            <Stat icon="ticket" label="Typical run" value={usd(t.cost_per_run.median)} sub="median cost" />
            <Stat icon="steps" label="Typical duration" value={took(t.duration_ms.median)} sub="median" />
          </div>
          {t.tokens && t.queries && (
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat icon="steps" label="Total time" value={took(t.duration_ms_total)} sub="across all runs" />
              <Stat icon="spark" label="Tokens" value={num(t.tokens.total)} sub={`in ${num(t.tokens.input)} · out ${num(t.tokens.output)}`} />
              <Stat icon="chart" label="SQL queries" value={num(t.queries.sql)} />
              <Stat icon="chart" label="DAX queries" value={num(t.queries.dax)} />
            </div>
          )}
          <DailySpend runs={data.runs} days={days} />
          {t.runs_without_cost > 0 && (
            <p className="mb-4 text-xs leading-relaxed text-muted">
              {t.runs_without_cost} of these runs have no recorded cost: they finished before costs were kept, or stopped
              before the runtime reported one.
            </p>
          )}
          {data.runs.length === 0 ? (
            <EmptyState icon="chart" title="No runs in this period">
              Runs you start will show up here with what they cost.
            </EmptyState>
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-fg/[0.03]">
                    <tr className="eyebrow">
                      <th className="px-4 py-2.5 font-medium">When</th>
                      <th className="px-4 py-2.5 font-medium">Asked</th>
                      <th className="px-4 py-2.5 text-right font-medium">Cost</th>
                      <th className="px-4 py-2.5 text-right font-medium">Tokens</th>
                      <th className="px-4 py-2.5 text-right font-medium">SQL</th>
                      <th className="px-4 py-2.5 text-right font-medium">DAX</th>
                      <th className="px-4 py-2.5 text-right font-medium">Took</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.runs.map((r) => (
                      <tr key={r.job_id} className="border-t border-line transition-colors hover:bg-fg/[0.03]">
                        <td className="whitespace-nowrap px-4 py-3 text-[13px] text-muted">
                          {new Date(r.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                        </td>
                        <td className="max-w-[28rem] px-4 py-3">
                          <button onClick={() => onOpenJob(r.job_id, r.conversation_id)} className="max-w-full truncate text-left font-medium hover:underline">
                            {r.follow_up ? "↳ " : ""}
                            {r.prompt_preview}
                          </button>
                          {r.status !== "succeeded" && <span className="ml-2 chip text-muted">{r.status}</span>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{usd(r.cost_usd)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted">{num(r.total_tokens)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted">{num(r.sql_queries)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted">{num(r.dax_queries)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted">{took(r.duration_ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </Page>
  );
}
