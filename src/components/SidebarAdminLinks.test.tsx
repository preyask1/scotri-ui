// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// The admin links follow "may open the panel": an admin, or a view-only holder of admin_view.
import { cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AuthContext, type AuthContextValue } from "../auth/AuthContext";
import { useConversationGroups } from "../history/useConversationGroups";
import { ThemeProvider } from "../theme/ThemeContext";
import { Sidebar } from "./Sidebar";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function renderSidebar(access: { isAdmin: boolean; canViewAdmin?: boolean }) {
  const groups = renderHook(() => useConversationGroups()).result.current;
  const noop = () => {};
  const auth: AuthContextValue = { mode: "local", token: "t", setToken: noop, hasToken: true, account: "A", accountId: "a", signOut: noop };
  render(
    <ThemeProvider>
      <AuthContext.Provider value={auth}>
        <Sidebar
          conversations={[]} reviewOutcomes={{}} selectedId={null} page={null} hasToken
          onSelect={noop} onNew={noop} onRemove={noop} feedbackBadge={0} pinnedIds={new Set<string>()} unreadIds={new Set<string>()}
          onTogglePin={noop} groups={groups} onRename={noop} onClearAll={noop} onOpenSettings={noop} onOpenPage={noop} onOpenPalette={noop}
          {...access}
        />
      </AuthContext.Provider>
    </ThemeProvider>,
  );
}

const adminLink = () => screen.queryAllByRole("link", { name: "Admin" });

describe("admin links", () => {
  it("are hidden from someone who may not open the panel", () => {
    renderSidebar({ isAdmin: false, canViewAdmin: false });
    expect(adminLink()).toHaveLength(0);
  });

  it("show for a view-only holder", () => {
    renderSidebar({ isAdmin: false, canViewAdmin: true });
    expect(adminLink().length).toBeGreaterThan(0);
  });

  it("show for an admin, also when canViewAdmin is left out (older callers)", () => {
    renderSidebar({ isAdmin: true });
    expect(adminLink().length).toBeGreaterThan(0);
  });
});
