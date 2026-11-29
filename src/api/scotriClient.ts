// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type {
  Feedback,
  RenameResponse,
  FeedbackChange,
  FeedbackCategory,
  FeedbackList,
  FeedbackRequest,
  FeedbackStatus,
  AdminMe,
  ConversationResponse,
  DeleteConversationResponse,
  ImportConversationResponse,
  FilesResponse,
  HistoryResponse,
  JobResponse,
  HeldLearningsResponse,
  LearningHoldResponse,
  LearningScope,
  LearningsResponse,
  LearningVerdict,
  PlanStep,
  Review,
  ReviewRequest,
  ReviewTrailResponse,
  StartResponse,
  StepsResponse,
  SubagentActivity,
  SweepsResponse,
  UploadResponse,
} from "./types";
import type { AssignedResponse, CancelReason, ContextUsage, Effort, EngagementKind, EngagementStatus, JiraApproval, Me, UsageResponse } from "./types";
import { ScotriApiError } from "./types";
import { apiFailure } from "../auth/signin-diagnostics";
import { COOKIE_SESSION, emitUnauthorized, handleSessionExpired, isSessionReason } from "../auth/sessionExpiry";
import { parsePlan } from "../runPlan";
import { parseContext } from "../contextUsage";
import { parseSubagent } from "../subagents";
import { PRODUCT } from "../brand";

// Requests go relative ("") to this page's own origin: in dev the Vite server proxies them to
// VITE_API_BASE_URL (see vite.config.ts), and in the container nginx proxies them to the Scotri API
// (deploy/nginx.conf.template). Same origin means Scotri's api.py needs no CORS for browser callers.
// A build can still name an absolute API origin with VITE_API_BASE_URL.
const BASE_URL = import.meta.env.DEV ? "" : (import.meta.env.VITE_API_BASE_URL ?? "");

/** The API origin the auth calls (auth/authApi.ts) use too. */
export const API_BASE_URL = BASE_URL;

/** fetch + Scotri's error envelope, returning the raw Response. JSON bodies get a JSON content type;
 * a FormData body is left alone so the browser can set the multipart boundary itself. An empty or COOKIE_SESSION
 * `token` sends no Authorization header: local sign-in is the session cookie, which the browser attaches itself.
 * A 401 whose reason is session_* goes to the one session-expiry handler (auth/sessionExpiry.ts): it opens
 * the re-login overlay, and once the person is signed in again the same call is retried, once. */
async function send(path: string, token: string, init?: RequestInit, retried = false): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      credentials: "same-origin",
      ...init,
      headers: {
        ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        ...(token && token !== COOKIE_SESSION ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  } catch (err) {
    if (init?.signal?.aborted) throw err; // the caller cancelled it: not a connection problem
    // BASE_URL is empty in a production build (same origin), which would read "Could not reach  —"
    const where = BASE_URL || (typeof location !== "undefined" ? location.origin : `the ${PRODUCT} server`);
    throw new ScotriApiError(0, "transient", `Could not reach ${where} — is the ${PRODUCT} server running?`);
  }

  if (!res.ok) {
    let body: {
      category?: string;
      message?: string;
      detail?: string | { msg?: string }[];
      reason?: string;
      job_id?: string;
      prompt?: string;
      suggestions?: unknown;
    } = {};
    try {
      body = await res.json();
    } catch {
      // non-JSON error body, fall through with defaults
    }
    const message =
      body.message ??
      (Array.isArray(body.detail) ? body.detail.map((d) => d.msg).join("; ") : body.detail) ??
      `Request failed with status ${res.status}`;
    if (res.status === 401) {
      if (!retried && !init?.signal?.aborted && isSessionReason(body.reason) && (await handleSessionExpired()) && !init?.signal?.aborted) {
        return send(path, token, init, true);
      }
      emitUnauthorized(body.reason);
    }
    // A refused sign-in carries a reason code and correlation id: every 401, and a 403/503 whose
    // reason is a sign-in one (a 403 "not your conversation" has none; a 429/503 "reason" may be the queue's).
    const signIn =
      res.status === 401 ||
      ((res.status === 403 || res.status === 503) &&
        typeof body.reason === "string" &&
        body.reason !== "user_limit" &&
        body.reason !== "queue_full");
    throw new ScotriApiError(
      res.status,
      (body.category as ScotriApiError["category"]) ?? "http",
      message,
      (res.status === 429 || res.status === 503) &&
        (body.reason === "user_limit" || body.reason === "queue_full") &&
        body.job_id
        ? { reason: body.reason, job_id: body.job_id, prompt: body.prompt ?? "" }
        : undefined,
      typeof body.detail === "string" ? body.detail : undefined,
      Array.isArray(body.suggestions)
        ? body.suggestions.filter((s): s is string => typeof s === "string" && s.trim() !== "").slice(0, 3)
        : undefined,
      signIn ? apiFailure(res.status, body, message) : undefined,
    );
  }
  return res;
}

