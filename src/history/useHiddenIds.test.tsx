// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useHiddenIds } from "./useHiddenIds";

const stored = () => JSON.parse(localStorage.getItem("scotri.hiddenAt") ?? "{}") as Record<string, number>;

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe("useHiddenIds", () => {
  it("remembers when each id was removed, and keeps it across a reload", () => {
    vi.useFakeTimers();
    vi.setSystemTime(5000);
    const { result, unmount } = renderHook(() => useHiddenIds());
    act(() => result.current.addAll(["a", "b"]));
    expect([...result.current.ids].sort()).toEqual(["a", "b"]);
    expect(stored()).toEqual({ a: 5000, b: 5000 });
    unmount();
    expect(renderHook(() => useHiddenIds()).result.current.map).toEqual({ a: 5000, b: 5000 });
  });

  it("forgets ids with removeAll", () => {
    const { result } = renderHook(() => useHiddenIds());
    act(() => result.current.addAll(["a", "b"]));
    act(() => result.current.removeAll(["a", "nope"]));
    expect([...result.current.ids]).toEqual(["b"]);
    expect(Object.keys(stored())).toEqual(["b"]);
  });

  it("keeps only the newest `max` removals", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useHiddenIds(2));
    for (const id of ["a", "b", "c"]) {
      vi.advanceTimersByTime(10);
      act(() => result.current.addAll([id]));
    }
    expect([...result.current.ids].sort()).toEqual(["b", "c"]);
  });

  it("starts empty when storage holds junk", () => {
    localStorage.setItem("scotri.hiddenAt", "{not json");
    expect(renderHook(() => useHiddenIds()).result.current.map).toEqual({});
  });
});
