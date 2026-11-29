// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScotriApiError, type JobResponse } from "../api/types";

vi.mock("../api/scotriClient", async (orig) => {
  const actual = await orig<typeof import("../api/scotriClient")>();
  return { ...actual, streamJob: vi.fn(), getChat: vi.fn(), getEngagement: vi.fn() };
});

import { getChat, getEngagement, StreamUnsupportedError, streamJob } from "../api/scotriClient";
import { liveRuns } from "./liveRuns";
import { usePendingPolls } from "./usePolling";
import type { Conversation, Turn } from "./useHistoryStore";

const stream = vi.mocked(streamJob);
const chat = vi.mocked(getChat);
const engagement = vi.mocked(getEngagement);

const turn = (jobId: string, status: Turn["status"], kind: Turn["kind"] = "chat"): Turn => ({
  jobId,
  kind,
  input: "q",
  status,
  result: null,
  error: null,
  createdAt: 1,
});
const conv = (id: string, ...turns: Turn[]): Conversation => ({ id, turns, updatedAt: 1 });
const job = (jobId: string, status: JobResponse["status"], result: string | null = null): JobResponse => ({ job_id: jobId, status, result, error: null });

type Props = { token: string; conversations: Conversation[] };

const mount = (initial: Props) => {
  const onUpdate = vi.fn();
  const view = renderHook((p: Props) => usePendingPolls(p.token, p.conversations, onUpdate), { initialProps: initial });
  return { ...view, onUpdate };
};

beforeEach(() => {
  vi.useFakeTimers();
  stream.mockReset();
  chat.mockReset();
  engagement.mockReset();
  // an older server: no stream, so following falls back to polling
  stream.mockRejectedValue(new StreamUnsupportedError());
});
afterEach(() => {
  liveRuns.clear("a");
  liveRuns.clear("b");
  vi.useRealTimers();
});

describe("usePendingPolls", () => {
  it("polls a running turn and reports its result to the right conversation", async () => {
    chat.mockResolvedValueOnce(job("a", "running")).mockResolvedValueOnce(job("a", "succeeded", "done"));
    const { onUpdate } = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(1500 + 1500 + 1500));
    expect(onUpdate).toHaveBeenCalledWith("c1", "a", expect.objectContaining({ status: "running" }));
    expect(onUpdate).toHaveBeenLastCalledWith("c1", "a", expect.objectContaining({ status: "succeeded", result: "done" }));
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it("does not follow finished turns, and does nothing without a token", async () => {
    mount({ token: "tok", conversations: [conv("c1", turn("a", "succeeded"), turn("b", "failed"))] });
    mount({ token: "", conversations: [conv("c2", turn("c", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(stream).not.toHaveBeenCalled();
    expect(chat).not.toHaveBeenCalled();
  });

  it("follows a ticket turn through the engagement endpoint", async () => {
    engagement.mockResolvedValue(job("a", "succeeded", "ok"));
    const { onUpdate } = mount({ token: "tok", conversations: [conv("c1", turn("a", "queued", "engagement"))] });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(engagement).toHaveBeenCalledWith("tok", "a");
    expect(onUpdate).toHaveBeenCalledWith("c1", "a", expect.objectContaining({ status: "succeeded" }));
  });

  it("starts a job's loop once, however often the conversations change", async () => {
    chat.mockResolvedValue(job("a", "running"));
    const view = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    for (let i = 0; i < 5; i++) {
      view.rerender({ token: "tok", conversations: [conv("c1", { ...turn("a", "running"), result: `partial ${i}` })] });
    }
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(stream).toHaveBeenCalledTimes(1);
    expect(chat).toHaveBeenCalledTimes(1);
  });

  it("starts following a turn that appears later", async () => {
    chat.mockResolvedValue(job("b", "succeeded", "ok"));
    const view = mount({ token: "tok", conversations: [conv("c1", turn("a", "succeeded"))] });
    view.rerender({ token: "tok", conversations: [conv("c1", turn("a", "succeeded"), turn("b", "queued"))] });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(view.onUpdate).toHaveBeenCalledWith("c1", "b", expect.objectContaining({ status: "succeeded" }));
  });

  it("survives a dropped connection and resumes polling at the next tick", async () => {
    chat
      .mockRejectedValueOnce(new ScotriApiError(0, "transient", "Could not reach"))
      .mockResolvedValueOnce(job("a", "succeeded", "back"));
    const { onUpdate } = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(1500)); // first poll fails
    expect(onUpdate).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(3000)); // backoff, then the retry works
    expect(onUpdate).toHaveBeenLastCalledWith("c1", "a", expect.objectContaining({ status: "succeeded", result: "back" }));
  });

  it("polls with the token the user has now, not the one it started with", async () => {
    chat.mockResolvedValue(job("a", "running"));
    const view = mount({ token: "old", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    view.rerender({ token: "renewed", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(chat.mock.calls.map((c) => c[0])).toEqual(["old", "renewed"]);
  });

  it("on a 401 leaves the turn running", async () => {
    chat.mockRejectedValue(new ScotriApiError(401, "credential", "expired"));
    const { onUpdate } = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("marks a turn the server no longer has (404) as failed, in words a person can act on", async () => {
    chat.mockRejectedValue(new ScotriApiError(404, "not_found", "x"));
    const { onUpdate } = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(onUpdate).toHaveBeenCalledWith("c1", "a", {
      status: "failed",
      error: expect.stringContaining("isn't available"),
    });
  });

  it("stops every loop when it unmounts", async () => {
    chat.mockResolvedValue(job("a", "running"));
    const view = mount({ token: "tok", conversations: [conv("c1", turn("a", "running"))] });
    await act(() => vi.advanceTimersByTimeAsync(1500));
    view.unmount();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(chat).toHaveBeenCalledTimes(1);
  });
});