async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  return (await (await send(path, token, init)).json()) as T;
}

export async function checkHealth(): Promise<{ ok: boolean; redis: boolean }> {
  const res = await fetch(`${BASE_URL}/health`);
  return res.json();
}

interface ChatOptions {
  /** A ticket sweep run this message continues: it starts a new conversation of the caller's own. */
  continueSweepJobId?: string;
  conversationId?: string;
  resumeJobId?: string;
  editJobId?: string;
  attachmentIds?: string[];
  effort?: Effort;
  /** Only ever from the user's click (Approve, the composer toggle); never inferred from the prompt. */
  jiraApproval?: JiraApproval;
  /**
   * "Test run": the run's learning is recorded but held out of the team-wide list and everyone's recall.
   * Any caller may set it (it only hides what the run leaves behind).
   */
  evaluation?: boolean;
  /**
   * "Start fresh": ticket keys (at most 10) whose earlier learnings and past engagements the run must not
   * read. A first turn only: a follow-up is seeded with the earlier turns anyway. A malformed key is 422.
   */
  recallExclude?: string[];
}

/** The POST /v1/chat body for one message. */
function chatBody(prompt: string, opts: ChatOptions = {}): Record<string, string | string[] | boolean> {
  const body: Record<string, string | string[] | boolean> = { prompt };
  if (opts.attachmentIds?.length) body.attachment_ids = opts.attachmentIds;
  // left out unless chosen, so the server's default (and any change to it) still applies
  if (opts.effort) body.effort = opts.effort;
  // continuing a sweep run starts a conversation of its own: the server refuses it with any other placement
  if (opts.continueSweepJobId) {
    body.continue_sweep_job_id = opts.continueSweepJobId;
    return body;
  }
  // both together: conversation_id groups the turns server-side, resume_job_id restores the agent's context
  if (opts.conversationId) body.conversation_id = opts.conversationId;
  // an edit continues from before the turn it replaces, so it never also resumes (the server refuses both)
  if (opts.editJobId) body.edit_job_id = opts.editJobId;
  else if (opts.resumeJobId) body.resume_job_id = opts.resumeJobId;
  // left out, the turn writes nothing to Jira, whatever the prompt says
  if (opts.jiraApproval) body.jira_approval = opts.jiraApproval;
  // both left out unless chosen, so a server older than them sees the same body as before
  if (opts.evaluation) body.evaluation = true;
  if (opts.recallExclude?.length) body.recall_exclude = opts.recallExclude;
  return body;
}

/** `jira_approval: "drafts"` on a first turn is 422; either value from a `service` caller app is 403. */
export function startChat(token: string, prompt: string, opts: ChatOptions = {}): Promise<StartResponse> {
  return request<StartResponse>("/v1/chat", token, { method: "POST", body: JSON.stringify(chatBody(prompt, opts)) });
}

/** The admin panel page Scotri serves. In dev it goes through the Vite proxy like
 * /v1, so it opens on this app's origin and can reuse the token this tab already holds. */
export const ADMIN_PAGE_URL = `${BASE_URL}/admin`;

/** The admin panel's Overview tab (Redis, governor, running jobs, mirror freshness). */
export const ADMIN_OVERVIEW_PAGE_URL = `${BASE_URL}/admin/overview`;

/** The developer portal Scotri serves: static API docs with a "Try it" console, same origin like /admin. */
export const PORTAL_PAGE_URL = `${BASE_URL}/portal`;

