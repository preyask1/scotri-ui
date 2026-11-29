// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useDetailsState } from "./detailsPanel";

const setWidth = (w: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: w });
  window.dispatchEvent(new Event("resize"));
};

beforeEach(() => localStorage.clear());
// Unmount first: a hook still mounted when the width is reset re-renders on the resize, and that render
// can land after the test environment is torn down ("window is not defined", failing the run).
afterEach(() => {
  cleanup();
  setWidth(1024);
});

describe("Details panel state", () => {

  it("remembers the choice made beside the chat", () => {
    setWidth(1440);
    const { result } = renderHook(() => useDetailsState("c1"));
    expect(result.current).toMatchObject({ open: true, wide: true });
    act(() => result.current.toggle());
    expect(result.current.open).toBe(false);
    expect(localStorage.getItem("scotri.detailsOpen")).toBe("0");
  });

  it("as a drawer, starts closed and never saves a choice", () => {
    setWidth(800);
    localStorage.setItem("scotri.detailsOpen", "1");
    const { result } = renderHook(() => useDetailsState("c1"));
    expect(result.current).toMatchObject({ open: false, wide: false });
    act(() => result.current.show("j2", "files"));
    expect(result.current).toMatchObject({ open: true, tab: "files", jobId: "j2" });
    expect(localStorage.getItem("scotri.detailsOpen")).toBe("1");
  });

  it("a turn's button opens it on that turn and tab; another conversation follows the latest turn again", () => {
    setWidth(1440);
    localStorage.setItem("scotri.detailsOpen", "0");
    const { result, rerender } = renderHook(({ key }) => useDetailsState(key), { initialProps: { key: "c1" } });
    act(() => result.current.show("j1", "context"));
    expect(result.current).toMatchObject({ open: true, tab: "context", jobId: "j1" });
    rerender({ key: "c2" });
    expect(result.current.jobId).toBeNull();
    expect(result.current.tab).toBe("context"); // the tab stays what was last chosen
  });

  it("switches between beside-the-chat and drawer as the window is resized", () => {
    setWidth(1440);
    const { result } = renderHook(() => useDetailsState("c1"));
    expect(result.current.open).toBe(true);
    act(() => setWidth(800));
    expect(result.current).toMatchObject({ wide: false, open: false });
    act(() => setWidth(1440));
    expect(result.current).toMatchObject({ wide: true, open: true });
  });
});
