// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import type { Conversation } from "../history/useHistoryStore";
import { useConversationGroups } from "../history/useConversationGroups";
import { ThemeProvider } from "../theme/ThemeContext";
import { Sidebar } from "./Sidebar";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const conversation = (n: number, title: string, mine = true): Conversation => ({
  id: `c${n}`,
  title,
  updatedAt: Date.now() - n * 1000,
  serverConversationId: mine ? `s${n}` : undefined,
  turns: [{ jobId: `j${n}`, kind: "chat", input: title, status: "succeeded", result: "ok", error: null, createdAt: Date.now() }],
});

const list = [conversation(1, "Alpha"), conversation(2, "Bravo"), conversation(3, "Charlie"), conversation(4, "Delta", false)];

function renderSidebar(archivedIds: Set<string> = new Set()) {
  const groups = renderHook(() => useConversationGroups()).result.current;
  const noop = () => {};
  const spies = { onSelect: vi.fn(), onArchive: vi.fn(), onUnarchive: vi.fn(), onDeleteMany: vi.fn() };
  const auth: AuthContextValue = { mode: "local", token: "t", setToken: noop, hasToken: true, account: "A", accountId: "a", signOut: noop };
  render(
    <ThemeProvider>
      <AuthContext.Provider value={auth}>
        <Sidebar
          conversations={list}
          reviewOutcomes={{}}
          selectedId={null}
          page={null}
          isAdmin={false}
          hasToken
          onNew={noop}
          onRemove={noop}
          feedbackBadge={0}
          pinnedIds={new Set()}
          unreadIds={new Set()}
          onTogglePin={noop}
          groups={groups}
          onRename={noop}
          onClearAll={noop}
          onOpenSettings={noop}
          onOpenPage={noop}
          onOpenPalette={noop}
          archivedIds={archivedIds}
          {...spies}
        />
      </AuthContext.Provider>
    </ThemeProvider>,
  );
  return spies;
}

const row = (title: string) => screen.getByText(title).closest("button")!;

describe("Sidebar multi-select", () => {
  it("selects with the Select button and archives the picked conversations", () => {
    const spies = renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(row("Alpha"));
    fireEvent.click(row("Charlie"));
    expect(spies.onSelect).not.toHaveBeenCalled();
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Archive$/ }));
    expect(spies.onArchive).toHaveBeenCalledWith(["c1", "c3"]);
    // the selection ends after an action
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("Ctrl-click starts selecting and Shift-click takes the range", () => {
    const spies = renderSidebar();
    fireEvent.click(row("Alpha"), { ctrlKey: true });
    fireEvent.click(row("Charlie"), { shiftKey: true });
    expect(screen.getByText("3 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Delete…$/ }));
    expect(spies.onDeleteMany).toHaveBeenCalledWith(["c1", "c2", "c3"]);
  });

  it("disables Delete when nothing picked can be deleted from here", () => {
    renderSidebar();
    fireEvent.click(row("Delta"), { ctrlKey: true });
    expect((screen.getByRole("button", { name: /^Delete…$/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps archived conversations in a folded section and offers Unarchive", () => {
    const spies = renderSidebar(new Set(["c2"]));
    expect(screen.queryByText("Bravo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Archived (1)" }));
    fireEvent.click(row("Bravo"), { ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: /^Unarchive$/ }));
    expect(spies.onUnarchive).toHaveBeenCalledWith(["c2"]);
  });

  it("Escape stops selecting", () => {
    renderSidebar();
    fireEvent.click(row("Alpha"), { ctrlKey: true });
    fireEvent.keyDown(row("Alpha"), { key: "Escape" });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});
