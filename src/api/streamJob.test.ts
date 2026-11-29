// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScotriApiError } from "./types";
import { StreamDroppedError, streamJob, StreamUnsupportedError, type StreamEvent } from "./scotriClient";

const enc = new TextEncoder();

/** A Response whose body arrives in the given chunks, as a network would deliver it. */
const sse = (chunks: string[], contentType = "text/event-stream") =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const chunk of chunks) c.enqueue(enc.encode(chunk));
        c.close();
      },
    }),
    { status: 200, headers: { "content-type": contentType } },
  );

const job = { job_id: "j", status: "succeeded", result: "done", error: null };
const ev = (name: string, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ""}event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

afterEach(() => vi.unstubAllGlobals());

async function run(response: Response, after?: string) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  const events: StreamEvent[] = [];
  const res = await streamJob("tok", "chat", "j", { after, onEvent: (e) => events.push(e) });
  return { res, events, fetchMock };
}

describe("streamJob", () => {
  it("reads every event type and resolves when the result arrives", async () => {
    const { res, events } = await run(
      sse([
        ev("snapshot", { ...job, status: "queued" }),
        ev("status", { status: "running", cancel_reason: null, terminal: false }, "1-0"),
        ev("step", { tool: "Skill", skill: "jira-intake" }, "1-1"),
        ev("text", { delta: "Hello\n" }, "1-2"),
        ev("revising", {}, "1-3"),
        ev("verifying", {}, "1-4"),
        ev("result", job),
      ]),
    );
    expect(res).toEqual({ outcome: "result", lastId: "1-4" });
    expect(events.map((e) => e.type)).toEqual(["snapshot", "status", "step", "text", "revising", "verifying", "result"]);
    expect(events[3]).toMatchObject({ type: "text", delta: "Hello\n" });
  });

  it("reads a subagent event and a step's helper, skipping a subagent entry with no agent", async () => {
    const helper = { call_id: "c1", agent: "scotri-scout", label: "Scout", status: "running", work: [], files: [] };
    const { events } = await run(
      sse([
        ev("subagent", helper, "5-0"),
        ev("subagent", { status: "running" }, "5-1"),
        ev("step", { tool: "Bash", skill: null, subagent: "c1" }, "5-2"),
        ev("result", job),
      ]),
    );
    expect(events.map((e) => e.type)).toEqual(["subagent", "step", "result"]);
    expect(events[0]).toMatchObject({ type: "subagent", subagent: { call_id: "c1", agent: "scotri-scout", status: "running" } });
    expect(events[1]).toMatchObject({ type: "step", subagent: "c1" });
  });

  it("handles an event split across chunks, CRLF line ends and keep-alives", async () => {
    const whole = ev("text", { delta: "a" }, "9-0").replace(/\n/g, "\r\n");
    const { events } = await run(sse([": keep-alive\n\n", whole.slice(0, 12), whole.slice(12), ev("result", job)]));
    expect(events.map((e) => e.type)).toEqual(["text", "result"]);
  });

  it("reads a context event as a whole value, ignoring a malformed one", async () => {
    const context = { tokens: 61_000, max_tokens: 200_000, percent: 30.5, categories: [{ name: "Messages", tokens: 40_000, kind: "used" }] };
    const { events } = await run(
      sse([ev("context", { type: "context", ...context }, "3-0"), ev("context", { oops: true }, "3-1"), ev("result", job)]),
    );
    expect(events.map((e) => e.type)).toEqual(["context", "result"]);
    expect(events[0]).toEqual({ type: "context", id: "3-0", context });
  });

  it("reads a plan event's steps, dropping anything that isn't a step", async () => {
    const steps = [
      { content: "Read the ticket", status: "completed" },
      { content: "Trace the gold table", status: "in_progress" },
      { content: "", status: "pending" },
      { content: "Run the tests", status: "odd" },
      "nope",
    ];
    const { events } = await run(sse([ev("plan", { steps }, "2-0"), ev("result", job)]));
    expect(events[0]).toEqual({
      type: "plan",
      id: "2-0",
      steps: [
        { content: "Read the ticket", status: "completed" },
        { content: "Trace the gold table", status: "in_progress" },
        { content: "Run the tests", status: "pending" },
      ],
    });
  });

  it("skips a malformed event instead of failing", async () => {
    const { events } = await run(sse(["event: text\ndata: {oops\n\n", ev("result", job)]));
    expect(events.map((e) => e.type)).toEqual(["result"]);
  });

  it("reports where to resume when the connection closes without a result", async () => {
    const { res } = await run(sse([ev("text", { delta: "a" }, "5-0"), ev("reconnect", { after: "5-0" })]));
    expect(res).toEqual({ outcome: "ended", lastId: "5-0" });
  });

  it("asks to resume with Last-Event-ID and the bearer token", async () => {
    const { fetchMock } = await run(sse([ev("result", job)]), "5-0");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.headers).toMatchObject({ "Last-Event-ID": "5-0", Authorization: "Bearer tok", Accept: "text/event-stream" });
  });

  it("rejects with StreamUnsupportedError when the server answers with something else", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { headers: { "content-type": "application/json" } })));
    await expect(streamJob("t", "chat", "j", { onEvent: () => {} })).rejects.toBeInstanceOf(StreamUnsupportedError);
  });

  it("rejects with the API error on 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 401 })));
    await expect(streamJob("t", "chat", "j", { onEvent: () => {} })).rejects.toMatchObject({ status: 401 });
  });

  it("turns a dropped connection into a retryable error", async () => {
    // the event is read first, then the connection fails (error() in start would discard the queued chunk)
    let pulls = 0;
    const body = new ReadableStream({
      pull(c) {
        if (pulls++ === 0) c.enqueue(enc.encode(ev("text", { delta: "a" }, "1-0")));
        else c.error(new Error("network down"));
      },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, { headers: { "content-type": "text/event-stream" } })));
    const err = await streamJob("t", "chat", "j", { onEvent: () => {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    // it keeps the last event received, so the reconnect resumes there instead of replaying from the start
    expect(err).toBeInstanceOf(StreamDroppedError);
    expect(err).toMatchObject({ status: 0, lastId: "1-0" });
    expect((err as ScotriApiError).status).toBe(0);
  });

  it("uses the engagements path for ticket turns", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sse([ev("result", job)]));
    vi.stubGlobal("fetch", fetchMock);
    await streamJob("t", "engagement", "abc", { onEvent: () => {} });
    expect(fetchMock.mock.calls[0][0]).toBe("/v1/engagements/abc/stream");
  });
});