/** The platform map's address: a route of this app (PlatformMapRoute), not a page the API serves. */
export const PLATFORM_MAP_PAGE_URL = `${BASE_URL}/platform-map`;

/** The built platform map page, for any signed-in caller. */
export const PLATFORM_MAP_API_URL = `${BASE_URL}/v1/platform-map`;

/** Any authenticated caller; says whether to show the admin link. Hiding the link is only UX:
 * every /v1/admin route checks the role itself. */
/** The ticket sweep's investigations, newest first; 403 without the `sweeps` feature. */
export function listSweeps(token: string, opts: { q?: string; verdict?: string; limit?: number } = {}): Promise<SweepsResponse> {
  const params = new URLSearchParams();
  if (opts.q) params.set("q", opts.q);
  if (opts.verdict) params.set("verdict", opts.verdict);
  params.set("limit", String(opts.limit ?? 100));
  return request<SweepsResponse>(`/v1/sweeps?${params.toString()}`, token);
}

export function getAdminMe(token: string): Promise<AdminMe> {
  return request<AdminMe>("/v1/admin/me", token);
}

/** Owner-only: 404 (as for an unknown id) when someone else started the job, 403 for a history admin. */
export function getSteps(token: string, jobId: string): Promise<StepsResponse> {
  return request<StepsResponse>(`/v1/chat/${jobId}/steps`, token);
}

export function getHistory(token: string, limit = 50): Promise<HistoryResponse> {
  return request<HistoryResponse>(`/v1/history?limit=${limit}`, token);
}

/** Owner- or admin-only: 404 if none, 403 if not yours. */
export function getConversation(token: string, conversationId: string): Promise<ConversationResponse> {
  return request<ConversationResponse>(`/v1/conversations/${conversationId}`, token);
}

/** scope "mine" (default) is your own runs; "team" needs a learnings-reader role and is 403 otherwise. */
export function listLearnings(
  token: string,
  opts: { scope?: LearningScope; q?: string; verdict?: LearningVerdict | ""; limit?: number } = {},
): Promise<LearningsResponse> {
  const params = new URLSearchParams({ scope: opts.scope ?? "mine", limit: String(opts.limit ?? 50) });
  if (opts.q?.trim()) params.set("q", opts.q.trim());
  if (opts.verdict) params.set("verdict", opts.verdict);
  return request<LearningsResponse>(`/v1/learnings?${params}`, token);
}

/** Admin only (403 otherwise): every held learning, newest first, whoever owns it. */
export function listHeldLearnings(token: string, limit = 100): Promise<HeldLearningsResponse> {
  return request<HeldLearningsResponse>(`/v1/admin/learnings/held?limit=${limit}`, token);
}

/** Admin only: take a learning out of the team list and recall without deleting it. 404 if the run recorded none. */
export function holdLearning(token: string, jobId: string): Promise<LearningHoldResponse> {
  return request<LearningHoldResponse>(`/v1/admin/learnings/${encodeURIComponent(jobId)}/hold`, token, { method: "POST" });
}

/** Admin only: let a held learning back into the team list and recall. 404 if the run recorded none. */
export function releaseLearning(token: string, jobId: string): Promise<LearningHoldResponse> {
  return request<LearningHoldResponse>(`/v1/admin/learnings/${encodeURIComponent(jobId)}/release`, token, { method: "POST" });
}

/** Your own jobs, or anyone's with read_any_history; any other id is 404, exactly like an unknown one. */
export function getChat(token: string, jobId: string): Promise<JobResponse> {
  return request<JobResponse>(`/v1/chat/${jobId}`, token);
}

/** Owner-only: 404 for someone else's job, 403 for a history admin. */
export function cancelJob(token: string, kind: EngagementKind, jobId: string): Promise<JobResponse> {
  const base = kind === "chat" ? "/v1/chat" : "/v1/engagements";
  return request<JobResponse>(`${base}/${jobId}/cancel`, token, { method: "POST" });
}

