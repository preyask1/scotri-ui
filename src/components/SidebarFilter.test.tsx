// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { Conversation } from "../history/useHistoryStore";
import { useConversationGroups } from "../history/useConversationGroups";
import { ThemeProvider } from "../theme/ThemeContext";
import { Sidebar } from "./Sidebar";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const conversation = (n: number, title: string): Conversation => ({
  id: `c${n}`,
  title,
  updatedAt: Date.now() - n * 1000,
  turns: [{ jobId: `j${n}`, kind: "chat", input: title, status: "succeeded", result: "ok", error: null, createdAt: Date.now() }],
});

function renderSidebar(conversations: Conversation[]) {
  const groups = renderHook(() => useConversationGroups()).result.current;
  const noop = () => {};
  const props = {
    conversations,
    reviewOutcomes: {},
    selectedId: null,
    page: null,
    isAdmin: false,
    hasToken: true,
    onSelect: noop,
    onNew: noop,
    onRemove: noop,
    feedbackBadge: 0,
    pinnedIds: new Set<string>(),
    unreadIds: new Set<string>(),
    onTogglePin: noop,
    groups,
    onRename: noop,
    onClearAll: noop,
    onOpenSettings: noop,
    onOpenPage: noop,
    onOpenPalette: noop,
  };
  const auth: AuthContextValue = { mode: "local", token: "t", setToken: noop, hasToken: true, account: "A", accountId: "a", signOut: noop };
  const wrap = (list: Conversation[]) => (
    <ThemeProvider>
      <AuthContext.Provider value={auth}>
        <Sidebar {...props} conversations={list} />
      </AuthContext.Provider>
    </ThemeProvider>
  );
  const view = render(wrap(conversations));
  return { rerender: (next: Conversation[]) => view.rerender(wrap(next)) };
}

const many = Array.from({ length: 8 }, (_, i) => conversation(i, i === 3 ? "Sales dashboard check" : `Ticket PROJ-${100 + i}`));
const field = () => screen.getByRole("textbox", { name: "Filter conversations" }) as HTMLInputElement;
const shown = () => screen.queryAllByText(/Sales dashboard check|Ticket PROJ-/).length;

describe("Sidebar conversation filter", () => {
  it("offers Clear only while something is typed, and clearing brings every conversation back", () => {
    renderSidebar(many);
    expect(screen.queryByRole("button", { name: "Clear filter" })).toBeNull();
    fireEvent.change(field(), { target: { value: "sales" } });
    expect(shown()).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(field().value).toBe("");
    expect(shown()).toBe(8);
    expect(document.activeElement).toBe(field());
  });

  it("clears with Escape", () => {
    renderSidebar(many);
    fireEvent.change(field(), { target: { value: "proj-101" } });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("");
  });

  it("offers Clear from the empty result too", () => {
    renderSidebar(many);
    fireEvent.change(field(), { target: { value: "nothing like this" } });
    expect(screen.getByText(/No conversations match/)).toBeTruthy();
    // the empty-state button and the field's own: both clear
    fireEvent.click(screen.getAllByRole("button", { name: "Clear filter" })[1]);
    expect(shown()).toBe(8);
  });

  it("keeps the field while a filter is typed, even if the list drops to a few", () => {
    const { rerender } = renderSidebar(many);
    fireEvent.change(field(), { target: { value: "sales" } });
    rerender(many.slice(0, 4));
    // without the field the filter would still narrow the list with no way to see or clear it
    expect(field().value).toBe("sales");
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(shown()).toBe(4);
    expect(screen.queryByRole("textbox", { name: "Filter conversations" })).toBeNull();
  });
});
