// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ScotriApiError } from "./types";
import { streamJob, type StreamEvent } from "./scotriClient";

/**
 * Contract check for GET /v1/chat/{id}/stream against a running Scotri API (docs/api.md in the Scotri repo).
 * It only reads a job that has already finished, so it costs no model credit. Skipped unless set:
 *
 *   SCOTRI_CONTRACT_URL=http://127.0.0.1:8101 SCOTRI_CONTRACT_TOKEN=... SCOTRI_CONTRACT_JOB=<a finished job id> npm test
 */
const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
const proc = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process;
const read = (name: string) => proc?.env[name] ?? env[name];
const get = read;

const URL_ = get("SCOTRI_CONTRACT_URL");
const TOKEN = get("SCOTRI_CONTRACT_TOKEN") ?? "";
const JOB = get("SCOTRI_CONTRACT_JOB") ?? "";

describe.skipIf(!URL_ || !JOB)("stream contract (live API)", () => {
  const realFetch = globalThis.fetch;
  beforeAll(() => {
    // the client talks to its own origin; point it at the API under test
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) => realFetch(`${URL_}${input}`, init));
  });
  afterEach(() => undefined);

  const follow = async (kind: "chat" | "engagement", id: string, after?: string, token = TOKEN) => {
    const events: StreamEvent[] = [];
    const res = await streamJob(token, kind, id, { after, onEvent: (e) => events.push(e) });
    return { res, events };
  };

  it("sends the finished job as a snapshot, then the result, then ends", async () => {
    const { res, events } = await follow("chat", JOB);
    expect(res.outcome).toBe("result");
    expect(events.map((e) => e.type)).toEqual(["snapshot", "result"]);
    for (const e of events) {
      if (e.type !== "snapshot" && e.type !== "result") continue;
      expect(e.job.job_id).toBe(JOB);
      expect(["succeeded", "failed", "cancelled", "incomplete"]).toContain(e.job.status);
      expect(e.job.result === null || typeof e.job.result === "string").toBe(true);
    }
  });

  it("gives the same answer as polling the job", async () => {
    const res = await realFetch(`${URL_}/v1/chat/${JOB}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    // Known gap: polling reads only the live job store (24 h), the stream also reads durable history, so a
    // job older than that streams but 404s here. Only compare when the poll can see the job.
    if (res.status === 404) {
      const { events } = await follow("chat", JOB);
      expect(events.at(-1)?.type).toBe("result");
      return;
    }
    const polled = (await res.json()) as { status: string; result: string | null };
    const { events } = await follow("chat", JOB);
    const result = events.find((e) => e.type === "result");
    expect(result && result.type === "result" && result.job.result).toBe(polled.result);
    expect(result && result.type === "result" && result.job.status).toBe(polled.status);
  });

  it("follows the same job on the engagements path", async () => {
    const { events } = await follow("engagement", JOB);
    expect(events.at(-1)?.type).toBe("result");
  });

  it("accepts a resume point for a finished job", async () => {
    const { res } = await follow("chat", JOB, "0-0");
    expect(res.outcome).toBe("result");
  });

  it("answers 404 for a job that does not exist", async () => {
    await expect(follow("chat", "no-such-job")).rejects.toMatchObject({ status: 404 });
  });

  it("answers 401 without a valid token", async () => {
    const err = await follow("chat", JOB, undefined, "not-a-token").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    expect((err as ScotriApiError).status).toBe(401);
  });

  it("is served as an event stream that proxies must not buffer", async () => {
    const res = await realFetch(`${URL_}/v1/chat/${JOB}/stream`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-cache");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    await res.body?.cancel();
  });
});
