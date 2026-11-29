// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import type { FormEvent } from "react";
import { sendFeedback } from "../api/scotriClient";
import type { FeedbackCategory } from "../api/types";
import { BODY_MAX, CATEGORIES, CATEGORY_LABELS, TITLE_MAX } from "../feedback";
import { Modal } from "./SettingsModal";
import { ErrorBanner, Icon } from "./ui";
import { PRODUCT } from "../brand";

export interface FeedbackTarget {
  category: FeedbackCategory;
  /** Set when sent from a finished answer: the run it is about. */
  jobId?: string;
  conversationId?: string;
}

const RATING_WORDS = ["Poor", "Fair", "Good", "Very good", "Excellent"];

/** Five numbered choices as a real radio group: arrow keys move, clicking the chosen one clears it. */
function RatingInput({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div role="radiogroup" aria-label="Rating, optional" className="flex items-center gap-1.5">
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value !== null && n <= value;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} of 5, ${RATING_WORDS[n - 1]}`}
            title={`${n} — ${RATING_WORDS[n - 1]}`}
            tabIndex={value === n || (value === null && n === 1) ? 0 : -1}
            onClick={() => onChange(value === n ? null : n)}
            onKeyDown={(e) => {
              const forward = e.key === "ArrowRight" || e.key === "ArrowUp";
              const back = e.key === "ArrowLeft" || e.key === "ArrowDown";
              if (!forward && !back) return;
              e.preventDefault();
              const next = forward ? Math.min(5, n + 1) : Math.max(1, n - 1);
              onChange(next);
              (e.currentTarget.parentElement?.children[next - 1] as HTMLElement | undefined)?.focus();
            }}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums transition-colors ${
              on ? "border-fg bg-fg text-canvas" : "border-line-strong bg-surface text-muted hover:text-fg"
            }`}
          >
            {n}
          </button>
        );
      })}
      <span className="ml-1 text-xs text-muted" aria-live="polite">
        {value ? RATING_WORDS[value - 1] : "Optional"}
      </span>
    </div>
  );
}

/** The one dialog for sending feedback: from a finished answer (run attached) or from anywhere. */
export function FeedbackDialog({
  token,
  target,
  onClose,
  onOpenFeedback,
  onSent,
}: {
  token: string;
  target: FeedbackTarget;
  onClose: () => void;
  onOpenFeedback: () => void;
  /** Called once it is stored, so an open Feedback page can reload its list. */
  onSent?: () => void;
}) {
  const fromAnswer = Boolean(target.jobId);
  const [category, setCategory] = useState<FeedbackCategory>(target.category);
  const [rating, setRating] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const canSend = title.trim() !== "" && body.trim() !== "" && !sending;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      await sendFeedback(token, {
        category,
        title: title.trim(),
        body: body.trim(),
        ...(rating ? { rating } : {}),
        ...(target.jobId ? { job_id: target.jobId } : {}),
        ...(target.conversationId ? { conversation_id: target.conversationId } : {}),
        page: window.location.pathname,
      });
      setSent(true);
      onSent?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your feedback");
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <Modal title="Feedback" onClose={onClose} wide>
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ok/10 text-ok">
            <Icon name="check" className="h-6 w-6" />
          </span>
          <p role="status" className="font-display text-lg font-semibold">
            Sent. You can follow it under Feedback.
          </p>
          <p className="max-w-sm text-sm text-muted">Thank you. If the team replies, you'll see it there.</p>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn btn-ghost">
            Close
          </button>
          <button
            onClick={() => {
              onClose();
              onOpenFeedback();
            }}
            className="btn btn-primary"
          >
            Open Feedback
            <Icon name="chevronRight" className="h-3.5 w-3.5" />
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={fromAnswer ? "Feedback on this answer" : "Send feedback"} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {fromAnswer && (
          <p className="rounded-lg bg-fg/[0.05] px-3 py-2 text-xs text-muted">
            This answer is attached, so the team can see what you saw.
          </p>
        )}

        <div>
          <label htmlFor="fb-category" className="eyebrow mb-1.5 block">
            What is it about?
          </label>
          <select
            id="fb-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as FeedbackCategory)}
            className="field"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="eyebrow mb-1.5 block">{fromAnswer ? "How good was it?" : `How is ${PRODUCT} working for you?`}</span>
          <RatingInput value={rating} onChange={setRating} />
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor="fb-title" className="eyebrow">
              Title
            </label>
            <span className="text-[11px] tabular-nums text-muted">
              {title.length}/{TITLE_MAX}
            </span>
          </div>
          <input
            id="fb-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={TITLE_MAX}
            placeholder="A short summary"
            autoComplete="off"
            className="field"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between">
            <label htmlFor="fb-body" className="eyebrow">
              Details
            </label>
            <span className="text-[11px] tabular-nums text-muted">
              {body.length}/{BODY_MAX}
            </span>
          </div>
          <textarea
            id="fb-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={BODY_MAX}
            rows={5}
            placeholder={fromAnswer ? "What was right or wrong, and what you expected instead" : "What happened, or what you'd like to see"}
            className="field resize-y"
          />
          <p className="mt-1 text-[11px] text-muted">Please don't paste passwords or other secrets.</p>
        </div>

        {error && <ErrorBanner>{error}</ErrorBanner>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancel
          </button>
          <button type="submit" disabled={!canSend} className="btn btn-primary">
            {sending ? "Sending…" : "Send feedback"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