export function startEngagement(
  token: string,
  ticketKey: string,
  attachmentIds: string[] = [],
  opts: { effort?: Effort } = {},
): Promise<StartResponse> {
  const body: Record<string, string | string[]> = { ticket_key: ticketKey };
  if (attachmentIds.length) body.attachment_ids = attachmentIds;
  if (opts.effort) body.effort = opts.effort;
  return request<StartResponse>("/v1/engagements", token, { method: "POST", body: JSON.stringify(body) });
}

/** 413 over the size limit, 422 for a refused format or an empty file. */
export function uploadFile(token: string, file: File): Promise<UploadResponse> {
  const form = new FormData();
  form.append("file", file);
  return request<UploadResponse>("/v1/uploads", token, { method: "POST", body: form });
}

/** Owner- or role-only (403 otherwise). An empty list just means the run wrote no deliverables. */
export function getFiles(token: string, jobId: string): Promise<FilesResponse> {
  return request<FilesResponse>(`/v1/engagements/${jobId}/files`, token);
}

/** `url` is a SharedFile's own url, which already points at this API. */
export async function getFileText(token: string, url: string, signal?: AbortSignal): Promise<string> {
  return (await send(url, token, { signal })).text();
}

export async function getFileBlob(token: string, url: string): Promise<Blob> {
  return (await send(`${url}${url.includes("?") ? "&" : "?"}download=true`, token)).blob();
}

/**
 * The whole conversation as one zip (Scotri GET /v1/conversations/{id}/bundle): every turn's prompt and
 * answer, each deliverable at its newest version, and a manifest. Owner or history admin (403 otherwise).
 */
export async function getConversationBundle(token: string, conversationId: string): Promise<{ blob: Blob; filename: string }> {
  const res = await send(`/v1/conversations/${encodeURIComponent(conversationId)}/bundle`, token);
  const named = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "");
  return { blob: await res.blob(), filename: named?.[1] ?? `scotri-${conversationId.slice(0, 8)}.zip` };
}

/**
 * A backup of the conversation (GET …/bundle?mode=backup): the readable zip plus everything a delete
 * removes, signed by the server so importConversation can restore it. Owner only (403); 503 when the
 * server has no signing key; 413 when it is too large.
 */
export async function getConversationBackup(token: string, conversationId: string): Promise<{ blob: Blob; filename: string }> {
  const res = await send(`/v1/conversations/${encodeURIComponent(conversationId)}/bundle?mode=backup`, token);
  const named = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "");
  return { blob: await res.blob(), filename: named?.[1] ?? `scotri-${conversationId.slice(0, 8)}-backup.zip` };
}

/**
 * Deletes the conversation on the server with everything tied to it; usage and audit records stay.
 * `keepLearnings` keeps the team-wide learnings its turns recorded; check `delete_keep_learnings` first.
 * Owner only (403); 409 while a turn is still running; 404 once deleted.
 */
export function deleteConversation(
  token: string,
  conversationId: string,
  { keepLearnings = false }: { keepLearnings?: boolean } = {},
): Promise<DeleteConversationResponse> {
  // only sent when asked: a server without the option ignores unknown parameters and would delete them anyway
  const query = keepLearnings ? "?keep_learnings=true" : "";
  return request<DeleteConversationResponse>(`/v1/conversations/${encodeURIComponent(conversationId)}${query}`, token, { method: "DELETE" });
}

/** Restores a backup zip as a new conversation in the caller's own account. 422 for an edited, foreign or non-backup file. */
export function importConversation(token: string, file: File): Promise<ImportConversationResponse> {
  const form = new FormData();
  form.append("file", file);
  return request<ImportConversationResponse>("/v1/conversations/import", token, { method: "POST", body: form });
}

export function getEngagement(token: string, jobId: string): Promise<JobResponse> {
  return request<JobResponse>(`/v1/engagements/${jobId}`, token);
}

/** Owner-only (403 otherwise); 404 if the job isn't in durable history; 409 unless it succeeded. */
export function submitReview(token: string, jobId: string, body: ReviewRequest): Promise<{ ok: true; review: Review }> {
  return request(`/v1/engagements/${jobId}/review`, token, { method: "POST", body: JSON.stringify(body) });
}

export function getReviews(token: string, jobId: string): Promise<ReviewTrailResponse> {
  return request<ReviewTrailResponse>(`/v1/engagements/${jobId}/review`, token);
}

