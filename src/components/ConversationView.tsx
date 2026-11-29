// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { richFromNode } from "../clipboard";
import type { ReactNode } from "react";
import type { Conversation, Turn } from "../history/useHistoryStore";
import { useTurnFiles } from "../history/useTurnFiles";
import { branchPath, newestUnder } from "../history/branches";
import type { EngagementKind, HistoryEngagement } from "../api/types";
import { APPROVAL_LABEL, conversationTickets, isApprovalRefusal, proposalToApprove } from "../jiraApproval";
import type { JiraProposal } from "../jiraApproval";
import { CopyButton } from "./CopyButton";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { CompareVersions } from "./CompareVersions";
import { useStableCallback } from "../useStableCallback";
import { QuestionsContext, extractQuestions, formatAnswers, isAnswered, type Answer } from "./questions";
import { ReviewSection } from "./ReviewSection";
import { useCapabilities } from "../auth/capabilities";
import { ChecksStrip } from "./ChecksStrip";
import { ContextMeter, FreshSessionHint } from "./ContextMeter";
import { BrandMark } from "./BrandMark";
import { ScotriMark } from "./ScotriMark";
import { useLiveRun } from "../history/liveRuns";
import { StreamingMarkdown } from "./StreamingMarkdown";
import { EFFORT_LABEL, isHighEffort } from "../effort";
import { PlanChecklist } from "./PlanChecklist";
import { SubagentActivityList, TurnUsagePill } from "./SubagentBadge";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { Icon } from "./ui";
import type { IconName } from "./ui";
import { isBackgroundClick } from "./backgroundPrefs";
import { TemplatesContext } from "../templatesStore";
import { previousMessageOffset } from "../scrollTargets";
import { useDetails, type DetailsTab } from "../detailsPanel";
import { PRODUCT } from "../brand";

/** Cancelled before it ever ran: refused while busy, timed out or removed while waiting. */
const nothingRan = (turn: Turn) =>
  turn.cancelReason === "busy" || turn.cancelReason === "queue_timeout" || turn.cancelReason === "admin";

/** What a screen reader hears when a turn it saw running ends. */
function endedAnnouncement(status: Turn["status"]): string {
  if (status === "succeeded") return `${PRODUCT}'s answer is ready.`;
  if (status === "incomplete") return `${PRODUCT} stopped before finishing. Partial answer shown.`;
  if (status === "cancelled") return "Stopped.";
  return `${PRODUCT} couldn't finish that.`;
}

/** Why a cancelled turn was cancelled, in words. The server's own wording is used for "busy". */
function cancelledText(turn: Turn): string {
  switch (turn.cancelReason) {
    case "busy":
      return turn.error ?? `${PRODUCT} was busy, so this wasn't started. Send it again in a few minutes.`;
    case "queue_timeout":
      return `Cancelled: ${PRODUCT} stayed busy and this waited too long for a free slot. Nothing ran — send it again.`;
    case "admin":
      return "Removed from the queue by an admin before it started. Nothing ran — send it again.";
    default:
      return "Stopped by you.";
  }
}

function StatusBadge({ status, label }: { status: "succeeded" | "failed" | "cancelled" | "incomplete"; label?: string }) {
  const styles = {
    succeeded: "bg-ok/10 text-ok",
    failed: "bg-bad/10 text-bad",
    cancelled: "bg-fg/[0.07] text-muted",
    incomplete: "bg-warn/15 text-warn",
  } as const;
  const labels = { succeeded: "Done", failed: "Failed", cancelled: "Stopped", incomplete: "Partial" } as const;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>
      {label ?? labels[status]}
    </span>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  );
}

function Avatar() {
  return (
    <span className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-fg shadow-card sm:flex">
      <BrandMark size={18} />
    </span>
  );
}

const toolButton =
  "inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 pointer-coarse:py-2.5 transition-colors hover:bg-fg/[0.07] hover:text-fg";

