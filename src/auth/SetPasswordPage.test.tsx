// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SetPasswordPage } from "./SetPasswordPage";
import { tokenFromHash } from "./authApi";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
let setPasswordReply: () => Response;
const fetchMock = vi.fn(async (url: string) => {
  if (url === "/v1/auth/config") return json(200, { auth_mode: "local", password_min_length: 12, remember_me_days: 30 });
  if (url === "/v1/auth/set-password") return setPasswordReply();
  return json(404, {});
});

const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const item = (text: RegExp) => screen.getByText(text).closest("li")!;

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  setPasswordReply = () => json(200, { display_name: "Ann Lee" });
  window.history.replaceState(null, "", "/set-password#token=abc123");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("tokenFromHash", () => {
  it("reads the token from the fragment", () => {
    expect(tokenFromHash("#token=abc")).toBe("abc");
    expect(tokenFromHash("#other=1&token=x%2By")).toBe("x+y");
    expect(tokenFromHash("")).toBe("");
  });
});

describe("SetPasswordPage", () => {
  it("takes the token out of the address bar", () => {
    render(<SetPasswordPage onDone={() => {}} />);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/set-password");
  });

  it("updates the checklist as the person types", async () => {
    render(<SetPasswordPage onDone={() => {}} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/v1/auth/config", expect.anything()));
    expect(item(/at least 12 characters/i).textContent).toContain("not checked yet");
    fill("New password", "short");
    expect(item(/at least 12 characters/i).textContent).toContain("not met");
    fill("New password", "a-long-enough-password");
    expect(item(/at least 12 characters/i).textContent).toContain("(met)");
    fill("Confirm new password", "something else entirely");
    expect(item(/both passwords match/i).textContent).toContain("not met");
    fill("Confirm new password", "a-long-enough-password");
    expect(item(/both passwords match/i).textContent).toContain("(met)");
  });

  it("has autocomplete=new-password on both fields and keeps the button off until it is valid", () => {
    render(<SetPasswordPage onDone={() => {}} />);
    expect(screen.getByLabelText("New password")).toHaveProperty("autocomplete", "new-password");
    expect(screen.getByLabelText("Confirm new password")).toHaveProperty("autocomplete", "new-password");
    const button = screen.getByRole("button", { name: /set password/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fill("New password", "a-long-enough-password");
    fill("Confirm new password", "a-long-enough-password");
    expect(button.disabled).toBe(false);
  });

  it("sends the token and the new password, then hands over to the app", async () => {
    const onDone = vi.fn();
    render(<SetPasswordPage onDone={onDone} />);
    fill("New password", "a-long-enough-password");
    fill("Confirm new password", "a-long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: /set password/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const call = fetchMock.mock.calls.find(([u]) => u === "/v1/auth/set-password")!;
    expect(JSON.parse(String((call as unknown as [string, RequestInit])[1].body))).toEqual({ token: "abc123", new_password: "a-long-enough-password" });
  });

  it("marks the common-password line and lists the server's problems on a refused password", async () => {
    setPasswordReply = () => json(422, { message: "policy", reason: "password_policy", problems: ["This is a commonly used password."] });
    render(<SetPasswordPage onDone={() => {}} />);
    fill("New password", "passwordpassword");
    fill("Confirm new password", "passwordpassword");
    fireEvent.click(screen.getByRole("button", { name: /set password/i }));
    await screen.findByText("This is a commonly used password.");
    expect(item(/not a commonly used password/i).textContent).toContain("not met");
    expect(screen.getByRole("alert").textContent).toContain("doesn't meet the requirements");
  });

  it("shows the expired state when the link is unknown, used or expired", async () => {
    setPasswordReply = () => json(401, { message: "link", reason: "link_invalid" });
    render(<SetPasswordPage onDone={() => {}} />);
    fill("New password", "a-long-enough-password");
    fill("Confirm new password", "a-long-enough-password");
    fireEvent.click(screen.getByRole("button", { name: /set password/i }));
    expect(await screen.findByText("This link has expired. Ask your admin for a new one.")).toBeTruthy();
    expect(screen.queryByLabelText("New password")).toBeNull();
  });

  it("shows the expired state at once when there is no token", () => {
    window.history.replaceState(null, "", "/set-password");
    render(<SetPasswordPage onDone={() => {}} />);
    expect(screen.getByText("This link has expired. Ask your admin for a new one.")).toBeTruthy();
  });
});
