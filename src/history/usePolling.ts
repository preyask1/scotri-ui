// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef } from "react";
import { getChat, getEngagement, StreamDroppedError, streamJob, StreamUnsupportedError, type StreamEvent } from "../api/scotriClient";
import type { EngagementKind, JobResponse, PlanStep } from "../api/types";
import { isRetryable, isTerminalStatus, ScotriApiError } from "../api/types";
import { playCue } from "../audio/scotriSound";
import { parseContext } from "../contextUsage";
import { parsePlan } from "../runPlan";
import { parseSubagents, parseUsage } from "../subagents";
import { liveRuns, stepLabel } from "./liveRuns";
import type { Conversation, Turn } from "./useHistoryStore";
import { serverMillis } from "./useServerHistory";
import { PRODUCT } from "../brand";

const POLL_INTERVAL_MS = 1500;
const MAX_BACKOFF_MS = 15000;

// any status but queued or running: one the server adds later must not be polled forever
const isTerminal = isTerminalStatus;

/**
 * Polls one job until it reaches a terminal status, calling onUpdate with each response.
 * Backs off on transient/timeout errors (the query-governor can return 503 under load)
 * instead of treating them as a hard failure. `getToken` is read on every request, so a renewed
 * token is picked up without restarting the loop.
 */
function pollJob(
  getToken: () => string,
  kind: EngagementKind,
  jobId: string,
  onUpdate: (job: JobResponse) => void,
  onError: (err: unknown) => void,
  signal: { cancelled: boolean },
) {
  let delay = POLL_INTERVAL_MS;

  const tick = async () => {
    if (signal.cancelled) return;
    try {
      const job = kind === "chat" ? await getChat(getToken(), jobId) : await getEngagement(getToken(), jobId);
      if (signal.cancelled) return;
      onUpdate(job);
      delay = POLL_INTERVAL_MS;
      if (isTerminal(job.status)) return;
    } catch (err) {
      if (isRetryable(err)) {
        delay = Math.min(delay * 2, MAX_BACKOFF_MS);
      } else {
        onError(err);
        return;
      }
    }
    if (!signal.cancelled) {
      setTimeout(tick, delay);
    }
  };

  setTimeout(tick, delay);
}

const STREAM_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];

type Patch = Partial<Turn> & { title?: string | null };

/** The turn fields a job (a poll's answer, a stream's snapshot or result) fills in. */
const jobPatch = (job: JobResponse): Patch => {
  const startedAt = serverMillis(job.progress?.started_at);
  return {
    status: job.status,
    result: job.result,
    error: job.error,
    progress: job.progress ?? null,
    progressReceivedAt: Date.now(),
    cancelReason: job.cancel_reason ?? null,
    queue: job.queue ?? null,
    title: job.title ?? undefined,
    ...(job.checks !== undefined ? { checks: job.checks } : {}),
    // a job with no context yet (null) must not wipe the last one a stream event brought
    ...(job.context ? { context: parseContext(job.context) } : {}),
    // subagent calls and (admins only) the priced usage, kept on the turn once it ends
    ...(job.subagents !== undefined ? { subagents: parseSubagents(job.subagents) } : {}),
    ...(job.usage !== undefined ? { usage: parseUsage(job.usage) } : {}),
    // the server's clock for a turn sent here, which branch order uses; absent while queued
    ...(startedAt !== undefined ? { serverStartedAt: startedAt } : {}),
  };
};


/** The run's step list as a patch, to keep on the turn once the live preview is dropped; nothing when it wrote none. */
function keptPlan(jobId: string): { plan?: PlanStep[] } {
  const plan = liveRuns.planOf(jobId);
  return plan.length ? { plan } : {};
}

/**
 * Follows one job over its event stream: the answer as it is written, the steps, the queue place.
 * Polling is the fallback when the stream cannot be opened (an older server), keeps failing (a few
 * reconnects with backoff, resuming from the last event) or ends without the finished job.
 * Only `result` ends a stream with an answer: streamed text is a preview that it replaces.
 * `getToken` is read for each connection and poll, so a renewed token is used on the next one.
 */
