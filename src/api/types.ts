// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ApiFailure } from "../auth/signin-diagnostics";
export type EngagementStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "incomplete";

/** Finished: any status but queued or running, so a status the server adds later isn't polled forever. */
export const isTerminalStatus = (status: EngagementStatus | string) => status !== "queued" && status !== "running";

export type EngagementKind = "chat" | "engagement";

/**
 * Why a job ended "cancelled": stopped by its owner, removed from the queue
 * by an admin, waited too long for a free slot, or refused at the door because Scotri was busy.
 * Every reason but "user" means nothing ran, so the prompt can simply be sent again.
 */
export type CancelReason = "user" | "admin" | "queue_timeout" | "busy";

/** While a job waits for a free slot: its place in line and how full Scotri is. */
export interface QueueInfo {
  position: number;
  waiting: number;
  running: number;
  max_running: number;
}

/** How hard Scotri thinks on one turn. Higher levels add hidden reasoning: slower and costlier, not longer. */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/**
 * POST /v1/chat `jira_approval`: the user's own approval for Jira writes on one turn,
 * set only from a click in this client, never from what they typed. "drafts" lets the turn post exactly
 * the drafts and files the turn it follows showed; "standing" lets it post without showing each draft.
 * Left out, the turn writes nothing to Jira.
 */
export type JiraApproval = "drafts" | "standing";

export interface StartResponse {
  job_id: string;
  /** The level this turn runs at: the one sent, or the deployment default when none was. */
  effort: Effort;
  collision_notice?: string;
  /** /v1/chat only: false when a resume was requested but the server had no session to resume. */
  resumed?: boolean;
  /** /v1/chat only: the server-side conversation this turn belongs to — send it back on follow-ups. */
  conversation_id?: string;
  /** /v1/chat only: the turn this one follows (null for a first turn), and the turn an edit replaced. */
  parent_job_id?: string | null;
  edit_of_job_id?: string | null;
  /** True when Scotri was busy and the job is waiting in line for a free slot. */
  queued?: boolean;
  queue_position?: number;
}

/**
 * Live progress of a running job. Where in the lifecycle the run is,
 * never what it is looking at: no ticket, table, report or query is ever in here.
 */
export interface JobProgress {
  /** starting | working | intake | verdict | impact | plan | testing | proposal | handoff | jira_update — may grow. */
  phase: string;
  /** Server-provided, safe to show as-is. */
  phase_label: string;
  /** Every phase entered so far, in order. Stages can be skipped (a "not a bug" verdict ends early). */
  phases_seen: string[];
  tool_calls: number;
  started_at: string;
  last_activity_at: string;
  elapsed_seconds: number;
}

/**
 * One step of the agent's own step list (backend #117), streamed as a `plan` event and in the stream's
 * snapshot. Unlike JobProgress these are the agent's words, already sanitised by the server (and made
 * generic for a business user), so they are shown as-is.
 */
export interface PlanStep {
  content: string;
  status: "pending" | "in_progress" | "completed";
}

/** The subagents a run's main agent can call. */
export type SubagentName = "scotri-scout" | "scotri-scribe" | "scotri-rootcause";

/**
 * Where one subagent call is: `running` from its start, then how it ended (`refused` by the tool rules
 * before it started; `timed_out`, `cancelled` or `incomplete` when the run ended while it was going).
 * `queued` is reserved: the server starts every call at once today.
 */
export type SubagentStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "refused"
  | "stopped"
  | "timed_out"
  | "cancelled"
  | "incomplete";

/**
 * One subagent call: from the stream's `subagent` events and the job's `subagents`.
 * Names and counts only, never what it looked at; `files` is the handoff the scribe wrote.
 */
export interface SubagentActivity {
  /** The main agent's call id; null for a finished job whose live record expired. */
  call_id: string | null;
  /** Usually a SubagentName; kept as a string so a subagent the server adds later still shows. */
  agent: string;
  label: string;
  status: SubagentStatus;
  /** The model it ran on, once known. */
  model: string | null;
  started_at: string | null;
  duration_ms: number | null;
  tool_uses: number | null;
  /** Tool and app.cli command names it used, with counts, in first-used order. */
  work: { name: string; count: number }[];
  files: string[];
}

