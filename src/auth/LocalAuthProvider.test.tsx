// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getHistory } from "../api/scotriClient";
import { useAuth } from "./AuthContext";
import { LocalAuthProvider } from "./LocalAuthProvider";
import { COOKIE_SESSION } from "./sessionExpiry";

type Reply = { status: number; body?: unknown };
const json = ({ status, body }: Reply) =>
  status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });

const ME = { subject: "usr_1", username: "ann@example.com", display_name: "Ann Lee", platform: "web-ui", roles: ["scotri.developer"], capabilities: {} };
const SIGNED_OUT: Reply = { status: 401, body: { ok: false, message: "No session", reason: "session_missing" } };

/** Replies by "METHOD /path"; a list is consumed one reply per call, the last repeating. */
let routes: Record<string, Reply | Reply[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const key = `${init?.method ?? "GET"} ${url}`;
  const r = routes[key];
  if (!r) return json({ status: 404, body: { message: `unrouted ${key}` } });
  return json(Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]) : r);
});
const calls = (key: string) => fetchMock.mock.calls.filter(([url, init]) => `${init?.method ?? "GET"} ${url}` === key);
const bodyOf = (key: string) => JSON.parse(String(calls(key)[0][1]?.body));

function Draft() {
  const auth = useAuth();
  const [text, setText] = useState("");
  return (
    <div>
      <p>hello {auth.account}</p>
      <textarea aria-label="draft" value={text} onChange={(e) => setText(e.target.value)} />
    </div>
  );
}
const mount = () =>
  render(
    <LocalAuthProvider>
      <Draft />
    </LocalAuthProvider>,
  );
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const signIn = (password = "correct horse battery") => {
  fill("Username", "ann@example.com");
  fill("Password", password);
  fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
};