function followJob(
  getToken: () => string,
  kind: EngagementKind,
  jobId: string,
  onUpdate: (patch: Patch) => void,
  onError: (err: unknown) => void,
  signal: { cancelled: boolean },
) {
  const abort = new AbortController();
  const stop = setInterval(() => {
    if (signal.cancelled) {
      abort.abort();
      clearInterval(stop);
    }
  }, 500);

  const poll = () => {
    clearInterval(stop);
    // polling has no step list: the one the stream gave so far stays on the turn
    const plan = keptPlan(jobId);
    liveRuns.clear(jobId);
    if (signal.cancelled) return;
    pollJob(getToken, kind, jobId, (job) => onUpdate({ ...jobPatch(job), ...plan }), onError, signal);
  };

  // Where the next connection resumes from (the last event id seen), where the current one started,
  // and drops in a row since the last event.
  let after: string | undefined;
  let from: string | undefined;
  let failures = 0;
  let revisingCued = false;

  const onEvent = (event: StreamEvent) => {
    if (signal.cancelled) return;
    failures = 0;
    liveRuns.setReconnecting(jobId, false);
    if ("id" in event && event.id) after = event.id;
    switch (event.type) {
      case "snapshot":
        // a connection with no `after` replays every event from the start: drop the preview it would duplicate
        if (!from) liveRuns.clear(jobId);
        // the step list so far, for a client that joined late; replayed `plan` events then bring it up to date
        if (event.job.plan?.length) liveRuns.setPlan(jobId, parsePlan(event.job.plan));
        if (event.job.subagents?.length) liveRuns.setSubagents(jobId, parseSubagents(event.job.subagents));
        onUpdate(jobPatch(event.job));
        break;
      case "status":
        // a terminal status is followed at once by `result`, which carries the answer: wait for it
        if (!event.terminal) onUpdate({ status: event.status, cancelReason: event.cancelReason });
        break;
      case "step": {
        // a helper's own call reads as the helper's: "Scout: Running a command"
        const helper = liveRuns.subagentLabel(jobId, event.subagent ?? null);
        const label = stepLabel(event.tool, event.skill);
        liveRuns.setStep(jobId, helper ? `${helper}: ${label}` : label);
        playCue("step"); // debounced in scotriSound; plays only in "All sounds"
        // a step is activity: without this the stall warning keeps counting from the last snapshot
        onUpdate({ activityAt: Date.now() });
        break;
      }
      case "subagent":
        liveRuns.setSubagent(jobId, event.subagent);
        // a helper starting, working or finishing is activity: it must not read as a stalled run
        onUpdate({ activityAt: Date.now() });
        break;
      case "plan":
        liveRuns.setPlan(jobId, event.steps);
        onUpdate({ activityAt: Date.now() });
        break;
      case "context":
        // each event is the whole current value: replace, never add up
        onUpdate({ context: event.context });
        break;
      case "text":
        liveRuns.appendText(jobId, event.delta);
        break;
      case "verifying":
        liveRuns.setVerifying(jobId);
        // the second opinion is one quiet model call: it must not read as a stalled run
        onUpdate({ activityAt: Date.now() });
        break;
      case "revising":
        liveRuns.revise(jobId);
        // the text is dropped, so the stage view comes back: count idle time from now, not from the last
        // tool call before the agent spent minutes writing the answer being replaced
        onUpdate({ activityAt: Date.now() });
        // once per run: a reconnect that replays from the start must not check the figures twice
        if (!revisingCued) {
          revisingCued = true;
          playCue("revising");
        }
        break;
      case "result": {
        // the checklist stays on the finished turn: the stream is the only place it comes from
        const plan = keptPlan(jobId);
        liveRuns.clear(jobId);
        onUpdate({ ...jobPatch(event.job), ...plan });
        break;
      }
    }
  };

  const run = async () => {
    for (;;) {
      if (signal.cancelled) return void clearInterval(stop);
      try {
        from = after;
        const { outcome, lastId } = await streamJob(getToken, kind, jobId, { after: from, signal: abort.signal, onEvent });
        if (signal.cancelled) return void clearInterval(stop);
        if (outcome === "result") return void clearInterval(stop);
        // closed without the finished job: the hour limit (resume) or a server that hung up
        if (lastId && lastId !== from) {
          after = lastId;
          continue;
        }
        return poll();
      } catch (err) {
        if (signal.cancelled) return void clearInterval(stop);
        if (err instanceof ScotriApiError && err.status === 401) {
          clearInterval(stop);
          liveRuns.clear(jobId);
          return onError(err);
        }
        if (err instanceof StreamUnsupportedError || (err instanceof ScotriApiError && err.status !== 0 && !isRetryable(err))) {
          return poll();
        }
        // resume from the last event received, so the reconnect doesn't replay (and duplicate) the text so far
        if (err instanceof StreamDroppedError && err.lastId) after = err.lastId;
        if (failures >= STREAM_BACKOFF_MS.length) return poll();
        liveRuns.setReconnecting(jobId, true);
        await new Promise((r) => setTimeout(r, STREAM_BACKOFF_MS[failures++]));
      }
    }
  };
  void run();
}