function TurnBody({
  turn,
  onRetry,
  onRegenerate,
  onCompare,
  onEdit,
  onStop,
  token,
  engagements,
  onReviewed,
  onAnswer,
  onFeedback,
  versions,
  onApprove,
  onAllowStanding,
  onAskForDrafts,
  onEnded,
  isLatest,
  proposal = null,
  knownTickets = [],
}: {
  /** The Jira write this answer proposes (tickets and draft bodies); set with `onApprove`. */
  proposal?: JiraProposal | null;
  /** The ticket keys the conversation referenced before this answer: a refusal counts only for Jira. */
  knownTickets?: readonly string[];
  /** This is the conversation's latest turn: where the next message would continue from. */
  isLatest?: boolean;
  /** Reports the announcement for a turn that was seen running here and has now ended. */
  onEnded?: (message: string) => void;
  token: string;
  engagements: HistoryEngagement[];
  onReviewed: () => void;
  turn: Turn;
  /** Opens the feedback dialog for this finished answer. */
  onFeedback?: () => void;
  /** Set when this message has several versions (edits, retries): which one is shown, and how to switch. */
  versions?: { index: number; count: number; onChange: (index: number) => void };
  /** Resolves once the retry has been sent (or refused): the button stays disabled until then. */
  onRetry?: () => Promise<unknown>;
  /** Answers this finished message again, as a new version of it; the answer it has stays as a branch. */
  onRegenerate?: () => Promise<unknown>;
  /** Opens the side-by-side comparison of this message's versions. */
  onCompare?: () => void;
  /** `keepApproval`: "Keep the Jira approval" is ticked (only offered on a message sent with one). */
  onEdit?: (kind: Turn["kind"], input: string, attachments?: Turn["attachments"], keepApproval?: boolean) => void;
  onStop: () => Promise<void>;
  /** Set only on the latest reply: sends the answers to its questions as the next chat message. */
  onAnswer?: (message: string) => Promise<boolean>;
  /** Set only on the latest reply that proposes a Jira write (jiraProposal): approves those drafts for the next turn. */
  onApprove?: () => Promise<boolean>;
  /** Set only on the latest reply: offers the composer's "let Scotri post" toggle (it still confirms). */
  onAllowStanding?: () => void;
  /** Set only on the latest reply: asks Scotri to show its draft again so it can be approved. */
  onAskForDrafts?: () => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const questions = useMemo(
    () => (turn.status === "succeeded" ? extractQuestions(turn.result) : []),
    [turn.status, turn.result],
  );
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [sendingAnswers, setSendingAnswers] = useState(false);
  // Only a completed chat reply can be continued (history/branches.ts, followUpPoint); a ticket engagement's
  // questions are shown read-only and answered by typing in the composer.
  const answerable = Boolean(onAnswer) && turn.kind === "chat" && questions.length > 0 && !sendingAnswers;
  const questionsContext = useMemo(
    () => ({
      answerable,
      answers,
      setAnswer: (question: string, answer: Answer) => setAnswers((prev) => ({ ...prev, [question]: answer })),
    }),
    [answerable, answers],
  );
  const allAnswered = questions.length > 0 && questions.every((q) => isAnswered(answers[q.question]));
  const sendAnswers = async () => {
    if (!onAnswer || !allAnswered) return;
    setSendingAnswers(true);
    const sent = await onAnswer(formatAnswers(questions, answers));
    if (!sent) setSendingAnswers(false);
  };
  const details = useDetails();
  // this turn is the one the Details panel shows (it follows the latest turn until another is picked)
  const inPanel = Boolean(details?.open) && (details?.jobId === turn.jobId || (details?.jobId === null && Boolean(isLatest)));
  const panelShows = (tab: DetailsTab) => inPanel && details?.tab === tab;
  // One retry at a time: a double click would otherwise start two (billed) jobs. The ref blocks a second
  // click before the re-render that disables the button.
  const [retrying, setRetrying] = useState(false);
  const retryingRef = useRef(false);
  const sendAgain = async (send: (() => Promise<unknown>) | undefined) => {
    if (!send || retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    try {
      await send();
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
  };
  const retry = () => sendAgain(onRetry);
  const regenerate = () => sendAgain(onRegenerate);
  const replyRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  const caps = useCapabilities();
  const files = useTurnFiles(token, turn.jobId, turn.status);
  const [draft, setDraft] = useState(turn.input);
  // an edit of an approved message keeps the approval unless unticked (it approves the parent's drafts)
  const [keepApproval, setKeepApproval] = useState(true);
  const [approving, setApproving] = useState(false);
  const approve = async () => {
    if (!onApprove) return;
    setApproving(true);
    const sent = await onApprove();
    if (!sent) setApproving(false);
  };
  const refused = turn.status === "succeeded" && Boolean(onAllowStanding) && isApprovalRefusal(turn.result, knownTickets);
  const showsDrafts = turn.status === "succeeded" && proposal !== null;
  const draftWord = proposal && proposal.drafts.length > 1 ? `${proposal.drafts.length} drafts` : "draft";
  const canEdit = Boolean(onEdit) && turn.status !== "queued" && turn.status !== "running";
  const templates = useContext(TemplatesContext);

  const cancelEdit = () => {
    setDraft(turn.input);
    setKeepApproval(true);
    setEditing(false);
  };

  const saveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onEdit?.(turn.kind, trimmed, turn.attachments, keepApproval);
    setEditing(false);
  };

  const live = turn.status === "queued" || turn.status === "running";
  const run = useLiveRun(turn.jobId);
  const streaming = live && run.text.length > 0;
  // the stream's list while it runs; once a poll took over (or the run ended) the one kept on the turn
  const plan = run.plan.length ? run.plan : (turn.plan ?? []);

  // Screen readers hear once that the answer is done, not every streamed chunk. Only a turn
  // seen running here is announced, so opening an old conversation reads nothing out. The one status
  // region lives in ConversationView; a turn only reports to it.
  const wasLive = useRef(live);
  useEffect(() => {
    if (wasLive.current && !live) onEnded?.(endedAnnouncement(turn.status));
    wasLive.current = live;
  }, [live, turn.status, onEnded]);

  return (
    <div className="group/turn animate-fade-in space-y-4">
      <div className="flex flex-col items-end gap-1">
        {editing ? (
          <div className="w-full max-w-[85%] space-y-2 sm:max-w-[75%]">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // not while an input method (IME) is still composing: that Enter picks the characters
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  saveEdit();
                } else if (e.key === "Escape") {
                  cancelEdit();
                }
              }}
              rows={3}
              autoFocus
              aria-label="Edit your message"
              className="field resize-none rounded-2xl px-4 py-2.5"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {turn.jiraApproval && (
                <label className="me-auto inline-flex items-center gap-1.5 text-xs text-muted">
                  <input type="checkbox" checked={keepApproval} onChange={(e) => setKeepApproval(e.target.checked)} />
                  Keep the Jira approval ({APPROVAL_LABEL[turn.jiraApproval].toLowerCase()})
                </label>
              )}
              <button type="button" onClick={cancelEdit} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button type="button" onClick={saveEdit} disabled={draft.trim().length === 0} className="btn btn-primary btn-sm">
                Save &amp; resend
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              data-rich-copy
              data-export="you"
              className="min-w-0 max-w-[85%] break-words rounded-2xl rounded-br-md bg-fg px-4 py-2.5 text-canvas shadow-lift sm:max-w-[75%]"
            >
              {turn.kind === "engagement" ? (
                <span className="text-[15px] leading-relaxed">Ticket: {turn.input}</span>
              ) : (
                <div className="reply on-ink user-md" ref={userRef}>
                  <ScotriMarkdown>{turn.input}</ScotriMarkdown>
                </div>
              )}
            </div>
            {turn.attachments && turn.attachments.length > 0 && (
              <ul className="flex max-w-[85%] flex-wrap justify-end gap-1.5 sm:max-w-[75%]" aria-label="Attached files">
                {turn.attachments.map((a) => (
                  <li
                    key={a.uploadId}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-1 font-mono text-[11px] text-muted"
                  >
                    <Icon name="file" className="h-3 w-3" />
                    {a.filename}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-1 pr-1 text-[11px] text-muted">
            {turn.jiraApproval && (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-line bg-fg/[0.04] px-1.5 py-0.5 font-medium"
                title={
                  turn.jiraApproval === "drafts"
                    ? `Sent with your approval: ${PRODUCT} could post exactly the drafts the answer before it showed`
                    : `Sent with your permission for ${PRODUCT} to post to Jira on this message`
                }
              >
                <Icon name="check" className="h-3 w-3" />
                {APPROVAL_LABEL[turn.jiraApproval]}
              </span>
            )}
            {versions && versions.count > 1 && (
              <span role="group" aria-label="Versions of this message" className="inline-flex items-center gap-0.5 tabular-nums">
                <button
                  type="button"
                  aria-label="Previous version"
                  disabled={versions.index === 0}
                  onClick={() => versions.onChange(versions.index - 1)}
                  className="rounded px-1.5 py-0.5 hover:bg-fg/[0.07] hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  ‹
                </button>
                <span aria-live="polite">
                  {versions.index + 1} / {versions.count}
                </span>
                <button
                  type="button"
                  aria-label="Next version"
                  disabled={versions.index === versions.count - 1}
                  onClick={() => versions.onChange(versions.index + 1)}
                  className="rounded px-1.5 py-0.5 hover:bg-fg/[0.07] hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  ›
                </button>
                {onCompare && (
                  <button type="button" onClick={onCompare} className={toolButton}>
                    <Icon name="columns" className="h-3.5 w-3.5" />
                    Compare
                  </button>
                )}
              </span>
            )}
            <div className="flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/turn:opacity-100 max-sm:opacity-100">
              <CopyButton
                text={turn.input}
                label="Copy"
                getRich={turn.kind === "chat" ? () => (userRef.current ? richFromNode(userRef.current) : { html: "", text: turn.input }) : undefined}
              />
              {canEdit && (
                <button type="button" onClick={() => setEditing(true)} className={toolButton}>
                  <Icon name="edit" className="h-3.5 w-3.5" />
                  Edit
                </button>
              )}
              {templates && turn.kind === "chat" && (
                <button type="button" onClick={() => templates.requestSave(turn.input)} className={toolButton}>
                  <Icon name="star" className="h-3.5 w-3.5" />
                  Save as template
                </button>
              )}
            </div>
            </div>
          </>
        )}
      </div>

      {turn.collisionNotice && <Notice>{turn.collisionNotice}</Notice>}
      {turn.contextNotice && <Notice>{turn.contextNotice}</Notice>}

      {/* the plan sits above the reply, so the answer reads last; steps, files and context are in the Details panel */}
      {!live && plan.length > 0 && (
        <div className="sm:pl-11">
          <PlanChecklist steps={plan} live={false} />
        </div>
      )}

      <div className="flex items-start gap-3">
        <Avatar />
        <div
          className="min-w-0 max-w-full flex-1 rounded-2xl border border-line bg-surface/85 px-4 py-3.5 text-sm shadow-card backdrop-blur-sm sm:rounded-tl-md sm:px-5"
          aria-busy={live}
        >
          {streaming ? (
            <div>
              <PlanChecklist steps={plan} className="mb-3" />
              <SubagentActivityList subagents={run.subagents} live className="mb-3" />
              {/* a preview of the answer as it is written; the finished answer replaces it */}
              <div className="reply">
                <StreamingMarkdown>{run.text}</StreamingMarkdown>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-2.5 text-xs text-muted">
                <span aria-live="polite" className={run.verifying ? "flex items-center gap-1.5" : undefined}>
                  {run.reconnecting ? "Reconnecting…" : run.verifying ? (
                    <>
                      <ScotriMark size={14} state="aperture" />
                      Getting a second opinion on the verdict…
                    </>
                  ) : "Writing…"}
                </span>
                <button type="button" onClick={() => void onStop()} className="btn btn-secondary btn-sm shrink-0">
                  Stop
                </button>
              </div>
            </div>
          ) : live ? (
            <ThinkingIndicator
              step={run.step}
              plan={plan}
              subagents={run.subagents}
              revising={run.revising}
              rebuttal={run.rebuttal}
              verifying={run.verifying}
              reconnecting={run.reconnecting}
              startedAt={turn.createdAt}
              queued={turn.status === "queued"}
              queue={turn.queue}
              progress={turn.progress}
              progressReceivedAt={turn.progressReceivedAt}
              activityAt={turn.activityAt}
              onStop={onStop}
            />
          ) : turn.status === "failed" || turn.status === "cancelled" ? (
            <>
              <div className="mb-2">
                <StatusBadge
                  status={turn.status}
                  label={turn.status === "cancelled" && nothingRan(turn) ? "Not started" : undefined}
                />
              </div>
              {turn.status === "cancelled" ? (
                <p className="text-muted">{cancelledText(turn)}</p>
              ) : (
                <p className="text-bad">{turn.error ?? "The engagement failed with no further detail."}</p>
              )}
              {onRetry && (
                <button type="button" onClick={retry} disabled={retrying} className="btn btn-secondary btn-sm mt-3">
                  <Icon name="retry" className="h-3.5 w-3.5" />
                  {retrying ? "Sending…" : turn.status === "cancelled" && nothingRan(turn) ? "Send again" : "Retry"}
                </button>
              )}
            </>
          ) : turn.status === "incomplete" ? (
            <>
              <div className="mb-2 flex items-center gap-2">
                <StatusBadge status="incomplete" />
                <span className="text-xs text-warn">Stopped before finishing — partial output</span>
              </div>
              {/* the server's reason (a time or turn limit), when it gave one */}
              {turn.error && <p className="mb-2 text-sm text-warn">{turn.error}</p>}
              {turn.result ? (
                <div className="reply opacity-80">
                  <ScotriMarkdown>{turn.result}</ScotriMarkdown>
                </div>
              ) : (
                <p className="text-muted">No partial output was produced.</p>
              )}
              {onRetry && (
                <button type="button" onClick={retry} disabled={retrying} className="btn btn-secondary btn-sm mt-3">
                  <Icon name="retry" className="h-3.5 w-3.5" />
                  {retrying ? "Sending…" : "Retry"}
                </button>
              )}
            </>
          ) : (
            <QuestionsContext.Provider value={questionsContext}>
              <div className="reply" ref={replyRef} data-rich-copy data-export="scotri">
                <ScotriMarkdown>{turn.result ?? "_No result returned._"}</ScotriMarkdown>
              </div>
              <ChecksStrip checks={turn.checks} business={caps.business_profile} result={turn.result} />
              {!caps.business_profile && <SubagentActivityList subagents={turn.subagents} className="mt-3" />}
              {onApprove && proposal && !caps.business_profile && (
                <div
                  className={`mt-4 flex flex-wrap items-center justify-end gap-3 border-t pt-3 text-xs ${
                    refused ? "border-warn/30" : "border-line"
                  }`}
                >
                  <span className={`me-auto ${refused ? "font-medium text-warn" : "text-muted"}`}>
                    {refused
                      ? `${PRODUCT} didn't post to ${proposal.tickets.join(", ")}: it needs your approval. Check the ${draftWord} above, then approve.`
                      : `Jira ${draftWord} for ${proposal.tickets.join(", ")}: nothing is posted until you approve.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => void approve()}
                    disabled={approving}
                    className="btn btn-primary btn-sm"
                    title={`Lets the next turn post exactly the ${draftWord} in the text block${proposal.drafts.length > 1 ? "s" : ""} above to ${proposal.tickets.join(", ")}, unchanged`}
                  >
                    <Icon name="check" className="h-3.5 w-3.5" />
                    {approving ? "Sending…" : "Approve and post"}
                  </button>
                </div>
              )}
              {refused && !showsDrafts && (
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-warn/30 pt-3 text-xs">
                  <span className="me-auto font-medium text-warn">
                    {PRODUCT} didn't post to Jira: it needs your approval, and this answer shows no draft to approve.
                  </span>
                  {onAskForDrafts && (
                    <button type="button" onClick={() => void onAskForDrafts()} className="btn btn-secondary btn-sm">
                      Show the draft again
                    </button>
                  )}
                  <button type="button" onClick={onAllowStanding} className="btn btn-secondary btn-sm">
                    Let {PRODUCT} post on my next message
                  </button>
                </div>
              )}
              {answerable && (
                <div className="mt-4 flex items-center justify-end gap-3 border-t border-line pt-3 text-xs">
                  {!allAnswered && (
                    <span className="text-muted">
                      {questions.length > 1 ? "Answer each question to send." : "Pick an answer to send."}
                    </span>
                  )}
                  <button type="button" onClick={sendAnswers} disabled={!allAnswered} className="btn btn-primary btn-sm">
                    {questions.length > 1 ? "Send answers" : "Send answer"}
                  </button>
                </div>
              )}
            </QuestionsContext.Provider>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px] text-muted sm:pl-11">
        {isHighEffort(turn.effort) && (
          <span
            className="rounded-md border border-line bg-fg/[0.04] px-1.5 py-0.5 font-medium"
            title={`Ran at ${EFFORT_LABEL[turn.effort]} effort: slower and costlier, mostly hidden reasoning`}
          >
            {EFFORT_LABEL[turn.effort]} effort
          </span>
        )}
        {turn.result && (
          <CopyButton
            text={turn.result}
            label="Copy reply"
            getRich={() => (replyRef.current ? richFromNode(replyRef.current) : { html: "", text: turn.result ?? "" })}
          />
        )}
        {details && turn.kind === "chat" && caps.steps && (
          <button
            type="button"
            aria-pressed={panelShows("steps")}
            onClick={() => (panelShows("steps") ? details.close() : details.show(turn.jobId, "steps"))}
            title={`Show how ${PRODUCT} got here, in the Details panel`}
            className={`${toolButton} ${panelShows("steps") ? "bg-fg/[0.08] text-fg" : ""}`}
          >
            <Icon name="steps" className="h-3.5 w-3.5" />
            Steps
          </button>
        )}
        {details && files.length > 0 && (
          <button
            type="button"
            aria-pressed={panelShows("files")}
            onClick={() => (panelShows("files") ? details.close() : details.show(turn.jobId, "files"))}
            title="Show this turn's files, in the Details panel"
            className={`${toolButton} ${panelShows("files") ? "bg-fg/[0.08] text-fg" : ""}`}
          >
            <Icon name="file" className="h-3.5 w-3.5" />
            Files ({files.length})
          </button>
        )}
        {onRegenerate && turn.status === "succeeded" && (
          <button type="button" onClick={regenerate} disabled={retrying} className={toolButton}>
            <Icon name="retry" className="h-3.5 w-3.5" />
            {retrying ? "Sending…" : "Regenerate"}
          </button>
        )}
        {turn.status === "succeeded" && caps.feedback && onFeedback && (
          <button type="button" onClick={onFeedback} className={toolButton}>
            <Icon name="feedback" className="h-3.5 w-3.5" />
            Feedback
          </button>
        )}
        <CopyButton text={turn.jobId} label={`job ${turn.jobId.slice(0, 8)}`} className="font-mono" />
        <ContextMeter
          context={turn.context}
          subagents={live ? run.subagents : turn.subagents}
          usage={turn.usage}
          onOpen={details ? () => details.show(turn.jobId, "context") : undefined}
        />
        <TurnUsagePill usage={turn.usage} />
        {turn.status === "succeeded" && caps.review && (
          <ReviewSection
            token={token}
            jobId={turn.jobId}
            createdAt={turn.createdAt}
            engagements={engagements}
            onReviewed={onReviewed}
          />
        )}
      </div>
      {isLatest && !live && turn.kind === "chat" && (
        <div className="flex sm:pl-11">
          <FreshSessionHint context={turn.context} />
        </div>
      )}
    </div>
  );
}

const STARTERS: { icon: IconName; title: string; description: string; kind: EngagementKind; text: string }[] = [
  {
    icon: "ticket",
    title: "Investigate a Jira ticket",
    // a getter: the name is read when the card renders, after /config.json has set it
    get description() {
      return `Hand ${PRODUCT} a ticket key and get a verdict with evidence.`;
    },
    kind: "chat",
    text: "PROJ-",
  },
  {
    icon: "alert",
    title: "Find why a pipeline is failing",
    description: "Trace a failed run back to its root cause.",
    kind: "chat",
    text: "A pipeline run is failing. Help me find the root cause. Pipeline name and error: ",
  },
  {
    icon: "steps",
    title: "Trace a table's lineage",
    description: "See what feeds a table and what depends on it.",
    kind: "chat",
    text: "Trace the upstream lineage of the table ",
  },
  {
    icon: "book",
    title: "Pressure-test a requirement",
    description: "Surface gaps and ambiguities before work starts.",
    kind: "chat",
    text: "Review this requirement for gaps, ambiguities and missing edge cases:\n\n",
  },
];

/** For a business user: questions their runs can answer (KPIs, reports, trends in
 * aggregate), worded so the server's input gate lets them through. */
const BUSINESS_STARTERS: typeof STARTERS = [
  {
    icon: "book",
    title: "Explain a KPI",
    description: "What a measure means and how it is worked out.",
    kind: "chat",
    text: "What does the KPI  mean, and how is it worked out?",
  },
  {
    icon: "alert",
    title: "Check a dashboard number",
    description: "Find out why a figure looks different from what you expect.",
    kind: "chat",
    text: "A number on a dashboard looks wrong. Dashboard, page and figure: ",
  },
  {
    icon: "chart",
    title: "See a trend",
    description: "How a measure moved over time, by region or store.",
    kind: "chat",
    text: "How did  trend by region over the last quarter?",
  },
  {
    icon: "search",
    title: "Find the right report",
    description: "Which dashboard and page shows the figure you need.",
    kind: "chat",
    text: "Which report shows ",
  },
];

function EmptyConversation({
  healthy,
  onPickStarter,
  onBackgroundClick,
  backgroundHint,
}: {
  healthy?: boolean | null;
  onPickStarter: (text: string, kind: EngagementKind) => void;
  onBackgroundClick?: (at: { x: number; y: number }) => void;
  backgroundHint?: boolean;
}) {
  const business = useCapabilities().business_profile;
  const starters = business ? BUSINESS_STARTERS : STARTERS;
  // The animated backdrop (AmbientBackground, behind this) shows through; a click on blank canvas shifts its palette.
  return (
    <div
      className="relative flex-1 overflow-y-auto px-4 py-8"
      onClick={(e) => {
        if (onBackgroundClick && isBackgroundClick(e.target)) onBackgroundClick({ x: e.clientX, y: e.clientY });
      }}
    >
      <div className="mx-auto flex min-h-full max-w-3xl flex-col items-center justify-center gap-9 py-6">
        <div className="animate-fade-in flex flex-col items-center gap-5 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-surface shadow-lift">
            <BrandMark size={34} healthy={healthy} />
          </span>
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">What should we look into?</h2>
            <p className="mx-auto mt-2.5 max-w-md text-[15px] leading-relaxed text-muted">
              {business
                ? `Ask about your KPIs, dashboards and trends. ${PRODUCT} answers in plain terms, by region or store, and never changes anything.`
                : `Ask a question or hand over a ticket. ${PRODUCT} reads your data platform, shows its working, and never changes anything.`}
            </p>
          </div>
        </div>
        <ul className="grid w-full gap-3 sm:grid-cols-2">
          {starters.map((s, i) => (
            <li key={s.title} className="animate-fade-in" style={{ animationDelay: `${80 + i * 60}ms` }}>
              <button
                onClick={() => onPickStarter(s.text, s.kind)}
                className="card card-hover group flex h-full w-full items-start gap-3.5 p-4 text-left"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-fg/[0.06] text-fg transition-colors group-hover:bg-fg group-hover:text-canvas">
                  <Icon name={s.icon} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{s.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted">{s.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {backgroundHint && onBackgroundClick && (
          <p className="animate-fade-in -mt-4 text-xs text-muted" style={{ animationDelay: "1.2s" }}>
            Tip: click anywhere on the background to change its colours.
          </p>
        )}
      </div>
    </div>
  );
}

interface TurnViewProps {
  turn: Turn;
  isLast: boolean;
  notMine: boolean | undefined;
  /** The jobIds of this message's versions, joined with "|" (a string, so it compares by value). */
  versionKey: string;
  versionIndex: number;
  /**
   * Set on the latest turn only: the ticket keys the branch referenced before its answer, joined with ","
   * (a string, so it compares by value). Empty elsewhere, so no other turn offers an approval.
   */
  knownTickets: string;
  token: string;
  engagements: HistoryEngagement[];
  onReviewed: () => void;
  onStop: (turn: Turn) => Promise<void>;
  onRetry: (turn: Turn) => Promise<unknown>;
  onRegenerate: (turn: Turn) => Promise<unknown>;
  onCompare: (versionKey: string, index: number) => void;
  onEdit: (kind: Turn["kind"], input: string, attachments: Turn["attachments"], replacing: Turn, keepApproval?: boolean) => void;
  onAnswer: (message: string) => Promise<boolean>;
  onApprove: () => Promise<boolean>;
  onAllowStanding: () => void;
  onFeedback: (turn: Turn) => void;
  onChangeVersion: (versionKey: string, index: number) => void;
  onEnded: (message: string) => void;
}

/**
 * One turn of the conversation. Memoized: a streamed chunk or a poll re-renders the conversation,
 * but only a turn whose own props changed re-parses its Markdown. Every callback it takes is stable and
 * takes the turn as an argument, so none is rebuilt per render.
 */
const TurnView = memo(function TurnView({
  turn,
  isLast,
  notMine,
  versionKey,
  versionIndex,
  knownTickets,
  token,
  engagements,
  onReviewed,
  onStop,
  onRetry,
  onRegenerate,
  onCompare,
  onEdit,
  onAnswer,
  onApprove,
  onAllowStanding,
  onFeedback,
  onChangeVersion,
  onEnded,
}: TurnViewProps) {
  const offerStanding = isLast && !notMine && turn.kind === "chat";
  const known = knownTickets ? knownTickets.split(",") : [];
  // only a finished answer that proposes a Jira write for a ticket the conversation referenced
  const proposal = proposalToApprove(turn, isLast, known, notMine);
  const count = versionKey.split("|").length;
  return (
    <TurnBody
      turn={turn}
      token={token}
      engagements={engagements}
      onReviewed={onReviewed}
      onStop={() => onStop(turn)}
      onRetry={() => onRetry(turn)}
      onRegenerate={turn.kind === "chat" ? () => onRegenerate(turn) : undefined}
      onCompare={count > 1 ? () => onCompare(versionKey, versionIndex) : undefined}
      // any message can be edited: the edit becomes another version of it, and this one stays as a branch
      onEdit={(kind, input, attachments, keepApproval) => onEdit(kind, input, attachments, turn, keepApproval)}
      onAnswer={isLast ? onAnswer : undefined}
      onApprove={proposal ? onApprove : undefined}
      proposal={proposal}
      knownTickets={known}
      onAllowStanding={offerStanding ? onAllowStanding : undefined}
      onAskForDrafts={offerStanding ? () => onAnswer("Show me the exact draft(s) again so I can approve them.") : undefined}
      onFeedback={() => onFeedback(turn)}
      onEnded={onEnded}
      isLatest={isLast}
      versions={count > 1 ? { index: versionIndex, count, onChange: (n) => onChangeVersion(versionKey, n) } : undefined}
    />
  );
});

export function ConversationView({
  conversation,
  onRetry,
  onRegenerate,
  onEdit,
  onStop,
  healthy,
  token,
  engagements,
  onReviewed,
  onAnswer,
  onPickStarter,
  onBackgroundClick,
  backgroundHint,
  onFeedback,
  onApprove,
  onAllowStanding,
  tipJobId,
  onShowBranch,
  lead,
}: {
  /** Shown above the first turn, in the same scroll: the sweep run a continuation follows. */
  lead?: ReactNode;
  /** The last turn of the branch shown; unset shows the newest turn's branch. */
  tipJobId?: string;
  /** Shows another branch, by its last turn. */
  onShowBranch: (tipJobId: string) => void;
  token: string;
  engagements: HistoryEngagement[];
  onReviewed: () => void;
  /** Sends a chat follow-up (answers to the latest reply's questions); resolves true once accepted. */
  onAnswer: (message: string) => Promise<boolean>;
  /** Approves the latest reply's drafts: a follow-up sent with `jira_approval: "drafts"`. */
  onApprove: () => Promise<boolean>;
  /** Offers the composer's standing-permission toggle (after a refusal with no draft to approve). */
  onAllowStanding: () => void;
  /** A starter card on the empty state was chosen: fill the composer with it. */
  onPickStarter: (text: string, kind: EngagementKind) => void;
  /** A click on the empty state's blank canvas (viewport coordinates): shifts the animated backdrop's palette. */
  onBackgroundClick?: (at: { x: number; y: number }) => void;
  /** Shows the one-time tip that the empty state's background can be clicked. */
  backgroundHint?: boolean;
  /** Feedback on one finished answer. */
  onFeedback: (turn: Turn) => void;
  conversation: Conversation | null;
  /** Sends a turn that did not complete again, as a new version of it; resolves once sent or refused. */
  onRetry: (turn: Turn) => Promise<unknown>;
  /** Answers a finished message again, as a new version of it; resolves once sent or refused. */
  onRegenerate: (turn: Turn) => Promise<unknown>;
  /** Sends an edited message as a new version of `replacing`, continuing from before it. */
  onEdit: (
    kind: Turn["kind"],
    input: string,
    attachments: Turn["attachments"],
    replacing: Turn,
    keepApproval?: boolean,
  ) => void;
  onStop: (turn: Turn) => Promise<void>;
  /** Backend reachability — tints the idle watermark green/red when nothing is in flight. */
  healthy?: boolean | null;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const stickRef = useRef(true);
  const lastConversationId = useRef<string | undefined>(undefined);
  const steps = useMemo(() => (conversation ? branchPath(conversation.turns, tipJobId) : []), [conversation, tipJobId]);
  // tickets the branch referenced before its latest answer: only a draft for one of them can be approved
  const latestTickets = useMemo(() => conversationTickets(steps.map((s) => s.turn)).join(","), [steps]);
  const shownTip = steps[steps.length - 1]?.turn;
  // Stable identities for the memoized turns: each calls the latest prop.
  const stableReviewed = useStableCallback(onReviewed);
  const stableStop = useStableCallback(onStop);
  const stableRetry = useStableCallback(onRetry);
  const stableRegenerate = useStableCallback(onRegenerate);
  const [comparing, setComparing] = useState<{ versionKey: string; index: number } | null>(null);
  const openCompare = useCallback((versionKey: string, index: number) => setComparing({ versionKey, index }), []);
  const stableEdit = useStableCallback(onEdit);
  const stableAnswer = useStableCallback(onAnswer);
  const stableApprove = useStableCallback(onApprove);
  const stableAllowStanding = useStableCallback(onAllowStanding);
  const stableFeedback = useStableCallback(onFeedback);
  // a version shows with the newest branch below it
  const changeVersion = useStableCallback((versionKey: string, n: number) => {
    const jobId = versionKey.split("|")[n];
    if (conversation && jobId) onShowBranch(newestUnder(conversation.turns, jobId));
  });
  // The conversation's one live region. Alternating a trailing space lets the same message
  // be announced twice in a row; the message is dropped when another conversation opens.
  const [announcement, setAnnouncement] = useState({ id: conversation?.id, text: "", flip: false });
  const announce = useCallback(
    (text: string) => setAnnouncement((prev) => ({ id: prev.id, text, flip: !prev.flip })),
    [],
  );
  if (announcement.id !== conversation?.id) setAnnouncement({ id: conversation?.id, text: "", flip: false });
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // anything above the view to go back up to (the "Previous message" button)
  const [scrolledDown, setScrolledDown] = useState(false);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    stickRef.current = near;
    setAtBottom(near);
    setScrolledDown(el.scrollTop > 40);
  };

  /** Up to the start of the nearest of your messages above the view (each press goes one further up). */
  const jumpToPrevious = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const top = scroller.getBoundingClientRect().top;
    const offsets = Array.from(scroller.querySelectorAll<HTMLElement>('[data-export="you"]')).map(
      (el) => el.getBoundingClientRect().top - top,
    );
    const target = previousMessageOffset(offsets);
    // a little space above the bubble, so it doesn't sit flush against the top bar
    scroller.scrollBy({ top: target === null ? -scroller.scrollTop : target - 16, behavior: "smooth" });
  };

  // Fires on: switching conversations, a new turn being sent, and a pending turn's status/result
  // changing as polling delivers updates — i.e. exactly "a message was sent or received." It only
  // follows along when the reader is already at the bottom, so scrolling up to read isn't yanked away.
  const streamed = useLiveRun(shownTip?.jobId ?? "");
  const isStreaming = streamed.text.length > 0;
  const turnsSignature =
    steps.map(({ turn: t }) => `${t.jobId}:${t.status}:${t.result?.length ?? 0}`).join("|") +
    `|live:${streamed.text.length}`;

  useEffect(() => {
    const switched = lastConversationId.current !== conversation?.id;
    lastConversationId.current = conversation?.id;
    if (switched || stickRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: switched || isStreaming ? "auto" : "smooth", block: "end" });
    }
  }, [conversation?.id, turnsSignature, isStreaming]);

  // Diagrams, tables and images settle after the first scroll and grow the page; while the reader is at
  // the bottom, keep following it so a long conversation opens at its end, not part-way up.
  const hasConversation = conversation !== null;
  useEffect(() => {
    const content = contentRef.current;
    const scroller = scrollerRef.current;
    if (!content || !scroller || typeof ResizeObserver === "undefined") return;
    const follow = new ResizeObserver(() => {
      if (stickRef.current) scroller.scrollTop = scroller.scrollHeight;
    });
    follow.observe(content);
    return () => follow.disconnect();
  }, [hasConversation, conversation?.id]);

  // Waiting on a live turn gets the breathing mark (green growing in, red shrinking out);
  // otherwise the watermark sits still, tinted by backend reachability like the sidebar logo.
  const waiting = shownTip?.status === "queued" || shownTip?.status === "running";

  if (!conversation)
    return (
      <EmptyConversation
        healthy={healthy}
        onPickStarter={onPickStarter}
        onBackgroundClick={onBackgroundClick}
        backgroundHint={backgroundHint}
      />
    );

  const watermark = (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
      {waiting ? (
        <BrandMark size={480} state="breathe" className="text-ink opacity-[0.03] dark:text-paper dark:opacity-[0.04]" />
      ) : (
        <BrandMark
          size={480}
         
          healthy={healthy}
          className="text-ink opacity-[0.03] dark:text-paper dark:opacity-[0.04]"
        />
      )}
    </div>
  );

  return (
    <div className="relative flex-1 overflow-hidden">
      {watermark}
      <span role="status" className="sr-only">
        {announcement.text}
        {announcement.flip ? " " : ""}
      </span>
      <div ref={scrollerRef} onScroll={onScroll} className="relative h-full overflow-y-auto overflow-x-hidden px-3 py-6 sm:px-5 sm:py-8">
        <div ref={contentRef} className="mx-auto max-w-3xl space-y-9">
          {lead}
          {steps.map(({ turn: t, versions, index }, i) => {
            const isLast = i === steps.length - 1;
            return (
              <TurnView
                key={t.jobId}
                turn={t}
                isLast={isLast}
                notMine={conversation.notMine}
                knownTickets={isLast ? latestTickets : ""}
                versionKey={versions.map((v) => v.jobId).join("|")}
                versionIndex={index}
                token={token}
                engagements={engagements}
                onReviewed={stableReviewed}
                onStop={stableStop}
                onRetry={stableRetry}
                onRegenerate={stableRegenerate}
                onCompare={openCompare}
                onEdit={stableEdit}
                onAnswer={stableAnswer}
                onApprove={stableApprove}
                onAllowStanding={stableAllowStanding}
                onFeedback={stableFeedback}
                onChangeVersion={changeVersion}
                onEnded={announce}
              />
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>
      {comparing && (
        <CompareVersions
          versions={comparing.versionKey.split("|").flatMap((id) => conversation.turns.filter((t) => t.jobId === id))}
          current={comparing.index}
          onShow={(n) => changeVersion(comparing.versionKey, n)}
          onClose={() => setComparing(null)}
        />
      )}
      {(scrolledDown || !atBottom) && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
          {scrolledDown && (
            <button
              onClick={jumpToPrevious}
              className="animate-pop-in btn btn-secondary rounded-full shadow-lift"
              aria-label="Jump to your previous message"
              title="Up to your previous message"
            >
              <Icon name="arrowUp" className="h-3.5 w-3.5" />
              <span className="max-sm:sr-only">Previous message</span>
            </button>
          )}
          {!atBottom && (
            <button
              onClick={() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })}
              className="animate-pop-in btn btn-secondary rounded-full shadow-lift"
              aria-label="Jump to latest message"
            >
              <Icon name="arrowDown" className="h-3.5 w-3.5" />
              Latest
            </button>
          )}
        </div>
      )}
    </div>
  );
}
