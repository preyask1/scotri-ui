// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScotriApiError, type HistoryEngagement } from "../api/types";

vi.mock("../api/scotriClient", async (orig) => {
  const actual = await orig<typeof import("../api/scotriClient")>();
  return { ...actual, getHistory: vi.fn() };
});

import { getHistory } from "../api/scotriClient";
import { useServerHistory } from "./useServerHistory";

const history = vi.mocked(getHistory);
const run = (jobId: string): HistoryEngagement => ({
  job_id: jobId,
  conversation_id: null,
  prompt: "q",
  status: "succeeded",
  created_at: 1_700_000_000_000,
  review_outcome: "unreviewed",
  verdict: null,
  reviewable: false,
});
const reply = (...ids: string[]) => ({ subject: "me", count: ids.length, engagements: ids.map(run) });

beforeEach(() => {
  vi.useFakeTimers();
  history.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useServerHistory", () => {
  it("loads the history for a token", async () => {
    history.mockResolvedValue(reply("a", "b"));
    const { result } = renderHook(() => useServerHistory("tok"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current.engagements.map((e) => e.job_id)).toEqual(["a", "b"]);
    expect(history).toHaveBeenCalledWith("tok", 50);
  });

  it("does nothing without a token", async () => {
    const { result } = renderHook(() => useServerHistory("  "));
    await act(() => vi.advanceTimersByTimeAsync(60000));
    expect(history).not.toHaveBeenCalled();
    expect(result.current.engagements).toEqual([]);
  });

  it("refreshes every 30 s and on demand", async () => {
    history.mockResolvedValue(reply("a"));
    const { result } = renderHook(() => useServerHistory("tok"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(history).toHaveBeenCalledTimes(2);
    act(() => result.current.refresh());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(history).toHaveBeenCalledTimes(3);
  });

  it("keeps the last good list when a refresh fails, and retries slowly after a non-retryable error", async () => {
    history.mockResolvedValueOnce(reply("a")).mockRejectedValue(new ScotriApiError(403, "http", "forbidden"));
    const { result } = renderHook(() => useServerHistory("tok"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(history).toHaveBeenCalledTimes(2);
    expect(result.current.engagements.map((e) => e.job_id)).toEqual(["a"]);
    await act(() => vi.advanceTimersByTimeAsync((5 * 60 * 1000) - 1000));
    expect(history).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(history).toHaveBeenCalledTimes(3);
  });

  it("stops on a 401 until the token changes", async () => {
    history.mockRejectedValue(new ScotriApiError(401, "http", "expired"));
    const { rerender } = renderHook((p: { token: string }) => useServerHistory(p.token), { initialProps: { token: "old" } });
    await act(() => vi.advanceTimersByTimeAsync(0));
    await act(() => vi.advanceTimersByTimeAsync(10 * 60 * 1000));
    expect(history).toHaveBeenCalledTimes(1);
    history.mockResolvedValue(reply("a"));
    rerender({ token: "new" });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(history).toHaveBeenLastCalledWith("new", 50);
  });

  it("stops refreshing after unmount", async () => {
    history.mockResolvedValue(reply("a"));
    const { unmount } = renderHook(() => useServerHistory("tok"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    unmount();
    await act(() => vi.advanceTimersByTimeAsync(120000));
    expect(history).toHaveBeenCalledTimes(1);
  });
});