/**
 * Starts (at most once) a follow loop (stream, else poll) for every turn, across every conversation, still in a
 * non-terminal status. Each job's poll loop is only ever cancelled when the whole hook unmounts,
 * or the job itself reaches a terminal state — NOT on every unrelated history update, since
 * `conversations` (and thus this effect's dependency) changes on every poll tick as results come in.
 */
export function usePendingPolls(
  token: string,
  conversations: Conversation[],
  onUpdate: (conversationId: string, jobId: string, patch: Partial<Turn> & { title?: string | null }) => void,
) {
  const inFlight = useRef(new Map<string, { cancelled: boolean }>());
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  // Loops read the current token through this, not the one they started with (it can change).
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const getToken = useRef(() => tokenRef.current).current;

  const pending: { conversationId: string; turn: Turn }[] = [];
  for (const conversation of conversations) {
    for (const turn of conversation.turns) {
      if (turn.status === "queued" || turn.status === "running") {
        pending.push({ conversationId: conversation.id, turn });
      }
    }
  }
  const pendingKey = pending.map(({ turn }) => `${turn.jobId}:${turn.kind}`).join(",");

  useEffect(() => {
    if (!token) return;

    for (const { conversationId, turn } of pending) {
      if (inFlight.current.has(turn.jobId)) continue;
      const signal = { cancelled: false };
      inFlight.current.set(turn.jobId, signal);

      followJob(
        getToken,
        turn.kind,
        turn.jobId,
        (patch) => {
          onUpdateRef.current(conversationId, turn.jobId, patch);
          if (patch.status && isTerminal(patch.status)) {
            inFlight.current.delete(turn.jobId);
          }
        },
        (err) => {
          inFlight.current.delete(turn.jobId);
          if (err instanceof ScotriApiError && err.status === 401) {
            // leave the turn running — it resumes following once a valid token is set
            return;
          }
          // a job that isn't yours reads exactly like an unknown one: not available, not an error to retry
          const message =
            err instanceof ScotriApiError && err.status === 404
              ? `This answer isn't available: ${PRODUCT} no longer has it, or it was started by someone else.`
              : err instanceof Error
                ? err.message
                : "Unknown error while polling";
          onUpdateRef.current(conversationId, turn.jobId, { status: "failed", error: message });
        },
        signal,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey, token]);

  useEffect(() => {
    const map = inFlight.current;
    return () => {
      for (const signal of map.values()) signal.cancelled = true;
      map.clear();
    };
  }, []);
}