/** One model's or one subagent call's tokens and priced cost, in a finished turn's `usage`. */
interface ModelTokens {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  cost_usd: number | null;
}

export interface SubagentUsage extends Omit<ModelTokens, "model"> {
  agent: string;
  model: string | null;
  status: string;
}

/**
 * A finished turn's tokens and cost, priced from the server's price table. Sent to readers
 * holding an admin role only; null for everyone else and while the job runs.
 */
export interface TurnUsage {
  cost_usd: number | null;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  by_model: ModelTokens[];
  subagents: SubagentUsage[];
}

/** A ```mermaid block lifted out of a result by the API (docs/api.md, "Diagrams in a result"). */
interface ResultDiagram {
  format: "mermaid";
  /** The diagram's first keyword: "erDiagram", "flowchart", ... */
  kind: string;
  title: string | null;
  source: string;
}

/** A ```scotri-question block lifted out of a result by the API (docs/api.md, "Questions in a result"). */
export interface ResultQuestion {
  question: string;
  options: { label: string; description: string | null }[];
  /** A free-text "Other" answer is offered. */
  other: boolean;
}

/** What a finished answer went through (Scotri domain/turn_checks.py): outcomes and counts, never the values. */
export interface TurnChecks {
  /** The grounding check: every number and table or file name compared with the run's own evidence. */
  figures: "passed" | "corrected" | "noted" | "cancelled" | "skipped" | "error";
  claims_checked: number;
  /** The second opinion on a confirmed-bug or not-a-bug verdict; null where none ran. */
  verdict_check: "upheld" | "weakened" | "overturned" | "error" | "skipped" | null;
  /** The second opinion moved the verdict to inconclusive. */
  verdict_downgraded: boolean;
}

/** One slice of a run's context window (docs/api.md, "Context window"). The names come from the CLI and can change. */
export interface ContextCategory {
  name: string;
  tokens: number;
  /** `buffer` is the autocompact buffer: reserved, not used. The categories add up to `max_tokens`. */
  kind: "used" | "buffer" | "free";
}

/**
 * How full a run's context window is. While a job runs it is the live size; once it ends, the run's last
 * size, which is what the next follow-up would load. `categories` can be empty (then only the bar shows).
 */
export interface ContextUsage {
  tokens: number;
  max_tokens: number;
  percent: number;
  categories: ContextCategory[];
  /** Absent for a business user. */
  memory_files?: { name: string; type: string; tokens: number }[];
}

export interface JobResponse {
  job_id: string;
  status: EngagementStatus;
  result: string | null;
  /** Also drawn in place from `result`'s mermaid fences; absent from servers before er-diagram. */
  diagrams?: ResultDiagram[];
  /** Also drawn in place from `result`'s scotri-question fences; absent from older servers. */
  questions?: ResultQuestion[];
  error: string | null;
  /** null while queued, or from a server without #39. */
  progress?: JobProgress | null;
  /** The latest step list: only in the stream's `snapshot`, never in a poll. */
  plan?: PlanStep[];
  ticket_key?: string;
  /** GET /v1/chat/{id} and cancel responses — lets a link to a job this browser has no local history for be shown. */
  prompt?: string;
  /** Set when status is "cancelled"; absent from servers before the queue. */
  cancel_reason?: CancelReason | null;
  /** Set while status is "queued" and the job waits for a free slot. */
  queue?: QueueInfo | null;
  /** The agent's short name for the conversation: set once the first turn ends, null while running and on follow-ups. */
  title?: string | null;
  /** The level the caller chose for this turn; null when it ran at the deployment default. */
  effort?: Effort | null;
  /** Set once it succeeds; null while it runs, for runs the checks never reached, and absent from older servers. */
  checks?: TurnChecks | null;
  /** Null until the first model response and for jobs recorded before it existed; absent from older servers. */
  context?: ContextUsage | null;
  /** Each subagent call of this turn; [] when none ran, absent from older servers. */
  subagents?: SubagentActivity[];
  /** The finished turn's priced usage: admins only, null otherwise and while it runs. */
  usage?: TurnUsage | null;
}

