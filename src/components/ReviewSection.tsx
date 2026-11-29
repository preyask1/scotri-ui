// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useState } from "react";
import { getReviews, submitReview } from "../api/scotriClient";
import type { HistoryEngagement, ReviewTrailResponse, SubmittableOutcome } from "../api/types";
import { OUTCOME_LABELS, ScotriApiError } from "../api/types";
import { toMillis } from "../history/useServerHistory";
import { useCapabilities } from "../auth/capabilities";
import { OutcomeBadge } from "./OutcomeBadge";

const MAX_REASON = 2000;
const NEEDS_REASON: SubmittableOutcome[] = ["partially_upheld", "overturned"];
const CHOICES: SubmittableOutcome[] = ["upheld", "partially_upheld", "overturned"];
const FORBIDDEN_NOTE = "Only the person who ran this investigation can review it";

// Per job, so revisiting a conversation doesn't refetch. null = nothing to show (not in durable
// history, or not readable by this caller).
const trailCache = new Map<string, ReviewTrailResponse | null>();

const truncate = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

/**
 * The verdict-review control for one succeeded turn. Renders as children of the turn's footer row
 * (a wrapping flex container); the form and trail take a full-width line of their own.
 */
export function ReviewSection({
  token,
  jobId,
  createdAt,
  engagements,
  onReviewed,
}: {
  token: string;
  jobId: string;
  createdAt: number;
  engagements: HistoryEngagement[];
  onReviewed: () => void;
}) {
  const key = jobId; // not the token: a renewed token must not miss, and a bearer token is no map key
  // /v1/history already says whether a finished run reached anything reviewable. When it says no
  // (every plain chat reply), skip the per-turn GET .../review. Trusted only for a run history lists
  // as succeeded: a list fetched while this turn was still running would say "not reviewable" for
  // a run that now is. Jobs missing from the list (older than its page) still fetch.
  const known = engagements.find((e) => e.job_id === jobId);
  const notReviewable = known?.status === "succeeded" && !known.reviewable;
  const [trail, setTrail] = useState<ReviewTrailResponse | null | undefined>(() => trailCache.get(key));
  const [loadError, setLoadError] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [picking, setPicking] = useState<SubmittableOutcome | null>(null);
  const [reason, setReason] = useState("");
  const [supersededBy, setSupersededBy] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showTrail, setShowTrail] = useState(false);
  const caps = useCapabilities();
  // a run opens only for its owner or a history admin; anyone else sees just its id
  const canOpen = (runId: string) => caps.read_any_history || engagements.some((e) => e.job_id === runId);

  useEffect(() => {
    if (notReviewable || !token.trim() || trailCache.has(key)) return;
    let cancelled = false;
    getReviews(token, jobId)
      .then((res) => {
        trailCache.set(key, res);
        if (!cancelled) setTrail(res);
      })
      .catch((err) => {
        if (err instanceof ScotriApiError && (err.status === 404 || err.status === 403)) {
          trailCache.set(key, null);
          if (!cancelled) setTrail(null);
        } else if (!cancelled) {
          setLoadError(true);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, notReviewable]);

  // The user's own engagements started after this one, nearest first.
  const laterJobs = useMemo(() => {
    const since = known ? toMillis(known.created_at) : createdAt;
    return engagements
      .filter((e) => e.job_id !== jobId && toMillis(e.created_at) > since)
      .sort((a, b) => toMillis(a.created_at) - toMillis(b.created_at));
  }, [engagements, jobId, createdAt, known]);

  if (notReviewable) return null;
  if (!trail) {
    return loadError ? <span className="font-sans">Could not load review status</span> : null;
  }
  if (!trail.reviewable) return null;

  const reviews = trail.reviews;
  const latest = reviews[reviews.length - 1];
  const reasonRequired = picking !== null && NEEDS_REASON.includes(picking);

  const close = () => {
    setPicking(null);
    setReason("");
    setSupersededBy("");
    setError(null);
  };

  const submit = async (outcome: SubmittableOutcome) => {
    const trimmed = reason.trim();
    if (NEEDS_REASON.includes(outcome) && !trimmed) {
      setError(`A reason is required to mark a verdict ${OUTCOME_LABELS[outcome].toLowerCase()}.`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { review } = await submitReview(token, jobId, {
        outcome,
        reason: trimmed,
        superseded_by_job_id: NEEDS_REASON.includes(outcome) && supersededBy ? supersededBy : null,
      });
      const next: ReviewTrailResponse = {
        ...trail,
        job_id: jobId,
        current_outcome: review.outcome,
        reviews: [...reviews, review],
      };
      trailCache.set(key, next);
      setTrail(next);
      close();
      onReviewed();
    } catch (err) {
      if (err instanceof ScotriApiError && err.status === 403) {
        close();
        setForbidden(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not save the review");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const choose = (outcome: SubmittableOutcome) => {
    if (submitting) return;
    if (NEEDS_REASON.includes(outcome)) {
      setPicking(outcome);
      setError(null);
    } else {
      close();
      void submit(outcome);
    }
  };

  return (
    <>
      <OutcomeBadge outcome={trail.current_outcome} />
      {reviews.length > 0 && (
        <button
          type="button"
          aria-expanded={showTrail}
          onClick={() => setShowTrail((v) => !v)}
          className="transition-colors hover:text-fg"
        >
          {showTrail ? "Hide review trail" : `Review trail (${reviews.length})`}
        </button>
      )}

      {forbidden ? (
        <span className="font-sans text-warn">{FORBIDDEN_NOTE}</span>
      ) : (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-sans">
          <span>{latest ? "Change the review:" : "Did this verdict hold up?"}</span>
          <span role="group" aria-label="Review outcome" className="inline-flex rounded-lg bg-fg/[0.06] p-0.5">
            {CHOICES.map((outcome) => {
              const active = picking === outcome;
              return (
                <button
                  key={outcome}
                  type="button"
                  disabled={submitting}
                  aria-pressed={active}
                  onClick={() => choose(outcome)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    active ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
                  }`}
                >
                  {OUTCOME_LABELS[outcome]}
                </button>
              );
            })}
          </span>
        </span>
      )}

      {picking && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(picking);
          }}
          className="card animate-pop-in w-full max-w-xl space-y-2 p-4 font-sans text-xs text-fg"
        >
          <label className="block space-y-1">
            <span className="font-medium">
              Why was it {OUTCOME_LABELS[picking].toLowerCase()}?{reasonRequired && " (required)"}
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={MAX_REASON}
              autoFocus
              className="field resize-y"
            />
            <span className="block text-right text-muted">
              {reason.length}/{MAX_REASON}
            </span>
          </label>
          {laterJobs.length > 0 && (
            <label className="block space-y-1">
              <span className="font-medium">Superseded by (optional)</span>
              <select
                value={supersededBy}
                onChange={(e) => setSupersededBy(e.target.value)}
                className="field py-1.5"
              >
                <option value="">None</option>
                {laterJobs.map((e) => (
                  <option key={e.job_id} value={e.job_id}>
                    {truncate(e.prompt, 60)} · {e.job_id.slice(0, 8)} · {e.status}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && (
            <p role="alert" className="text-bad">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              className="btn btn-secondary btn-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn btn-primary btn-sm"
            >
              {submitting ? "Saving…" : `Mark ${OUTCOME_LABELS[picking].toLowerCase()}`}
            </button>
          </div>
        </form>
      )}
      {!picking && error && (
        <p role="alert" className="w-full font-sans text-bad">
          {error}
        </p>
      )}

      {showTrail && reviews.length > 0 && (
        <ol className="w-full max-w-xl space-y-2 font-sans text-xs text-fg">
          {[...reviews].reverse().map((r, i) => (
            <li key={`${r.reviewed_at}-${i}`} className="rounded-lg border border-line p-2">
              <div className="flex flex-wrap items-center gap-2">
                <OutcomeBadge outcome={r.outcome} small />
                <span>{r.reviewer}</span>
                <span className="text-muted">{formatWhen(r.reviewed_at)}</span>
                {i === 0 && <span className="text-muted">· current</span>}
              </div>
              {r.reason && <p className="mt-1 whitespace-pre-wrap break-words">{r.reason}</p>}
              {r.superseded_by_job_id && (
                <p className="mt-1 text-muted">
                  Superseded by{" "}
                  {canOpen(r.superseded_by_job_id) ? (
                    <a
                      href={`/c/${r.superseded_by_job_id}`}
                      className="font-mono underline hover:text-fg"
                    >
                      {r.superseded_by_job_id}
                    </a>
                  ) : (
                    <span className="font-mono">{r.superseded_by_job_id}</span>
                  )}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
