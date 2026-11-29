// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useRef, useState } from "react";
import { getConversation, listSweeps } from "../api/scotriClient";
import type { SweepRun } from "../api/types";
import { isTerminalStatus } from "../api/types";
import { groupByDay } from "../sweepDays";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { EmptyState, ErrorBanner, Icon, Page, PageHeader, SkeletonRows } from "./ui";

const VERDICT_LABELS: Record<string, string> = {
  confirmed_bug: "Confirmed bug",
  not_a_bug: "Not a bug",
  inconclusive: "Inconclusive",
  story: "Story",
};

const VERDICT_TONE: Record<string, string> = {
  confirmed_bug: "border-bad/30 bg-bad/10 text-bad",
  not_a_bug: "border-ok/30 bg-ok/10 text-ok",
  inconclusive: "border-warn/30 bg-warn/10 text-warn",
};

const STATUS_LABELS: Record<string, string> = {
  queued: "Waiting",
  running: "Running",
  failed: "Failed",
  cancelled: "Cancelled",
  timed_out: "Timed out",
};

const SEARCH_DEBOUNCE_MS = 250;

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function SweepCard({
  run,
  token,
  open,
  onToggle,
  onOpenConversation,
  onContinue,
}: {
  run: SweepRun;
  token: string;
  open: boolean;
  onToggle: () => void;
  onOpenConversation: (jobId: string, conversationId: string) => void;
  onContinue: (run: SweepRun, message: string) => Promise<boolean>;
}) {
  const [answer, setAnswer] = useState<string | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const finished = isTerminalStatus(run.status);
  const cardRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (!open || answer !== undefined || !run.conversation_id) return;
    let cancelled = false;
    getConversation(token, run.conversation_id)
      .then((conv) => {
        if (cancelled) return;
        const turn = conv.turns.find((t) => t.job_id === run.job_id) ?? conv.turns[0];
        setAnswer(turn?.result ?? turn?.error ?? null);
      })
      .catch((err) => !cancelled && setLoadError(err instanceof Error ? err.message : "Could not load the answer"));
    return () => {
      cancelled = true;
    };
  }, [open, answer, run.conversation_id, run.job_id, token]);

  useEffect(() => {
    if (open) cardRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  const send = async () => {
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    const ok = await onContinue(run, message);
    setSending(false);
    if (ok) setDraft("");
  };

  const headline = run.title || run.summary || run.ticket_key || "Ticket investigation";
  return (
    <li ref={cardRef} className="card card-hover animate-fade-in overflow-hidden">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 px-5 py-4 text-left">
        <Icon name="ticket" className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            {run.ticket_key && <span className="font-mono text-sm font-semibold">{run.ticket_key}</span>}
            <span className="min-w-0 font-medium">{headline !== run.ticket_key ? headline : ""}</span>
          </div>
          {run.summary && run.summary !== headline && <div className="mt-0.5 text-sm text-muted">{run.summary}</div>}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {run.verdict && (
              <span className={`chip ${VERDICT_TONE[run.verdict] ?? ""}`}>{VERDICT_LABELS[run.verdict] ?? run.verdict}</span>
            )}
            {run.confidence && <span>{run.confidence} confidence</span>}
            {STATUS_LABELS[run.status] && <span className="chip">{STATUS_LABELS[run.status]}</span>}
            <span>· {formatDate(run.created_at)}</span>
            {run.continuations.length > 0 && (
              <span className="inline-flex items-center gap-1 text-fg">
                · <Icon name="reply" className="h-3.5 w-3.5" />
                {run.continuations.length === 1 ? "you followed up" : `you followed up ${run.continuations.length} times`}
              </span>
            )}
          </div>
        </div>
        <Icon name="chevronDown" className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="animate-fade-in space-y-4 border-t border-line px-5 py-4 text-sm">
          {loadError && <ErrorBanner>{loadError}</ErrorBanner>}
          {answer === undefined && !loadError && <SkeletonRows rows={2} className="h-[60px]" />}
          {answer === null && <p className="text-muted">No answer was stored for this run.</p>}
          {answer && (
            <div className="max-h-[32rem] overflow-y-auto rounded-xl border border-line bg-canvas/60 p-4">
              <div className="reply">
                <ScotriMarkdown>{answer}</ScotriMarkdown>
              </div>
            </div>
          )}

          {run.continuations.length > 0 && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Your follow-ups</div>
              <ul className="space-y-1">
                {run.continuations.map((c) => (
                  <li key={c.conversation_id}>
                    <button
                      onClick={() => onOpenConversation(c.job_id, c.conversation_id)}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-fg/[0.05]"
                    >
                      <Icon name="reply" className="h-3.5 w-3.5 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1 truncate">{c.title || c.prompt}</span>
                      <span className="shrink-0 text-xs text-muted">{formatDate(c.created_at)}</span>
                      <Icon name="arrowRight" className="h-3.5 w-3.5 shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {finished ? (
            <div>
              <label htmlFor={`continue-${run.job_id}`} className="mb-1.5 block text-xs font-medium text-muted">
                Continue this investigation
              </label>
              <textarea
                id={`continue-${run.job_id}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={3}
                placeholder="Ask a follow-up: why this table, what's proven versus assumed, write the SQL to check…"
                className="field min-h-[72px] w-full resize-y py-2"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted">
                  Starts a conversation of your own, with this answer and what the sweep ran as its context. The
                  sweep's record stays as it is.
                </p>
                <button onClick={() => void send()} disabled={!draft.trim() || sending} className="btn btn-primary ml-auto h-9 px-4">
                  {sending ? "Starting…" : "Continue"}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">This run hasn't finished yet. You can continue it once it has.</p>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * The scheduled ticket sweep's investigations. They run as the service, so they never appear
 * in anyone's history: here a person reads one and continues it in a conversation of their own.
 */
export function SweepsView({
  token,
  focusJobId,
  onOpenConversation,
  onContinue,
}: {
  token: string;
  /** A run to open on arrival (from a conversation's "continued from" link); the page mounts afresh each visit. */
  focusJobId?: string | null;
  onOpenConversation: (jobId: string, conversationId: string) => void;
  onContinue: (run: SweepRun, message: string) => Promise<boolean>;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [verdict, setVerdict] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [runs, setRuns] = useState<SweepRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(focusJobId ?? null);
  // runs per verdict (and "" for all), from the last unfiltered load so the chips stay put while filtering
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(
    (signal: { cancelled: boolean }) =>
      listSweeps(token, { q: debounced, verdict })
        .then((res) => {
          if (signal.cancelled) return;
          setRuns(res.runs);
          setError(null);
          if (!debounced && !verdict) {
            const c: Record<string, number> = { "": res.runs.length };
            for (const r of res.runs) if (r.verdict) c[r.verdict] = (c[r.verdict] ?? 0) + 1;
            setCounts(c);
          }
        })
        .catch((err) => !signal.cancelled && setError(err instanceof Error ? err.message : "Could not load the sweep's runs")),
    [token, debounced, verdict],
  );

  useEffect(() => {
    if (!token.trim()) return;
    const signal = { cancelled: false };
    void load(signal);
    return () => {
      signal.cancelled = true;
    };
  }, [token, load]);

  const shown = runs ? (mineOnly ? runs.filter((r) => r.continuations.length > 0) : runs) : null;
  const groups = shown ? groupByDay(shown) : [];
  const followed = runs?.filter((r) => r.continuations.length > 0).length ?? 0;

  return (
    <Page>
      <PageHeader
        icon="ticket"
        title="Jira sweeps"
        description="Tickets the scheduled sweep investigated on its own. Open one to read the full answer, then continue it with your own follow-up questions."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by ticket or title…"
            aria-label="Search the sweep's runs"
            className="field h-10 pl-9"
          />
        </div>
      </div>

      <div role="group" aria-label="Filter" className="mb-5 flex flex-wrap gap-1.5">
        {(["", ...Object.keys(VERDICT_LABELS)]).map((v) => {
          const active = verdict === v;
          const n = counts ? counts[v] : null;
          if (v !== "" && counts && !n && !active) return null;
          return (
            <button
              key={v || "all"}
              onClick={() => setVerdict(v)}
              aria-pressed={active}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                active ? "border-fg bg-fg text-canvas" : "border-line-strong bg-surface text-muted hover:text-fg"
              }`}
            >
              {v === "" ? "All" : VERDICT_LABELS[v]}
              {n !== null && n !== undefined && <span className={`tabular-nums ${active ? "opacity-70" : "opacity-60"}`}>{n}</span>}
            </button>
          );
        })}
        {followed > 0 && (
          <button
            onClick={() => setMineOnly((v) => !v)}
            aria-pressed={mineOnly}
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
              mineOnly ? "border-fg bg-fg text-canvas" : "border-line-strong bg-surface text-muted hover:text-fg"
            }`}
          >
            <Icon name="reply" className="h-3.5 w-3.5" />
            Followed up
            <span className={`tabular-nums ${mineOnly ? "opacity-70" : "opacity-60"}`}>{followed}</span>
          </button>
        )}
      </div>

      {error && <ErrorBanner>{error}</ErrorBanner>}
      {shown === null && !error && <SkeletonRows rows={4} className="h-[84px]" />}
      {shown !== null && shown.length === 0 && (
        debounced || verdict || mineOnly ? (
          <EmptyState icon="search" title="No runs match">
            Try a different search, or clear the filters.
          </EmptyState>
        ) : (
          <EmptyState icon="ticket" title="The sweep hasn't investigated anything yet">
            When the scheduled ticket sweep picks up a Jira ticket, its investigation appears here.
          </EmptyState>
        )
      )}
      {groups.map((g) => (
        <section key={g.day} className="mb-5">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g.day}</h2>
          <ul className="space-y-2.5">
            {g.runs.map((run) => (
              <SweepCard
                key={run.job_id}
                run={run}
                token={token}
                open={openId === run.job_id}
                onToggle={() => setOpenId((cur) => (cur === run.job_id ? null : run.job_id))}
                onOpenConversation={onOpenConversation}
                onContinue={onContinue}
              />
            ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}