/** POST /v1/uploads — a stored file, attachable to a prompt by its upload_id. */
export interface UploadResponse {
  upload_id: string;
  filename: string;
  size: number;
  content_type: string;
  created_at: string;
  /** True when secret redaction changed the (text) file before it was stored. */
  redacted: boolean;
}

/** One markdown deliverable a run wrote (intake, verdict, plan, handoff, …), as published when it ended. */
export interface SharedFile {
  job_id: string;
  /** Workspace-relative, e.g. "scratch/PROJ-7194-handoff.md". */
  path: string;
  name: string;
  size: number;
  content_type: string;
  created_at: string;
  /** API path to the content — needs the Bearer header, so fetch it rather than linking to it. */
  url: string;
}

export interface FilesResponse {
  job_id: string;
  count: number;
  files: SharedFile[];
}

export interface Step {
  kind: "tool_call" | "message";
  timestamp?: string;
  tool?: string;
  input_summary?: string;
  result_preview?: string;
  text?: string;
  /** Call to result, in ms. Absent or null when no result arrived (running, cancelled, crashed) or an
   * older server: never to be estimated. */
  duration_ms?: number | null;
  /** Lifecycle stage, set by the server only where the tool or command says so; null otherwise. */
  phase?: StepPhase | null;
  /** The subagent that made this step ("scotri-scout", ...); null or absent for the main agent's own. */
  agent?: string | null;
  /** The query governor turned this call away. `wait_seconds` is the wait it advised, not measured time. */
  queued?: boolean;
  queue_position?: number | null;
  wait_seconds?: number | null;
}

export type StepPhase = "trace" | "analyze" | "test" | "verify";

/** GET /v1/admin/me: who the caller is and whether they hold an ADMIN_ROLES role
 * (`is_admin`, may change) or may open the panel at all (`can_view`, admin or view only, #157). */
export interface AdminMe {
  subject: string;
  display_name: string;
  platform: string;
  roles: string[];
  is_admin: boolean;
  /** Absent on a server older than view-only admin: read `is_admin`. */
  can_view?: boolean;
}

export interface StepsResponse {
  job_id: string;
  status: EngagementStatus;
  steps: Step[];
}

export interface ConversationTurnResponse {
  job_id: string;
  conversation_id: string;
  prompt: string;
  status: EngagementStatus;
  result: string | null;
  error: string | null;
  created_at: string | number;
  /** The turn this one follows (null for a first turn); turns sharing a parent are versions of one message. */
  parent_job_id?: string | null;
  /** For an edit: the version of the message it replaced. */
  edit_of_job_id?: string | null;
  /** The level the caller chose for this turn; null when it ran at the deployment default. */
  effort?: Effort | null;
  checks?: TurnChecks | null;
}

export type LearningVerdict = "confirmed_bug" | "not_a_bug" | "inconclusive" | "story" | "question";
export type LearningScope = "mine" | "team";

/** One stored learning (GET /v1/learnings): what an investigation found, never its query results. */
export interface Learning {
  /** The learning's own opaque id (`lr_…`), on a server that sends one. */
  learning_id?: string;
  /** The run that recorded it. `null` on `scope=team` for another person's run unless the caller holds
   * a HISTORY_ADMIN_ROLES role: never build a link or key from it alone. */
  job_id?: string | null;
  ticket_key: string | null;
  title: string;
  verdict: LearningVerdict;
  symptom: string;
  checked: string[];
  root_cause_category: string | null;
  root_cause: string;
  confidence: "high" | "medium" | "low" | null;
  takeaways: string[];
  entities: string[];
  investigated_by: string;
  created_at: string;
  review_outcome: ReviewOutcome;
  /** Kept out of the team list and every `retrieve`: restored from a backup, recorded by an evaluation
   * run, or held by an admin. Only its owner (and an admin's Held list) sees it. Absent on an older
   * server: read as false. */
  held?: boolean;
}

