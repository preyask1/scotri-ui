// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useState } from "react";
import { changeFeedback, getFeedback, listFeedback } from "../api/scotriClient";
import type { Feedback, FeedbackCategory, FeedbackEvent, FeedbackList, FeedbackStatus, Me } from "../api/types";
import { ScotriApiError } from "../api/types";
import { useCapabilities } from "../auth/capabilities";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  HANDLER_STATUSES,
  NOTE_MAX,
  RESPONSE_MAX,
  STATUSES,
  STATUS_LABELS,
  formatWhen,
  hasUnseenReply,
  markSeen,
  readSeen,
  statusTone,
} from "../feedback";
import { EmptyState, ErrorBanner, Icon, Page, PageHeader, Segmented, SkeletonRows } from "./ui";

type Scope = "mine" | "all";

function StatusPill({ status }: { status: FeedbackStatus }) {
  const tone = statusTone(status);
  const style =
    tone === "attention"
      ? "bg-warn/15 text-warn"
      : tone === "done"
        ? "bg-ok/10 text-ok"
        : "border border-dashed border-line-strong text-muted";
  return <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{STATUS_LABELS[status]}</span>;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="eyebrow">{label}</div>
      <div className="mt-1.5 font-display text-2xl font-semibold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function Rating({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted" title={`Rated ${value} of 5`}>
      <Icon name="star" className="h-3.5 w-3.5" />
      <span className="tabular-nums">{value}/5</span>
    </span>
  );
}

/** One line of the history, in the sender's words: who moved it where, and what they added. */
function describeEvent(e: FeedbackEvent, me: Me | null): string {
  const who = me && e.by === me.subject ? "You" : e.by_display || e.by || "Someone";
  if (e.from_status === null) return `${who} sent it`;
  const moved = e.from_status !== e.to_status;
  const base = moved
    ? `${who} moved it from ${STATUS_LABELS[e.from_status].toLowerCase()} to ${STATUS_LABELS[e.to_status].toLowerCase()}`
    : `${who} updated it`;
  return e.note ? `${base} · ${e.note}` : base;
}

