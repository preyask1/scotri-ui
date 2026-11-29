// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "./AuthContext";
import type { AuthContextValue } from "./AuthContext";
import { DevAuthProvider } from "./DevAuthProvider";

// what the provider gives its children, as of the last render
const seen = {} as { auth: AuthContextValue };
const keep = (auth: AuthContextValue) => {
  seen.auth = auth;
};
function Probe({ onAuth }: { onAuth: (auth: AuthContextValue) => void }) {
  const auth = useAuth();
  useEffect(() => onAuth(auth));
  return null;
}
const mount = () =>
  render(
    <DevAuthProvider>
      <Probe onAuth={keep} />
    </DevAuthProvider>,
  );

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  vi.stubEnv("VITE_DEV_AUTH_TOKEN", "env-token");
  vi.stubGlobal("location", { ...window.location, reload: vi.fn() });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("DevAuthProvider sign-out", () => {
  it("starts signed in with the .env.local token", () => {
    mount();
    expect(seen.auth.token).toBe("env-token");
  });

  it("stays signed out after the reload, instead of re-reading the .env.local token", () => {
    mount();
    act(() => seen.auth.signOut());
    expect(window.location.reload).toHaveBeenCalledOnce();
    cleanup();
    mount(); // the page after the reload
    expect(seen.auth.token).toBe("");
    expect(seen.auth.hasToken).toBe(false);
  });

  it("signs in again once a token is pasted", () => {
    sessionStorage.setItem("scotri.devSignedOut", "1");
    mount();
    act(() => seen.auth.setToken("pasted"));
    expect(seen.auth.token).toBe("pasted");
    expect(sessionStorage.getItem("scotri.devSignedOut")).toBeNull();
    cleanup();
    mount(); // a later reload is back to the .env.local token
    expect(seen.auth.token).toBe("env-token");
  });
});
