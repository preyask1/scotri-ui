// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useState } from "react";
import { getAssignedReviews } from "../api/scotriClient";
import type { AssignedReview, ReviewOutcome } from "../api/types";
import { OutcomeBadge } from "./OutcomeBadge";
import { ReviewSection } from "./ReviewSection";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { EmptyState, ErrorBanner, Icon, Page, PageHeader, SkeletonRows } from "./ui";

const VERDICT_LABELS: Record<string, string> = {
  confirmed_bug: "Confirmed bug",
  not_a_bug: "Not a bug",
  inconclusive: "Inconclusive",
  story: "Story",
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function AssignedCard({
  item,
  token,
  onReviewed,
}: {
  item: AssignedReview;
  token: string;
  onReviewed: () => void;
}) {
  const [open, setOpen] = useState(item.review_outcome === "unreviewed");
  return (
    <li className="card card-hover animate-fade-in overflow-hidden">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-3 px-5 py-4 text-left">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{item.title || item.prompt}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {item.verdict && <span className="chip">{VERDICT_LABELS[item.verdict] ?? item.verdict}</span>}
            {item.ticket_key && <span className="font-mono">{item.ticket_key}</span>}
            <span>investigated by {item.owner_display || item.owner}</span>
            <span>· assigned {formatDate(item.assigned_at)} by {item.assigned_by}</span>
          </div>
          {item.note && <div className="mt-1.5 text-xs italic text-muted">“{item.note}”</div>}
        </div>
        <OutcomeBadge outcome={item.review_outcome as ReviewOutcome} />
        <Icon name="chevronDown" className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="animate-fade-in space-y-3 border-t border-line px-5 py-4 text-sm">
          <div className="text-xs text-muted">
            Asked: <span className="text-fg">{item.prompt}</span>
          </div>
          {item.result ? (
            <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-line bg-canvas/60 p-4">
              <div className="reply">
                <ScotriMarkdown>{item.result}</ScotriMarkdown>
              </div>
            </div>
          ) : (
            <p className="text-muted">No answer was stored for this run.</p>
          )}
          <div className="text-[11px] text-muted">
            <ReviewSection
              token={token}
              jobId={item.job_id}
              createdAt={new Date(item.created_at).getTime()}
              engagements={[]}
              onReviewed={onReviewed}
            />
          </div>
        </div>
      )}
    </li>
  );
}

/** Verdicts an admin assigned to this person to check, each with the answer
 * and the review controls. */
export function AssignedView({ token }: { token: string }) {
  const [items, setItems] = useState<AssignedReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    getAssignedReviews(token)
      .then((r) => {
        setItems(r.assigned);
        setError(null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err));
      });
  }, [token]);

  useEffect(load, [load]);

  const waiting = items?.filter((i) => i.review_outcome === "unreviewed").length ?? 0;
  return (
    <Page>
      <PageHeader
        icon="inbox"
        title="Assigned to me"
        description={
          <>
            Verdicts an admin asked you to check. Read the answer, then mark whether it held up.
            {items && items.length > 0 && (
              <span className="ml-1 font-medium text-fg">{waiting === 0 ? "All reviewed." : `${waiting} still to review.`}</span>
            )}
          </>
        }
      />
      {error && <ErrorBanner>{error}</ErrorBanner>}
      {items === null && !error && <SkeletonRows rows={3} className="h-[84px]" />}
      {items && items.length === 0 && (
        <EmptyState icon="inbox" title="You're all caught up">
          Nothing is assigned to you right now. When an admin asks you to check a verdict, it will appear here.
        </EmptyState>
      )}
      <ul className="space-y-3">
        {items?.map((item) => (
          <AssignedCard key={item.job_id} item={item} token={token} onReviewed={load} />
        ))}
      </ul>
    </Page>
  );
}