function History({ events, me }: { events: FeedbackEvent[]; me: Me | null }) {
  if (events.length === 0) return null;
  return (
    <div>
      <div className="eyebrow mb-2">History</div>
      <ol className="space-y-2.5">
        {events.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative pl-5 text-[13px] leading-snug">
            <span aria-hidden className="absolute left-0 top-[7px] h-2 w-2 rounded-full bg-line-strong" />
            {i < events.length - 1 && <span aria-hidden className="absolute bottom-[-10px] left-[3.5px] top-[15px] w-px bg-line" />}
            <div>{describeEvent(e, me)}</div>
            <div className="text-[11px] text-muted">{formatWhen(e.at)}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What a handler can do: change status, reply, assign and leave a note. Every right is enforced by the API. */
function HandlerControls({
  item,
  me,
  token,
  onSaved,
}: {
  item: Feedback;
  me: Me | null;
  token: string;
  onSaved: (item: Feedback) => void;
}) {
  const [status, setStatus] = useState<FeedbackStatus>(item.status);
  const [response, setResponse] = useState(item.response);
  const [assignee, setAssignee] = useState(item.assignee_display || item.assignee);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (item.status === "withdrawn") {
    return <p className="text-sm text-muted">The sender withdrew this, so there is nothing left to change.</p>;
  }

  const assignedTo = item.assignee_display || item.assignee;
  const dirty =
    status !== item.status || response !== item.response || assignee.trim() !== assignedTo || note.trim() !== "";

  const assignToMe = () => me && setAssignee(me.display_name || me.subject);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    const change: Record<string, string> = {};
    if (status !== item.status) change.status = status;
    if (response !== item.response) change.response = response;
    if (assignee.trim() !== assignedTo) {
      const mine = me && assignee.trim() === (me.display_name || me.subject);
      change.assignee = assignee.trim() === "" ? "" : mine ? me.subject : assignee.trim();
      change.assignee_display = assignee.trim();
    }
    if (note.trim()) change.note = note.trim();
    try {
      const updated = await changeFeedback(token, item.feedback_id, change);
      onSaved(updated);
      setNote("");
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  const id = item.feedback_id;
  return (
    <div className="space-y-3 rounded-xl border border-line bg-canvas/60 p-4">
      <div className="eyebrow">Handle this</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`st-${id}`} className="mb-1 block text-xs font-medium">
            Status
          </label>
          <select id={`st-${id}`} value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus)} className="field">
            {HANDLER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`as-${id}`} className="mb-1 block text-xs font-medium">
            Assigned to
          </label>
          <div className="flex gap-2">
            <input
              id={`as-${id}`}
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              placeholder="Nobody yet"
              autoComplete="off"
              className="field min-w-0 flex-1"
            />
            {me && (
              <button type="button" onClick={assignToMe} className="btn btn-secondary shrink-0">
                Assign to me
              </button>
            )}
          </div>
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <label htmlFor={`rp-${id}`} className="text-xs font-medium">
            Reply to the sender <span className="font-normal text-muted">(they will see this)</span>
          </label>
          <span className="text-[11px] tabular-nums text-muted">
            {response.length}/{RESPONSE_MAX}
          </span>
        </div>
        <textarea
          id={`rp-${id}`}
          value={response}
          onChange={(e) => setResponse(e.target.value)}
          maxLength={RESPONSE_MAX}
          rows={3}
          className="field resize-y"
        />
      </div>
      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <label htmlFor={`nt-${id}`} className="text-xs font-medium">
            Internal note <span className="font-normal text-muted">(kept in the history)</span>
          </label>
          <span className="text-[11px] tabular-nums text-muted">
            {note.length}/{NOTE_MAX}
          </span>
        </div>
        <input id={`nt-${id}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} className="field" />
      </div>
      {error && <ErrorBanner>{error}</ErrorBanner>}
      <div className="flex items-center justify-end gap-3">
        {saved && !dirty && (
          <span role="status" className="flex items-center gap-1.5 text-xs text-ok">
            <Icon name="check" className="h-3.5 w-3.5" /> Saved
          </span>
        )}
        <button type="button" onClick={save} disabled={!dirty || saving} className="btn btn-primary">
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

function FeedbackCard({
  item: initial,
  me,
  token,
  seen,
  onOpenConversation,
  onChanged,
}: {
  item: Feedback;
  me: Me | null;
  token: string;
  seen: Record<string, string>;
  onOpenConversation: (id: string) => void;
  onChanged: (item: Feedback) => void;
}) {
  const caps = useCapabilities();
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the card shows the marker until it has been opened (the stored "seen" is read once per page load)
  const [markerCleared, setMarkerCleared] = useState(false);

  // keep in step with the list when it reloads
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    setItem(initial);
  }

  const mine = Boolean(me) && item.subject === me?.subject;
  const unseen = !markerCleared && hasUnseenReply(item, me?.subject, seen);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    // the freshest copy, so a reply that arrived since the list loaded shows; the list's copy stands if it fails
    getFeedback(token, item.feedback_id)
      .then((fresh) => {
        setItem(fresh);
        onChanged(fresh);
        markSeen(fresh);
      })
      .catch(() => {
        markSeen(item);
      });
    markSeen(item);
    setMarkerCleared(true);
  };

  const apply = (updated: Feedback) => {
    setItem(updated);
    onChanged(updated);
    if (updated.subject === me?.subject) markSeen(updated);
  };

  const withdraw = async () => {
    setWithdrawing(true);
    setError(null);
    try {
      apply(await changeFeedback(token, item.feedback_id, { status: "withdrawn" }));
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not withdraw");
    } finally {
      setWithdrawing(false);
    }
  };

  // someone else's run opens only for a history admin; for anyone else it would be a dead link
  const runId = mine || caps.read_any_history ? item.conversation_id || item.job_id : null;
  const panelId = `fb-panel-${item.feedback_id}`;

  return (
    <li className="card card-hover animate-fade-in overflow-hidden">
      <button onClick={toggle} aria-expanded={open} aria-controls={panelId} className="flex w-full items-start gap-3 px-5 py-4 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <span className="font-medium leading-snug">{item.title}</span>
            {unseen && (
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-fg px-2 py-0.5 text-[11px] font-medium text-canvas">
                <span className="h-1.5 w-1.5 rounded-full bg-canvas" aria-hidden /> New reply
              </span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted">
            <span className="chip">{CATEGORY_LABELS[item.category]}</span>
            <span>{formatWhen(item.created_at)}</span>
            {item.rating ? <Rating value={item.rating} /> : null}
            {!mine && <span>· {item.display_name || item.subject}</span>}
            {item.assignee_display || item.assignee ? <span>· assigned to {item.assignee_display || item.assignee}</span> : null}
          </div>
        </div>
        <StatusPill status={item.status} />
        <Icon name="chevronDown" className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div id={panelId} className="animate-fade-in space-y-4 border-t border-line px-5 py-4 text-sm">
          <p className="whitespace-pre-wrap break-words leading-relaxed">{item.body}</p>

          {item.response.trim() !== "" && (
            <div className="rounded-xl border-l-2 border-fg bg-fg/[0.05] px-4 py-3">
              <div className="eyebrow mb-1 flex items-center gap-1.5">
                <Icon name="reply" className="h-3.5 w-3.5" /> Reply from the team
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed">{item.response}</p>
            </div>
          )}

          {runId && (
            <button onClick={() => onOpenConversation(runId)} className="btn btn-secondary btn-sm">
              <Icon name="link" className="h-3.5 w-3.5" />
              Open the conversation
            </button>
          )}

          <History events={item.history} me={me} />

          {caps.feedback_triage && <HandlerControls item={item} me={me} token={token} onSaved={apply} />}

          {mine && item.open && (
            <div>
              {!confirming ? (
                <button onClick={() => setConfirming(true)} className="btn btn-ghost btn-sm">
                  Withdraw
                </button>
              ) : (
                <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-line-strong bg-surface p-3 shadow-card">
                  <span className="text-[13px]">Withdraw this feedback? The team will no longer see it as open.</span>
                  <span className="ml-auto flex gap-2">
                    <button onClick={() => setConfirming(false)} className="btn btn-ghost btn-sm" disabled={withdrawing}>
                      Keep it
                    </button>
                    <button onClick={withdraw} className="btn btn-primary btn-sm" disabled={withdrawing}>
                      {withdrawing ? "Withdrawing…" : "Withdraw"}
                    </button>
                  </span>
                </div>
              )}
            </div>
          )}
          {error && <ErrorBanner>{error}</ErrorBanner>}
        </div>
      )}
    </li>
  );
}

/** Your feedback, and (with the right) everyone's: filter it, read replies, and handle it. */
export function FeedbackView({
  token,
  me,
  onSend,
  onOpenConversation,
  reloadKey,
}: {
  token: string;
  me: Me | null;
  onSend: () => void;
  /** Changes whenever feedback is sent from the dialog, so the list reloads. */
  reloadKey: number;
  onOpenConversation: (id: string) => void;
}) {
  const caps = useCapabilities();
  const [scope, setScope] = useState<Scope>("mine");
  const [status, setStatus] = useState<FeedbackStatus | "">("");
  const [category, setCategory] = useState<FeedbackCategory | "">("");
  const [data, setData] = useState<FeedbackList | null>(null);
  const [error, setError] = useState<string | null>(null);
  // read once per load of the page, so a card keeps its marker until it is opened
  const [seen] = useState(readSeen);

  useEffect(() => {
    let cancelled = false;
    listFeedback(token, { scope, status, category })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ScotriApiError && err.status === 403 && scope === "all") setScope("mine");
        else setError(err instanceof Error ? err.message : "Could not load feedback");
      });
    return () => {
      cancelled = true;
    };
  }, [token, scope, status, category, reloadKey]);

  const replace = useCallback((updated: Feedback) => {
    setData((d) => (d ? { ...d, items: d.items.map((i) => (i.feedback_id === updated.feedback_id ? updated : i)) } : d));
  }, []);

  const summary = data?.summary;
  const filtered = Boolean(status || category);

  return (
    <Page>
      <PageHeader
        icon="feedback"
        title="Feedback"
        description="What you've sent the team, and what they said back. Tell us what's working, what isn't, and what you'd like to see."
        actions={
          <button onClick={onSend} className="btn btn-primary">
            <Icon name="plus" />
            Send feedback
          </button>
        }
      />

      {summary && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Open" value={String(summary.open)} sub={`of ${summary.total} sent`} />
          <Stat label="New" value={String(summary.by_status.new ?? 0)} />
          <Stat label="Resolved" value={String(summary.by_status.resolved ?? 0)} />
          {summary.average_rating !== null && (
            <Stat label="Average rating" value={`${summary.average_rating.toFixed(1)} / 5`} sub={`from ${summary.rated} ${summary.rated === 1 ? "rating" : "ratings"}`} />
          )}
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-2.5">
        {caps.feedback_all && (
          <Segmented
            label="Whose feedback"
            value={scope}
            onChange={setScope}
            options={[
              { value: "mine", label: "Mine" },
              { value: "all", label: "Everyone" },
            ]}
          />
        )}
        <select value={status} onChange={(e) => setStatus(e.target.value as FeedbackStatus | "")} aria-label="Filter by status" className="field h-9 w-auto py-0 pr-8 text-[13px]">
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value as FeedbackCategory | "")} aria-label="Filter by category" className="field h-9 w-auto py-0 pr-8 text-[13px]">
          <option value="">Any category</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        {filtered && (
          <button
            onClick={() => {
              setStatus("");
              setCategory("");
            }}
            className="btn btn-ghost btn-sm"
          >
            Clear filters
          </button>
        )}
      </div>

      {error && <ErrorBanner>{error}</ErrorBanner>}
      {data === null && !error && <SkeletonRows rows={3} className="h-[76px]" />}
      {data && data.items.length === 0 && (
        <EmptyState icon="feedback" title={filtered ? "Nothing matches" : scope === "all" ? "No feedback yet" : "You haven't sent any feedback yet"}>
          {filtered
            ? "Try a different status or category."
            : scope === "all"
              ? "When people send feedback, it will show up here."
              : "Use Send feedback, or the Feedback button under any answer."}
        </EmptyState>
      )}
      {data && data.items.length > 0 && (
        <ul className="space-y-2.5">
          {data.items.map((item) => (
            <FeedbackCard
              key={item.feedback_id}
              item={item}
              me={me}
              token={token}
              seen={seen}
              onOpenConversation={onOpenConversation}
              onChanged={replace}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
