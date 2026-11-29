// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext";
import type { AuthContextValue } from "../auth/AuthContext";
import { primaryRole, roleLabel } from "../auth/roles";
import { AccountMenu } from "./AccountMenu";

afterEach(cleanup);

function renderMenu(extra: Partial<AuthContextValue> = {}) {
  const signOut = vi.fn();
  const signOutEverywhere = vi.fn();
  const onOpenSettings = vi.fn();
  const auth: AuthContextValue = {
    mode: "local",
    token: "cookie-session",
    setToken: () => {},
    hasToken: true,
    account: "Ann Lee",
    accountId: "usr_1",
    username: "ann@example.com",
    roles: ["scotri.user", "scotri.admin"],
    signOut,
    signOutEverywhere,
    ...extra,
  };
  render(
    <AuthContext.Provider value={auth}>
      <AccountMenu onOpenSettings={onOpenSettings}>AL</AccountMenu>
    </AuthContext.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  return { signOut, signOutEverywhere, onOpenSettings };
}

describe("AccountMenu", () => {
  it("shows the name, the login name and the most privileged role as a badge", () => {
    renderMenu();
    expect(screen.getByText("Ann Lee")).toBeTruthy();
    expect(screen.getByText("ann@example.com")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
  });

  it("opens settings from Change password, and signs out, one session or all of them", () => {
    const { signOut, signOutEverywhere, onOpenSettings } = renderMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Change password" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out everywhere" }));
    expect(signOutEverywhere).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", () => {
    renderMenu();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("labels roles", () => {
    expect(roleLabel("scotri.developer")).toBe("Developer");
    expect(roleLabel("data-steward")).toBe("Data-steward");
    expect(primaryRole(["custom", "scotri.user"])).toBe("scotri.user");
    expect(primaryRole(["custom"])).toBe("custom");
    expect(primaryRole([])).toBeNull();
  });
});
