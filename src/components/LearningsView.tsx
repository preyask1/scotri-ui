// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import { holdLearning, listHeldLearnings, listLearnings, releaseLearning } from "../api/scotriClient";
import type { Learning, LearningVerdict } from "../api/types";
import { ScotriApiError } from "../api/types";
import { useCapabilities } from "../auth/capabilities";
import { afterHoldChange, filterLearnings, learningKeys, learningRun, type LearningsViewScope } from "../learnings";
import { OutcomeBadge } from "./OutcomeBadge";
import { EmptyState, ErrorBanner, Icon, Page, PageHeader, Segmented, SkeletonRows } from "./ui";
import { PRODUCT } from "../brand";

const VERDICT_LABELS: Record<LearningVerdict, string> = {
  confirmed_bug: "Confirmed bug",
  not_a_bug: "Not a bug",
  inconclusive: "Inconclusive",
  story: "Story",
  question: "Question",
};
const SEARCH_DEBOUNCE_MS = 300;

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="eyebrow mb-1.5">{title}</div>
      <ul className="list-disc space-y-1 pl-5 marker:text-muted">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

function LearningCard({
  learning,
  showOwner,
  onOpen,
  onSetHeld,
}: {
  learning: Learning;
  showOwner: boolean;
  onOpen?: () => void;
  /** Admins only, and only for a learning that carries its job id: hold it or release it. */
  onSetHeld?: (held: boolean) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const held = learning.held === true;
  return (
    <li className="card card-hover animate-fade-in overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-5 py-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-snug">{learning.title}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="chip">{VERDICT_LABELS[learning.verdict] ?? learning.verdict}</span>
            {held && (
              <span className="chip" title={`Kept out of the team list and out of what ${PRODUCT} recalls. Only its owner and admins see it.`}>
                Held
              </span>
            )}
            {learning.ticket_key && <span className="font-mono">{learning.ticket_key}</span>}
            <span>{formatDate(learning.created_at)}</span>
            {showOwner && <span>· {learning.investigated_by}</span>}
          </div>
        </div>
        <OutcomeBadge outcome={learning.review_outcome} />
        <Icon name="chevronDown" className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="animate-fade-in space-y-4 border-t border-line px-5 py-4 text-sm leading-relaxed">
          {learning.symptom && (
            <div>
              <div className="eyebrow mb-1">Symptom</div>
              <p>{learning.symptom}</p>
            </div>
          )}
          {learning.root_cause && (
            <div>
              <div className="eyebrow mb-1">
                Root cause{learning.root_cause_category ? ` · ${learning.root_cause_category}` : ""}
              </div>
              <p>
                {learning.root_cause}
                {learning.confidence && <span className="text-muted"> · {learning.confidence} confidence</span>}
              </p>
            </div>
          )}
          <List title="Takeaways" items={learning.takeaways} />
          <List title="Checked" items={learning.checked} />
          {learning.entities.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {learning.entities.map((e) => (
                <span key={e} className="rounded-md border border-line bg-fg/[0.04] px-1.5 py-0.5 font-mono text-xs">
                  {e}
                </span>
              ))}
            </div>
          )}
          {(onOpen || onSetHeld) && (
            <div className="flex flex-wrap items-center gap-2">
              {onOpen && (
                <button onClick={onOpen} className="btn btn-secondary btn-sm">
                  Open the investigation
                  <Icon name="chevronRight" className="h-3.5 w-3.5" />
                </button>
              )}
              {onSetHeld && (
                <button
                  onClick={() => {
                    setBusy(true);
                    void onSetHeld(!held).finally(() => setBusy(false));
                  }}
                  disabled={busy}
                  title={
                    held
                      ? `Put it back in the team list and in what ${PRODUCT} recalls`
                      : `Take it out of the team list and out of what ${PRODUCT} recalls. Nothing is deleted.`
                  }
                  className="btn btn-secondary btn-sm"
                >
                  {held ? "Release" : "Hold"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Browse stored learnings. "Mine" lists your own runs' learnings; "Team"
 * lists everyone's and only appears when the server allows it (a LEARNINGS_READER_ROLES role).
 * Hiding the tab is only UX: the server refuses scope=team itself.
 *
 * A held learning is out of the team list and out of recall; its owner still
 * sees it under "Mine", marked Held. Admins also get a "Held" list of everyone's, and Hold / Release
 * on any learning that carries its job id. The server checks the admin role on each of those routes.
 */
export function LearningsView({
  token,
  onOpenJob,
}: {
  token: string;
  onOpenJob: (jobId: string) => void;
}) {
  const isAdmin = useCapabilities().admin;
  const [scope, setScope] = useState<LearningsViewScope>("mine");
  const [canSeeTeam, setCanSeeTeam] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [verdict, setVerdict] = useState<LearningVerdict | "">("");
  const [items, setItems] = useState<Learning[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // counts per verdict, taken from the last unfiltered load so the chips stay stable while filtering
  const [counts, setCounts] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  // One cheap probe decides whether to offer the Team tab.
  useEffect(() => {
    if (!token.trim()) return;
    let cancelled = false;
    listLearnings(token, { scope: "team", limit: 1 })
      .then(() => !cancelled && setCanSeeTeam(true))
      .catch(() => !cancelled && setCanSeeTeam(false));
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token.trim()) return;
    let cancelled = false;
    // the Held list has no server-side search: it comes whole and is filtered here
    const load =
      scope === "held"
        ? listHeldLearnings(token, 200).then((res) => ({ learnings: filterLearnings(res.learnings, debounced, verdict) }))
        : listLearnings(token, { scope, q: debounced, verdict, limit: 100 });
    load
      .then((res) => {
        if (cancelled) return;
        setItems(res.learnings);
        setError(null);
        if (!verdict && !debounced) {
          const c: Record<string, number> = {};
          for (const l of res.learnings) c[l.verdict] = (c[l.verdict] ?? 0) + 1;
          setCounts(c);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ScotriApiError && err.status === 403) {
          setScope("mine");
          setCanSeeTeam(false);
        } else setError(err instanceof Error ? err.message : "Could not load learnings");
      });
    return () => {
      cancelled = true;
    };
  }, [token, scope, debounced, verdict]);

  const keys = items ? learningKeys(items) : [];

  const setHeld = async (jobId: string, held: boolean) => {
    try {
      await (held ? holdLearning(token, jobId) : releaseLearning(token, jobId));
      setItems((cur) => (cur ? afterHoldChange(cur, scope, jobId, held) : cur));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : held ? "Could not hold the learning" : "Could not release the learning");
    }
  };

  return (
    <Page>
      <PageHeader
        icon="book"
        title="Learnings"
        description="What past investigations found: the symptom, what was checked, the root cause and what to check first next time. Never query results."
      />

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        {(canSeeTeam || isAdmin) && (
          <Segmented<LearningsViewScope>
            label="Scope"
            value={scope}
            onChange={setScope}
            options={[
              { value: "mine", label: "Mine" },
              ...(canSeeTeam ? [{ value: "team" as const, label: "Team" }] : []),
              ...(isAdmin ? [{ value: "held" as const, label: "Held" }] : []),
            ]}
          />
        )}
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symptoms, tables, reports…"
            aria-label="Search learnings"
            className="field h-10 pl-9"
          />
        </div>
      </div>

      <div role="group" aria-label="Filter by verdict" className="mb-5 flex flex-wrap gap-1.5">
        {(["", ...Object.keys(VERDICT_LABELS)] as (LearningVerdict | "")[]).map((v) => {
          const active = verdict === v;
          const n = v === "" ? (counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null) : counts?.[v];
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
      </div>

      {error && <ErrorBanner>{error}</ErrorBanner>}
      {items === null && !error && <SkeletonRows rows={4} />}
      {items !== null && items.length === 0 && (
        debounced || verdict ? (
          <EmptyState icon="search" title="No learnings match">
            Try a different search, or clear the verdict filter.
          </EmptyState>
        ) : (
          <EmptyState icon="book" title="Nothing here yet">
            {scope === "mine"
              ? "A learning is recorded when one of your investigations finishes with a verdict."
              : scope === "held"
                ? `No learning is held. Hold one from the Team or Mine list to take it out of what ${PRODUCT} recalls.`
                : "No learnings have been recorded yet."}
          </EmptyState>
        )
      )}
      {items !== null && items.length > 0 && (
        <>
          <p className="mb-2.5 text-xs text-muted">
            {items.length} {items.length === 1 ? "learning" : "learnings"}
          </p>
          <ul className="space-y-2.5">
            {items.map((l, i) => {
              const run = learningRun(l);
              return (
                <LearningCard
                  key={keys[i]}
                  learning={l}
                  showOwner={scope !== "mine"}
                  onOpen={run ? () => onOpenJob(run) : undefined}
                  onSetHeld={isAdmin && run ? (held) => setHeld(run, held) : undefined}
                />
              );
            })}
          </ul>
        </>
      )}
    </Page>
  );
}
