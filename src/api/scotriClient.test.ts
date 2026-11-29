// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChat, startChat, uploadFile } from "./scotriClient";
import { isRetryable, ScotriApiError } from "./types";
import { COOKIE_SESSION, onUnauthorized, setSessionExpiredHandler } from "../auth/sessionExpiry";

const fetchMock = vi.fn();

const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? "not json" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** The error `send` throws for this reply. */
const failure = async (status: number, body?: unknown): Promise<ScotriApiError> => {
  fetchMock.mockResolvedValueOnce(reply(status, body));
  const err = await getChat("tok", "j").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ScotriApiError);
  return err as ScotriApiError;
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("scotriClient request", () => {
  it("sends the bearer token and a JSON content type, and returns the parsed body", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { job_id: "j", status: "running" }));
    await expect(getChat("secret", "j")).resolves.toMatchObject({ job_id: "j" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/v1/chat/j");
    expect(init.headers).toMatchObject({ Authorization: "Bearer secret", "Content-Type": "application/json" });
  });

  it("leaves the content type to the browser for a multipart upload", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { upload_id: "u" }));
    await uploadFile("tok", new File(["x"], "a.txt"));
    const init = fetchMock.mock.calls[0][1];
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.headers).not.toHaveProperty("Content-Type");
  });
});

describe("scotriClient error mapping", () => {
  it("uses the server's category and message", async () => {
    const err = await failure(401, { category: "credential", message: "Token expired" });
    expect(err).toMatchObject({ status: 401, category: "credential", message: "Token expired" });
  });

  it("joins a validation error's detail messages", async () => {
    const err = await failure(422, { detail: [{ msg: "field required" }, { msg: "too long" }] });
    expect(err).toMatchObject({ status: 422, category: "http", message: "field required; too long" });
  });

  it("uses a plain string detail", async () => {
    expect((await failure(404, { detail: "Not Found" })).message).toBe("Not Found");
  });

  it("falls back to the status when the body is not JSON", async () => {
    expect(await failure(502)).toMatchObject({ status: 502, category: "http", message: "Request failed with status 502" });
  });

  it("carries the busy details of a 429 or 503 refusal that names a job", async () => {
    const err = await failure(429, { reason: "user_limit", job_id: "j9", prompt: "hello", message: "busy" });
    expect(err.busy).toEqual({ reason: "user_limit", job_id: "j9", prompt: "hello" });
    const full = await failure(503, { reason: "queue_full", job_id: "j10" });
    expect(full.busy).toEqual({ reason: "queue_full", job_id: "j10", prompt: "" });
  });

  it("has no busy details without a job, or for another reason or status", async () => {
    expect((await failure(429, { reason: "user_limit" })).busy).toBeUndefined();
    expect((await failure(429, { reason: "other", job_id: "j" })).busy).toBeUndefined();
    expect((await failure(500, { reason: "queue_full", job_id: "j" })).busy).toBeUndefined();
  });

  it("maps a network failure to a retryable status 0 error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await getChat("tok", "j").catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 0, category: "transient" });
    expect((err as Error).message).toMatch(/^Could not reach .+ — is the Scotri server running\?$/);
    expect(isRetryable(err)).toBe(true);
  });

  it("passes a caller's own abort through instead of calling it a connection problem", async () => {
    const abort = new AbortController();
    abort.abort();
    const aborted = new DOMException("aborted", "AbortError");
    fetchMock.mockRejectedValueOnce(aborted);
    const { streamJob } = await import("./scotriClient");
    await expect(streamJob("tok", "chat", "j", { signal: abort.signal, onEvent: () => {} })).rejects.toBe(aborted);
  });

  it("marks only network, rate-limit, 5xx, transient and timeout errors as retryable", async () => {
    expect(isRetryable(await failure(429, {}))).toBe(true);
    expect(isRetryable(await failure(503, {}))).toBe(true);
    expect(isRetryable(await failure(403, { category: "timeout" }))).toBe(true);
    expect(isRetryable(await failure(404, {}))).toBe(false);
    expect(isRetryable(await failure(401, { category: "credential" }))).toBe(false);
    expect(isRetryable(new Error("x"))).toBe(false);
  });
});



describe("chatBody / startChat", () => {



  it("POSTs the body to /v1/chat", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { job_id: "j" }));
    await startChat("tok", "hi", { conversationId: "c" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/v1/chat");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ prompt: "hi", conversation_id: "c" });
  });
});

describe("scotriClient session expiry", () => {
  afterEach(() => setSessionExpiredHandler(null));

  it("sends no Authorization header for a cookie session, only the cookie", async () => {
    fetchMock.mockResolvedValueOnce(reply(200, { job_id: "j" }));
    await getChat(COOKIE_SESSION, "j");
    const init = fetchMock.mock.calls[0][1];
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(init.credentials).toBe("same-origin");
  });

  it("retries the call once after the session handler reports a new sign-in", async () => {
    const handler = vi.fn().mockResolvedValue(true);
    setSessionExpiredHandler(handler);
    fetchMock
      .mockResolvedValueOnce(reply(401, { message: "expired", reason: "session_expired" }))
      .mockResolvedValueOnce(reply(200, { job_id: "j" }));
    await expect(getChat(COOKIE_SESSION, "j")).resolves.toMatchObject({ job_id: "j" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries only once: a second session 401 is the caller's error", async () => {
    setSessionExpiredHandler(vi.fn().mockResolvedValue(true));
    fetchMock.mockResolvedValue(reply(401, { message: "gone", reason: "session_revoked" }));
    await expect(getChat(COOKIE_SESSION, "j")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry when nobody signs in again", async () => {
    setSessionExpiredHandler(vi.fn().mockResolvedValue(false));
    fetchMock.mockResolvedValueOnce(reply(401, { message: "expired", reason: "session_missing" }));
    await expect(getChat(COOKIE_SESSION, "j")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves a 401 that is not about the session alone, and tells the unauthorized listeners", async () => {
    const handler = vi.fn().mockResolvedValue(true);
    setSessionExpiredHandler(handler);
    const heard = vi.fn();
    const off = onUnauthorized(heard);
    fetchMock.mockResolvedValueOnce(reply(401, { message: "no", reason: "invalid_credentials" }));
    await expect(getChat(COOKIE_SESSION, "j")).rejects.toMatchObject({ status: 401 });
    off();
    expect(handler).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalledWith("invalid_credentials");
  });

  it("makes concurrent failures wait on one sign-in", async () => {
    let finish: (v: boolean) => void = () => {};
    const handler = vi.fn(() => new Promise<boolean>((r) => (finish = r)));
    setSessionExpiredHandler(handler);
    fetchMock.mockReset();
    fetchMock
      .mockResolvedValueOnce(reply(401, { message: "x", reason: "session_expired" }))
      .mockResolvedValueOnce(reply(401, { message: "x", reason: "session_expired" }))
      .mockImplementation(async () => reply(200, { job_id: "j" }));
    const both = Promise.all([getChat(COOKIE_SESSION, "a"), getChat(COOKIE_SESSION, "b")]);
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    finish(true);
    await expect(both).resolves.toHaveLength(2);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});