export interface LearningsResponse {
  scope: LearningScope;
  count: number;
  learnings: Learning[];
}

/** GET /v1/admin/learnings/held: every held learning, each with its `job_id`. Admin only. */
export interface HeldLearningsResponse {
  count: number;
  learnings: Learning[];
}

/** POST /v1/admin/learnings/{job_id}/hold and …/release. */
export interface LearningHoldResponse {
  job_id: string;
  held: boolean;
}

export interface ConversationResponse {
  conversation_id: string;
  owner: string;
  /** The owner's name, for a reader who isn't them (an admin); null when unknown. */
  owner_display_name?: string | null;
  turn_count: number;
  turns: ConversationTurnResponse[];
  /** What to show: the rename, else the agent's title. */
  title?: string | null;
  /** The agent's own title. */
  auto_title?: string | null;
  /** True when `title` is the owner's rename. */
  renamed?: boolean;
  /** The ticket sweep's own conversation: read here, continued with continue_sweep_job_id. */
  sweep?: boolean;
  /** The sweep run this conversation continues; null otherwise. */
  continued_from?: ContinuedFrom | null;
}

/** PUT …/title: the stored result after a rename (or after clearing it). */
export interface RenameResponse {
  title: string | null;
  auto_title: string | null;
  renamed: boolean;
}

/** DELETE /v1/conversations/{id}: what went, and what didn't. Usage and audit records always stay. */
export interface DeleteConversationResponse {
  deleted: true;
  conversation_id: string;
  job_ids: string[];
  counts: Record<string, number>;
  /** Shared ticket folders (proposals/<KEY>/ …) other people on the ticket use: kept, never deleted. */
  kept_ticket_folders: string[];
  /** Steps that failed; deleting again retries them. */
  problems: string[];
  /** True when the learnings were kept (`keep_learnings`); absent from older servers. */
  learnings_kept?: boolean;
}

/** POST /v1/conversations/import: the new conversation a backup was restored as. */
export interface ImportConversationResponse {
  conversation_id: string;
  turns: number;
  /** Restored learnings stay private to the importer until an admin releases them. */
  learnings_held: number;
  deliverables: number;
  workspace_files: number;
  transcripts: number;
}

/** What a human decided about a verdict. "unreviewed" is the absence of a review and can't be submitted. */
export type ReviewOutcome = "unreviewed" | "upheld" | "partially_upheld" | "overturned";

export type SubmittableOutcome = Exclude<ReviewOutcome, "unreviewed">;

export const OUTCOME_LABELS: Record<ReviewOutcome, string> = {
  unreviewed: "Unreviewed",
  upheld: "Upheld",
  partially_upheld: "Partially upheld",
  overturned: "Overturned",
};

export interface Review {
  job_id: string;
  outcome: SubmittableOutcome;
  reviewer: string;
  reviewed_at: string;
  reason: string;
  superseded_by_job_id: string | null;
}

/** GET /v1/engagements/{id}/review — reviews are append-only, oldest first; the last one is current. */
export interface ReviewTrailResponse {
  job_id: string;
  /** The run's learning verdict (bug verdict or "story"); null for plain chat with no learning. */
  verdict: string | null;
  /** Server-decided: only a bug verdict or a story's technical design has anything to review. */
  reviewable: boolean;
  current_outcome: ReviewOutcome;
  reviews: Review[];
}

export interface ReviewRequest {
  outcome: SubmittableOutcome;
  reason: string;
  superseded_by_job_id: string | null;
}

export interface HistoryEngagement {
  job_id: string;
  conversation_id: string | null;
  prompt: string;
  status: EngagementStatus;
  created_at: string | number;
  review_outcome: ReviewOutcome;
  verdict: string | null;
  reviewable: boolean;
  /** This run's own title from the agent (the first turn only). */
  title?: string | null;
  /** The owner's rename of the whole conversation, or null. */
  conversation_title?: string | null;
}

export interface HistoryResponse {
  subject: string;
  count: number;
  engagements: HistoryEngagement[];
}

