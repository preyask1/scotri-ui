// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistoryStore, type Conversation, type Turn } from "./useHistoryStore";

const KEY = (account: string) => `scotri.conversations:${account}`;
const turn = (jobId: string): Turn => ({ jobId, kind: "chat", input: "q", status: "running", result: null, error: null, createdAt: 1 });
const stored = (account: string): Conversation[] => JSON.parse(localStorage.getItem(KEY(account)) ?? "[]");

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useHistoryStore", () => {
  it("loads the account's saved conversations", () => {
    localStorage.setItem(KEY("alice"), JSON.stringify([{ id: "c1", turns: [turn("a")], updatedAt: 5 }]));
    const { result } = renderHook(() => useHistoryStore("alice"));
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c1"]);
  });

  it("starts empty, and saves nothing, with no account", () => {
    const { result } = renderHook(() => useHistoryStore(""));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current.conversations).toHaveLength(1);
    expect(localStorage.length).toBe(0);
  });

  it("creates a conversation on the first turn and moves a touched one to the top", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => result.current.addTurn("c2", turn("b")));
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2", "c1"]);
    act(() => result.current.addTurn("c1", turn("c")));
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(result.current.conversations[0].turns.map((t) => t.jobId)).toEqual(["a", "c"]);
  });

  it("debounces saves: nothing is written until a second has passed, then one write", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    for (let i = 0; i < 20; i++) act(() => result.current.updateTurn("c1", "a", { result: `chunk ${i}` }));
    act(() => void vi.advanceTimersByTime(999));
    expect(stored("alice")).toEqual([]);
    act(() => void vi.advanceTimersByTime(1));
    expect(stored("alice")[0].turns[0].result).toBe("chunk 19");
    expect(setItem.mock.calls.filter(([k]) => k === KEY("alice"))).toHaveLength(1);
  });

  it("writes what is unsaved when the page is hidden, and when it unmounts", () => {
    const { result, unmount } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    window.dispatchEvent(new Event("pagehide"));
    expect(stored("alice")).toHaveLength(1);
    act(() => result.current.addTurn("c2", turn("b")));
    unmount();
    expect(stored("alice")).toHaveLength(2);
  });

  it("keeps each account's history apart when the account changes", () => {
    localStorage.setItem(KEY("bob"), JSON.stringify([{ id: "b1", turns: [turn("x")], updatedAt: 1 }]));
    const { result, rerender } = renderHook(({ id }) => useHistoryStore(id), { initialProps: { id: "alice" } });
    act(() => result.current.addTurn("a1", turn("a")));
    rerender({ id: "bob" });
    expect(result.current.conversations.map((c) => c.id)).toEqual(["b1"]);
    act(() => void vi.advanceTimersByTime(1000));
    expect(stored("alice").map((c) => c.id)).toEqual(["a1"]); // not lost, not mixed into bob's
    expect(stored("bob").map((c) => c.id)).toEqual(["b1"]);
  });

  it("shrinks what it saves when the browser's quota is full, instead of losing the update", () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === KEY("alice") && (JSON.parse(v) as unknown[]).length > 2) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    });
    const { result } = renderHook(() => useHistoryStore("alice"));
    for (let i = 0; i < 6; i++) act(() => result.current.addTurn(`c${i}`, turn(`j${i}`)));
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current.conversations).toHaveLength(6); // memory keeps everything
    expect(stored("alice").length).toBeGreaterThan(0);
    expect(stored("alice").length).toBeLessThanOrEqual(2);
  });

  it("does not store live progress or queue place", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() =>
      result.current.updateTurn("c1", "a", {
        progress: { phase: "x" } as never,
        progressReceivedAt: 5,
        activityAt: 6,
        queue: { position: 2 } as never,
        serverStartedAt: 7,
      }),
    );
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current.conversations[0].turns[0].progress).toBeTruthy(); // still live in memory
    const saved = stored("alice")[0].turns[0] as unknown as Record<string, unknown>;
    expect(saved).not.toHaveProperty("progress");
    expect(saved).not.toHaveProperty("queue");
    expect(saved).not.toHaveProperty("progressReceivedAt");
    expect(saved).not.toHaveProperty("activityAt");
    expect(saved.serverStartedAt).toBe(7);
  });

  it("does not store a conversation opened read-only from someone else's link", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.importConversation({ id: "theirs", turns: [turn("t")], updatedAt: 2, notMine: true }));
    act(() => result.current.addTurn("mine", turn("m")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current.conversations.map((c) => c.id).sort()).toEqual(["mine", "theirs"]);
    expect(stored("alice").map((c) => c.id)).toEqual(["mine"]);
  });

  it("tells the app once when saving keeps failing, and again only after a save has worked", () => {
    let full = true;
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === KEY("alice") && full) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    });
    const onSaveFailed = vi.fn();
    const { result } = renderHook(() => useHistoryStore("alice", onSaveFailed));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSaveFailed).toHaveBeenCalledTimes(1);
    act(() => result.current.addTurn("c1", turn("b")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSaveFailed).toHaveBeenCalledTimes(1); // same run of failures
    full = false;
    act(() => result.current.addTurn("c1", turn("c")));
    act(() => void vi.advanceTimersByTime(1000));
    full = true;
    act(() => result.current.addTurn("c1", turn("d")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSaveFailed).toHaveBeenCalledTimes(2);
  });

  it("does not report a failure when there is simply no account to save under", () => {
    const onSaveFailed = vi.fn();
    const { result } = renderHook(() => useHistoryStore("", onSaveFailed));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => void vi.advanceTimersByTime(1000));
    expect(onSaveFailed).not.toHaveBeenCalled();
  });

  it("takes a title from the first turn only, and a rename wins over it in the saved copy", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => result.current.addTurn("c1", turn("b")));
    act(() => result.current.updateTurn("c1", "b", { status: "succeeded", title: "From second" }));
    expect(result.current.conversations[0].title).toBeUndefined();
    act(() => result.current.updateTurn("c1", "a", { status: "succeeded", title: "From first" }));
    expect(result.current.conversations[0].title).toBe("From first");
    act(() => result.current.setTitles("c1", { customTitle: "Mine" }));
    expect(result.current.conversations[0]).toMatchObject({ title: "From first", customTitle: "Mine" });
  });

  it("imports a conversation once, and removes and clears", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    const imported: Conversation = { id: "s1", turns: [turn("a")], updatedAt: 1, serverConversationId: "srv" };
    act(() => result.current.importConversation(imported));
    act(() => result.current.importConversation(imported));
    expect(result.current.conversations).toHaveLength(1);
    act(() => result.current.addTurn("c2", turn("b")));
    act(() => result.current.removeConversation("s1"));
    expect(result.current.conversations.map((c) => c.id)).toEqual(["c2"]);
    act(() => result.current.clearAll());
    expect(result.current.conversations).toEqual([]);
  });

  it("records the server conversation id only if it has none", () => {
    const { result } = renderHook(() => useHistoryStore("alice"));
    act(() => result.current.addTurn("c1", turn("a")));
    act(() => result.current.setServerConversationId("c1", "first"));
    act(() => result.current.setServerConversationId("c1", "second"));
    expect(result.current.conversations[0].serverConversationId).toBe("first");
  });
});