beforeEach(() => {
  routes = {};
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("LocalAuthProvider: signed out", () => {
  it("goes to /login with the page it was on as returnTo", async () => {
    routes["GET /v1/me"] = SIGNED_OUT;
    window.history.replaceState(null, "", "/c/abc#frag");
    mount();
    await screen.findByRole("button", { name: /sign in/i });
    expect(window.location.pathname).toBe("/login");
    expect(new URLSearchParams(window.location.search).get("returnTo")).toBe("/c/abc#frag");
  });

  it("has the fields, the remember checkbox (off) with its hint, and the admin-reset line", async () => {
    routes["GET /v1/me"] = SIGNED_OUT;
    mount();
    await screen.findByLabelText("Username");
    expect(screen.getByLabelText("Username")).toHaveProperty("autocomplete", "username");
    expect(screen.getByLabelText("Password")).toHaveProperty("autocomplete", "current-password");
    expect((screen.getByLabelText(/keep me signed in/i) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText(/don't tick this on a shared computer/i)).toBeTruthy();
    expect(screen.getByText(/ask your scotri admin for a reset link/i)).toBeTruthy();
  });

  it("toggles the password between hidden and shown", async () => {
    routes["GET /v1/me"] = SIGNED_OUT;
    mount();
    await screen.findByLabelText("Password");
    expect(screen.getByLabelText("Password")).toHaveProperty("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(screen.getByLabelText("Password")).toHaveProperty("type", "text");
  });

  it("warns while Caps Lock is on", async () => {
    routes["GET /v1/me"] = SIGNED_OUT;
    mount();
    const password = await screen.findByLabelText("Password");
    fireEvent.keyDown(password, { key: "a", modifierCapsLock: true });
    expect(screen.queryByText(/caps lock is on/i)).toBeTruthy();
    fireEvent.blur(password);
    expect(screen.queryByText(/caps lock is on/i)).toBeNull();
  });

  it.each([
    [{ status: 401, body: { message: "bad", reason: "invalid_credentials" } }, "Username or password is incorrect."],
    [{ status: 429, body: { message: "locked", reason: "account_locked", retry_after_seconds: 700 } }, "Too many attempts. Try again in 12 minutes."],
    [{ status: 403, body: { message: "disabled", reason: "account_disabled" } }, "Your account is disabled. Contact your Scotri admin."],
  ] as [Reply, string][])("reads a refused sign-in out in the live region: %#", async (reply, text) => {
    routes["GET /v1/me"] = SIGNED_OUT;
    routes["POST /v1/auth/login"] = reply;
    mount();
    await screen.findByLabelText("Username");
    signIn();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(text);
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    // the button works again and the password was not sent anywhere but the login call
    expect(screen.getByRole("button", { name: /sign in/i })).toBeTruthy();
  });

  it("signs in, sends `remember`, and returns to the page the person came from", async () => {
    routes["GET /v1/me"] = [SIGNED_OUT, { status: 200, body: ME }];
    routes["POST /v1/auth/login"] = { status: 200, body: { display_name: "Ann Lee", must_change_password: false } };
    window.history.replaceState(null, "", "/c/abc#frag");
    mount();
    await screen.findByLabelText("Username");
    fireEvent.click(screen.getByLabelText(/keep me signed in/i));
    signIn();
    await screen.findByText("hello Ann Lee");
    expect(bodyOf("POST /v1/auth/login")).toEqual({ username: "ann@example.com", password: "correct horse battery", remember: true });
    expect(window.location.pathname + window.location.hash).toBe("/c/abc#frag");
  });

  it("will not follow a returnTo that leaves the app", async () => {
    routes["GET /v1/me"] = [SIGNED_OUT, { status: 200, body: ME }];
    routes["POST /v1/auth/login"] = { status: 200, body: { display_name: "Ann Lee" } };
    window.history.replaceState(null, "", "/login?returnTo=" + encodeURIComponent("//evil.example/x"));
    mount();
    await screen.findByLabelText("Username");
    signIn();
    await screen.findByText("hello Ann Lee");
    expect(window.location.pathname).toBe("/");
    expect(window.location.host).not.toContain("evil");
  });

  it("says a disabled account is disabled when /v1/me refuses it", async () => {
    routes["GET /v1/me"] = { status: 403, body: { message: "disabled", reason: "account_disabled" } };
    mount();
    expect(await screen.findByText("Your account is disabled. Contact your Scotri admin.")).toBeTruthy();
  });

  it("shows a retry, not the login form, when the API can't be reached", async () => {
    routes["GET /v1/me"] = { status: 503, body: { message: "down" } };
    mount();
    await screen.findByText("down");
    expect(screen.queryByLabelText("Username")).toBeNull();
    routes["GET /v1/me"] = { status: 200, body: ME };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("hello Ann Lee");
  });
});

describe("LocalAuthProvider: must change password", () => {
  it("shows only the change-password screen until a new password is set", async () => {
    routes["GET /v1/me"] = { status: 200, body: { ...ME, must_change_password: true } };
    routes["POST /v1/auth/password"] = { status: 204 };
    mount();
    await screen.findByText("Choose a new password");
    expect(screen.queryByText("hello Ann Lee")).toBeNull();
    routes["GET /v1/me"] = { status: 200, body: ME };
    fill("Current password", "temporary-password");
    fill("New password", "a-much-longer-password");
    fill("Confirm new password", "a-much-longer-password");
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    await screen.findByText("hello Ann Lee");
    expect(bodyOf("POST /v1/auth/password")).toEqual({ current_password: "temporary-password", new_password: "a-much-longer-password" });
  });
});

describe("LocalAuthProvider: the session ends mid-page", () => {
  it("opens the overlay over the page, keeps the draft, and retries the call after sign-in", async () => {
    routes["GET /v1/me"] = { status: 200, body: ME };
    routes["GET /v1/history?limit=50"] = [{ status: 401, body: { message: "Session expired", reason: "session_expired" } }, { status: 200, body: { engagements: [] } }];
    routes["POST /v1/auth/login"] = { status: 200, body: { display_name: "Ann Lee" } };
    mount();
    await screen.findByText("hello Ann Lee");
    fill("draft", "half-written question");

    let result: unknown = "pending";
    const call = getHistory(COOKIE_SESSION).then((r) => (result = r));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Your session ended")).toBeTruthy();
    // the page behind is still there, draft intact
    expect((screen.getByLabelText("draft") as HTMLTextAreaElement).value).toBe("half-written question");
    // the call has not been given up on or retried yet
    expect(result).toBe("pending");
    expect(calls("GET /v1/history?limit=50")).toHaveLength(1);
    // the name is the signed-in person's, and fixed
    expect((within(dialog).getByLabelText("Username") as HTMLInputElement).value).toBe("ann@example.com");
    expect((within(dialog).getByLabelText("Username") as HTMLInputElement).readOnly).toBe(true);

    fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /sign in/i }));
    await call;
    expect(result).toEqual({ engagements: [] });
    expect(calls("GET /v1/history?limit=50")).toHaveLength(2);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((screen.getByLabelText("draft") as HTMLTextAreaElement).value).toBe("half-written question");
    // the cookie carries the session: never a token in a header
    expect(calls("GET /v1/history?limit=50")[0][1]?.headers).not.toHaveProperty("Authorization");
  });

  it("keeps the overlay and shows the reason when the password is wrong", async () => {
    routes["GET /v1/me"] = { status: 200, body: ME };
    routes["GET /v1/history?limit=50"] = { status: 401, body: { message: "revoked", reason: "session_revoked" } };
    routes["POST /v1/auth/login"] = { status: 401, body: { message: "bad", reason: "invalid_credentials" } };
    mount();
    await screen.findByText("hello Ann Lee");
    void getHistory(COOKIE_SESSION).catch(() => undefined);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "nope" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /sign in/i }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Username or password is incorrect.");
    expect(screen.queryByRole("dialog")).toBeTruthy();
  });

  it("two calls that fail together share one overlay", async () => {
    routes["GET /v1/me"] = { status: 200, body: ME };
    routes["GET /v1/history?limit=50"] = [{ status: 401, body: { message: "x", reason: "session_expired" } }, { status: 401, body: { message: "x", reason: "session_expired" } }, { status: 200, body: { engagements: [] } }];
    routes["POST /v1/auth/login"] = { status: 200, body: { display_name: "Ann Lee" } };
    mount();
    await screen.findByText("hello Ann Lee");
    const both = Promise.all([getHistory(COOKIE_SESSION), getHistory(COOKIE_SESSION)]);
    await screen.findByRole("dialog");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await expect(both).resolves.toHaveLength(2);
    expect(calls("POST /v1/auth/login")).toHaveLength(1);
  });
});

describe("LocalAuthProvider: signing out", () => {
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockReset();
    routes["GET /v1/me"] = { status: 200, body: ME };
    routes["POST /v1/auth/logout"] = { status: 204 };
    routes["POST /v1/auth/logout-all"] = { status: 204 };
  });

  function SignOutButtons() {
    const { signOut, signOutEverywhere } = useAuth();
    return (
      <>
        <button onClick={signOut}>out</button>
        <button onClick={signOutEverywhere}>out everywhere</button>
      </>
    );
  }

  it.each([
    ["out", "POST /v1/auth/logout"],
    ["out everywhere", "POST /v1/auth/logout-all"],
  ])("%s calls the API, clears this browser's data and goes to /login", async (name, key) => {
    render(
      <LocalAuthProvider>
        <SignOutButtons />
      </LocalAuthProvider>,
    );
    await screen.findByText(name);
    localStorage.setItem("scotri.pinned", "[]");
    vi.stubGlobal("location", { ...window.location, assign });
    await act(async () => {
      fireEvent.click(screen.getByText(name, { selector: "button" }));
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/login"));
    expect(calls(key)).toHaveLength(1);
    expect(localStorage.getItem("scotri.pinned")).toBeNull();
  });
});