/** Who the caller is and what they may do; 404 on a server older than roles (treat as everything). */
export function getMe(token: string): Promise<Me> {
  return request<Me>("/v1/me", token);
}

/** Developer feature: verdicts assigned to the caller to check. */
export function getAssignedReviews(token: string, limit = 50): Promise<AssignedResponse> {
  return request<AssignedResponse>(`/v1/reviews/assigned?limit=${limit}`, token);
}

/** Developer feature: the caller's own usage over the last `days` days. */
export function getMyUsage(token: string, days = 30): Promise<UsageResponse> {
  return request<UsageResponse>(`/v1/usage?days=${days}`, token);
}

/** The server sends null for a reply or assignee nobody has set; the UI works with empty strings. */
function tidy(item: Feedback): Feedback {
  return {
    ...item,
    response: item.response ?? "",
    assignee: item.assignee ?? "",
    assignee_display: item.assignee_display ?? "",
    history: item.history ?? [],
  };
}

/** Anyone with access. 201 with the item; 422 for a bad field or unknown job_id; 403 for someone else's run. */
export async function sendFeedback(token: string, body: FeedbackRequest): Promise<Feedback> {
  return tidy(await request<Feedback>("/v1/feedback", token, { method: "POST", body: JSON.stringify(body) }));
}

/** `scope: "all"` needs the feedback_all right (403 otherwise); the summary ignores the filters. */
export async function listFeedback(
  token: string,
  opts: { scope: "mine" | "all"; status?: FeedbackStatus | ""; category?: FeedbackCategory | ""; limit?: number },
): Promise<FeedbackList> {
  const q = new URLSearchParams({ scope: opts.scope, limit: String(opts.limit ?? 100) });
  if (opts.status) q.set("status", opts.status);
  if (opts.category) q.set("category", opts.category);
  const list = await request<FeedbackList>(`/v1/feedback?${q}`, token);
  return { ...list, items: list.items.map(tidy) };
}

export async function getFeedback(token: string, feedbackId: string): Promise<Feedback> {
  return tidy(await request<Feedback>(`/v1/feedback/${encodeURIComponent(feedbackId)}`, token));
}