type ErrorCategory =
  | "credential"
  | "not_found"
  | "policy"
  | "timeout"
  | "transient"
  | "configuration"
  | "unknown";

/** The body of a 429/503 refusal from POST /v1/chat or /v1/engagements when Scotri is busy. */
interface BusyDetails {
  reason: "user_limit" | "queue_full";
  /** The job was recorded as cancelled (reason "busy"); nothing ran. */
  job_id: string;
  prompt: string;
}

export class ScotriApiError extends Error {
  readonly status: number;
  readonly category: ErrorCategory | "http";
  /** Present when the server refused a new job because it was busy. */
  readonly busy?: BusyDetails;
  /** The server's own `detail` when it sent one as plain text (an HTTPException, not a validation list). */
  readonly detail?: string;
  /** Questions the business-user gate would let through, offered as one-click rephrasings. */
  readonly suggestions?: string[];
  /** A refused sign-in (401/403, or 503 when the API can't check tokens): reason code, correlation id and
   * the username the API matched. Never the token. */
  readonly auth?: ApiFailure;

  constructor(
    status: number,
    category: ErrorCategory | "http",
    message: string,
    busy?: BusyDetails,
    detail?: string,
    suggestions?: string[],
    auth?: ApiFailure,
  ) {
    super(message);
    this.status = status;
    this.category = category;
    this.busy = busy;
    this.detail = detail;
    this.suggestions = suggestions;
    this.auth = auth;
    this.name = "ScotriApiError";
  }
}

/** Worth retrying with backoff: network failure, rate limit, governor/server 5xx, or a transient/timeout category. */
export function isRetryable(err: unknown): boolean {
  if (!(err instanceof ScotriApiError)) return false;
  return (
    err.status === 0 ||
    err.status === 429 ||
    err.status >= 500 ||
    err.category === "transient" ||
    err.category === "timeout"
  );
}

/** GET /v1/me: who the caller is and what they may do. */
export interface Capabilities {
  admin: boolean;
  developer: boolean;
  role: "admin" | "developer" | "business_user";
  /** A business user: no developer wording or controls, no ticket investigations
   * (POST /v1/engagements is 403), and a refused prompt comes back as a 422 in plain language. Absent on
   * an older server: read as false. */
  business_profile: boolean;
  steps: boolean;
  review: boolean;
  assigned_reviews: boolean;
  learnings: boolean;
  usage: boolean;
  review_any: boolean;
  read_any_history: boolean;
  team_learnings: boolean;
  /** Send feedback and follow your own. Absent on a server older than feedback: hide every control. */
  feedback: boolean;
  /** See everyone's feedback. */
  feedback_all: boolean;
  /** Change status, reply and assign. */
  feedback_triage: boolean;
  /** The server's DELETE /v1/conversations/{id} takes ?keep_learnings. Absent from older servers, which ignore it. */
  delete_keep_learnings?: boolean;
  /** May open the admin panel, at least view only. Absent on an older server: read `admin`. */
  admin_view?: boolean;
  /** Read the ticket sweep's investigations and continue one. Absent on an older server: hidden. */
  sweeps?: boolean;
}

/** One of the caller's own conversations continuing a sweep run. */
interface SweepContinuation {
  conversation_id: string;
  job_id: string;
  title: string | null;
  prompt: string;
  status: EngagementStatus;
  created_at: string;
}

/** GET /v1/sweeps: one ticket investigation the scheduled sweep ran. */
export interface SweepRun {
  job_id: string;
  conversation_id: string | null;
  ticket_key: string | null;
  /** The agent's name for the run. */
  title: string | null;
  /** The learning's one-line summary. */
  summary: string | null;
  verdict: string | null;
  confidence: string | null;
  root_cause_category: string | null;
  status: EngagementStatus;
  created_at: string;
  /** The caller's own conversations that continue this run, newest first. */
  continuations: SweepContinuation[];
}

export interface SweepsResponse {
  count: number;
  runs: SweepRun[];
}

