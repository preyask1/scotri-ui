// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The module keeps what it read at module level, so each test (and a "reload") loads a fresh copy.
let nav: typeof import("./navHistory");
const reload = async () => {
  vi.resetModules();
  nav = await import("./navHistory");
};

/** jsdom's history.back() is async and doesn't always fire popstate: move by hand, as the browser would. */
const moveTo = (index: number, path: string) => {
  window.history.replaceState({ scotriNav: index }, "", path);
  nav.syncFromHistory();
};

beforeEach(async () => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  await reload();
});

describe("in-app Back and Forward", () => {
  it("has nowhere to go on a fresh tab", () => {
    const { result } = renderHook(() => nav.useNavHistory());
    expect(result.current).toEqual({ canBack: false, canForward: false });
  });

  it("can go back after opening a conversation, and forward after going back", () => {
    const { result } = renderHook(() => nav.useNavHistory());
    act(() => nav.pushPath("/c/a"));
    act(() => nav.pushPath("/c/b"));
    expect(result.current).toEqual({ canBack: true, canForward: false });
    act(() => moveTo(1, "/c/a"));
    expect(result.current).toEqual({ canBack: true, canForward: true });
    act(() => moveTo(0, "/"));
    expect(result.current).toEqual({ canBack: false, canForward: true });
  });

  it("drops Forward once something new is opened after going back", () => {
    const { result } = renderHook(() => nav.useNavHistory());
    act(() => nav.pushPath("/c/a"));
    act(() => nav.pushPath("/c/b"));
    act(() => moveTo(1, "/c/a"));
    act(() => nav.pushPath("/learnings"));
    expect(result.current).toEqual({ canBack: true, canForward: false });
  });


  it("keeps Forward across a reload of the same tab", async () => {
    nav.pushPath("/c/a");
    nav.pushPath("/c/b");
    moveTo(1, "/c/a");
    await reload(); // a reload: only history.state and sessionStorage survive
    const { result } = renderHook(() => nav.useNavHistory());
    expect(result.current).toEqual({ canBack: true, canForward: true });
  });


});