/** Handlers change anything; the sender may only send { status: "withdrawn" } while it is open. */
export async function changeFeedback(token: string, feedbackId: string, body: FeedbackChange): Promise<Feedback> {
  return tidy(
    await request<Feedback>(`/v1/feedback/${encodeURIComponent(feedbackId)}`, token, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );
}

/** Owner only (403 otherwise). Up to 80 characters; an empty title clears the rename and brings the agent's name back. */
export function renameConversation(token: string, conversationId: string, title: string): Promise<RenameResponse> {
  return request<RenameResponse>(`/v1/conversations/${encodeURIComponent(conversationId)}/title`, token, {
    method: "PUT",
    body: JSON.stringify({ title }),
  });
}

/** The same, by any job id of the conversation: for one the server doesn't know as a conversation yet (an older browser-only thread). */
export function renameByJob(token: string, jobId: string, title: string): Promise<RenameResponse> {
  return request<RenameResponse>(`/v1/engagements/${encodeURIComponent(jobId)}/title`, token, {
    method: "PUT",
    body: JSON.stringify({ title }),
  });
}

/** The server answered, but not with an event stream (an older Scotri): the caller should poll instead. */
export class StreamUnsupportedError extends Error {
  constructor() {
    super(`This ${PRODUCT} server does not stream answers`);
    this.name = "StreamUnsupportedError";
  }
}

/** The connection dropped mid-stream (status 0, retryable). `lastId` is the last event received, to resume from. */
export class StreamDroppedError extends ScotriApiError {
  readonly lastId?: string;
  constructor(message: string, lastId?: string) {
    super(0, "transient", message);
    this.lastId = lastId;
    this.name = "StreamDroppedError";
  }
}

export type StreamEvent =
  | { type: "snapshot"; job: JobResponse }
  | { type: "status"; id?: string; status: EngagementStatus; cancelReason: CancelReason | null; terminal: boolean }
  | { type: "step"; id?: string; tool: string; skill: string | null; subagent?: string | null }
  | { type: "subagent"; id?: string; subagent: SubagentActivity }
  | { type: "plan"; id?: string; steps: PlanStep[] }
  | { type: "text"; id?: string; delta: string }
  | { type: "context"; id?: string; context: ContextUsage }
  | { type: "revising"; id?: string }
  | { type: "verifying"; id?: string }
  | { type: "result"; job: JobResponse };

/**
 * Follows one job as Server-Sent Events (GET /v1/chat/{id}/stream). `EventSource` cannot send the bearer
 * header, so this reads the body itself. Resolves with "result" once the finished job has arrived and
 * with "ended" when the connection closes (or reaches its one-hour limit) without one; `lastId` is where
 * to resume. Rejects on a network failure (StreamDroppedError, which keeps `lastId`), a non-2xx answer
 * (401 included) or StreamUnsupportedError.
 */
export async function streamJob(
  token: string | (() => string),
  kind: EngagementKind,
  jobId: string,
  opts: { after?: string; signal?: AbortSignal; onEvent: (event: StreamEvent) => void },
): Promise<{ outcome: "result" | "ended"; lastId?: string }> {
  const path = `/v1/${kind === "chat" ? "chat" : "engagements"}/${jobId}/stream`;
  const res = await send(path, typeof token === "function" ? token() : token, {
    signal: opts.signal,
    headers: { Accept: "text/event-stream", ...(opts.after ? { "Last-Event-ID": opts.after } : {}) },
  });
  if (!res.headers.get("content-type")?.includes("text/event-stream") || !res.body) throw new StreamUnsupportedError();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let lastId = opts.after;
  let outcome: "result" | "ended" = "ended";

  const dispatch = (name: string, raw: string, id?: string): boolean => {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return false; // a malformed event is skipped, not fatal
    }
    if (id) lastId = id;
    switch (name) {
      case "snapshot":
        opts.onEvent({ type: "snapshot", job: data as unknown as JobResponse });
        break;
      case "status":
        opts.onEvent({
          type: "status",
          id,
          status: data.status as EngagementStatus,
          cancelReason: (data.cancel_reason as CancelReason | null) ?? null,
          terminal: data.terminal === true,
        });
        break;
      case "step":
        opts.onEvent({
          type: "step",
          id,
          tool: String(data.tool ?? ""),
          skill: (data.skill as string | null) ?? null,
          subagent: typeof data.subagent === "string" ? data.subagent : null,
        });
        break;
      case "subagent": {
        const subagent = parseSubagent(data);
        if (subagent) opts.onEvent({ type: "subagent", id, subagent });
        break;
      }
      case "plan":
        opts.onEvent({ type: "plan", id, steps: parsePlan(data.steps) });
        break;
      case "context": {
        const context = parseContext(data);
        if (context) opts.onEvent({ type: "context", id, context });
        break;
      }
      case "text":
        opts.onEvent({ type: "text", id, delta: String(data.delta ?? "") });
        break;
      case "revising":
        opts.onEvent({ type: "revising", id });
        break;
      case "verifying":
        opts.onEvent({ type: "verifying", id });
        break;
      case "result":
        opts.onEvent({ type: "result", job: data as unknown as JobResponse });
        return true;
      case "reconnect":
        if (typeof data.after === "string") lastId = data.after;
        break;
    }
    return false;
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      // an event ends at a blank line; lines starting ":" are keep-alives
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        let name = "message";
        let id: string | undefined;
        const data: string[] = [];
        for (const line of block.split(/\r?\n/)) {
          if (line.startsWith(":")) continue;
          const colon = line.indexOf(":");
          const field = colon === -1 ? line : line.slice(0, colon);
          const val = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
          if (field === "event") name = val;
          else if (field === "id") id = val;
          else if (field === "data") data.push(val);
        }
        if (data.length && dispatch(name, data.join("\n"), id)) {
          outcome = "result";
          return { outcome, lastId };
        }
      }
    }
  } catch (err) {
    if (opts.signal?.aborted) return { outcome, lastId };
    throw new StreamDroppedError(err instanceof Error ? err.message : "The connection dropped", lastId);
  } finally {
    void reader.cancel().catch(() => {});
  }
  return { outcome, lastId };
}