/** The sweep run a conversation continues (GET /v1/conversations/{id} `continued_from`). */
export interface ContinuedFrom {
  job_id: string;
  conversation_id: string | null;
  ticket_key: string | null;
  title: string | null;
  created_at: string;
  status: EngagementStatus;
}

export interface Me {
  subject: string;
  display_name: string;
  /** The login name (local sign-in). */
  username?: string;
  /** Local sign-in: a temporary session that may only set a new password, read /v1/me and sign out. */
  must_change_password?: boolean;
  platform: string;
  roles: string[];
  capabilities: Capabilities;
}

/** GET /v1/reviews/assigned: verdicts an admin assigned to the caller to check. */
export interface AssignedReview {
  job_id: string;
  created_at: string;
  owner: string;
  owner_display: string;
  prompt: string;
  result: string | null;
  verdict: string | null;
  title: string | null;
  ticket_key: string | null;
  assigned_by: string;
  assigned_at: string;
  note: string;
  review_outcome: string;
}

export interface AssignedResponse {
  subject: string;
  count: number;
  assigned: AssignedReview[];
}

/** GET /v1/usage: the caller's own usage. Each cost is that turn's own share. */
interface UsageRun {
  job_id: string;
  /** The run's server conversation, which opens from durable history after the job store forgets the job. */
  conversation_id?: string | null;
  created_at: string;
  status: string;
  follow_up: boolean;
  cost_usd: number | null;
  num_turns: number | null;
  duration_ms: number | null;
  /** Tokens and queries are this turn's own; null for runs recorded before they were kept. */
  total_tokens?: number | null;
  sql_queries?: number | null;
  dax_queries?: number | null;
  prompt_preview: string;
}

interface UsageSummary {
  days: number;
  totals: {
    runs: number;
    runs_with_cost: number;
    runs_without_cost: number;
    follow_ups: number;
    cost_usd: number | null;
    turns: number;
    cost_per_run: { median: number | null; p90: number | null; max: number | null };
    duration_ms: { median: number | null; p90: number | null };
    duration_ms_total?: number;
    tokens?: { input: number; output: number; cache_read: number; cache_creation: number; total: number };
    queries?: { sql: number; dax: number };
  };
  by_day: { day: string; runs: number; cost_usd: number | null }[];
  top_runs: UsageRun[];
}

export interface UsageResponse {
  subject: string;
  summary: UsageSummary;
  runs: UsageRun[];
}

/** Feedback (Scotri API reference, "Feedback: /v1/feedback"). */
export type FeedbackCategory = "answer" | "bug" | "idea" | "access" | "other";
export type FeedbackStatus = "new" | "acknowledged" | "in_progress" | "resolved" | "declined" | "withdrawn";

export interface FeedbackEvent {
  at: string;
  by: string;
  by_display: string;
  from_status: FeedbackStatus | null;
  to_status: FeedbackStatus;
  note: string;
}

export interface Feedback {
  feedback_id: string;
  subject: string;
  display_name: string;
  created_at: string;
  updated_at: string;
  category: FeedbackCategory;
  title: string;
  body: string;
  rating: number | null;
  job_id: string | null;
  conversation_id: string | null;
  page: string | null;
  status: FeedbackStatus;
  open: boolean;
  /** The handler's reply to the sender. */
  response: string;
  assignee: string;
  assignee_display: string;
  history: FeedbackEvent[];
}

interface FeedbackSummary {
  total: number;
  open: number;
  by_status: Partial<Record<FeedbackStatus, number>>;
  by_category: Partial<Record<FeedbackCategory, number>>;
  average_rating: number | null;
  rated: number;
}

export interface FeedbackList {
  scope: "mine" | "all";
  count: number;
  summary: FeedbackSummary;
  rights: Record<string, boolean>;
  items: Feedback[];
}

export interface FeedbackRequest {
  category: FeedbackCategory;
  title: string;
  body: string;
  rating?: number;
  job_id?: string;
  conversation_id?: string;
  page?: string;
}

export interface FeedbackChange {
  status?: FeedbackStatus;
  response?: string;
  assignee?: string;
  assignee_display?: string;
  note?: string;
}
