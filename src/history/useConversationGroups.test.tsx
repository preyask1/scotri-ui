// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useConversationGroups } from "./useConversationGroups";

const stored = () => JSON.parse(localStorage.getItem("scotri.groups") ?? "{}");

beforeEach(() => localStorage.clear());

describe("useConversationGroups", () => {
  it("creates a group with a conversation in it and keeps both across a reload", () => {
    const { result, unmount } = renderHook(() => useConversationGroups());
    act(() => {
      result.current.create("  Payments   bugs ", "c1");
    });
    const [group] = result.current.groups;
    expect(group.name).toBe("Payments bugs");
    expect(result.current.members).toEqual({ c1: group.id });
    unmount();
    const again = renderHook(() => useConversationGroups()).result.current;
    expect(again.groups).toEqual([group]);
    expect(again.members).toEqual({ c1: group.id });
  });

  it("reuses a group of the same name instead of making a duplicate", () => {
    const { result } = renderHook(() => useConversationGroups());
    act(() => {
      result.current.create("Infra", "a");
    });
    act(() => {
      result.current.create("infra", "b");
    });
    expect(result.current.groups).toHaveLength(1);
    expect(Object.keys(result.current.members).sort()).toEqual(["a", "b"]);
  });

  it("moves a conversation between groups and out of them", () => {
    const { result } = renderHook(() => useConversationGroups());
    act(() => {
      result.current.create("A", "c");
      result.current.create("B");
    });
    const [a, b] = result.current.groups;
    act(() => result.current.assign("c", b.id));
    expect(result.current.members.c).toBe(b.id);
    act(() => result.current.assign("c", null));
    expect(result.current.members).toEqual({});
    expect(a.name).toBe("A");
  });

  it("deleting a group frees its conversations without touching others", () => {
    const { result } = renderHook(() => useConversationGroups());
    act(() => {
      result.current.create("A", "c1");
      result.current.create("B", "c2");
    });
    const [a, b] = result.current.groups;
    act(() => result.current.remove(a.id));
    expect(result.current.groups).toEqual([b]);
    expect(result.current.members).toEqual({ c2: b.id });
    expect(stored().members).toEqual({ c2: b.id });
  });

  it("drops memberships that point at a group that no longer exists, and ignores junk", () => {
    localStorage.setItem("scotri.groups", JSON.stringify({ groups: [{ id: "g", name: "G" }, 5], members: { a: "g", b: "gone" } }));
    expect(renderHook(() => useConversationGroups()).result.current.members).toEqual({ a: "g" });
    localStorage.setItem("scotri.groups", "not json");
    expect(renderHook(() => useConversationGroups()).result.current.groups).toEqual([]);
  });

  it("forgets removed conversations and renames groups", () => {
    const { result } = renderHook(() => useConversationGroups());
    act(() => {
      result.current.create("A", "c1");
    });
    const id = result.current.groups[0].id;
    act(() => result.current.rename(id, "Renamed"));
    act(() => result.current.forget(["c1"]));
    expect(result.current.groups[0].name).toBe("Renamed");
    expect(result.current.members).toEqual({});
  });
});
