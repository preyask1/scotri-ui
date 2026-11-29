// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { Icon } from "../components/ui";
import { login, loginErrorMessage } from "./authApi";
import type { LoginResult } from "./authApi";

/**
 * The username and password form, for /login and for the session-expired overlay (`lockedUsername` fixes
 * the name to the person who was signed in). Enter submits, the button shows a loading state, a Caps Lock
 * warning appears while the password field is focused, and every refusal is read out by the live region.
 */
export function LoginForm({
  onSignedIn,
  lockedUsername,
  notice,
  showRemember = true,
}: {
  onSignedIn: (result: LoginResult) => void | Promise<void>;
  lockedUsername?: string;
  notice?: string | null;
  showRemember?: boolean;
}) {
  const [username, setUsername] = useState(lockedUsername ?? "");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [remember, setRemember] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trackCaps = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState("CapsLock"));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await login(username.trim(), password, remember);
      setPassword("");
      await onSignedIn(result);
    } catch (err) {
      setError(loginErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate={false}>
      {/* always in the DOM, so a screen reader announces the message when it appears */}
      <div role="alert" aria-live="assertive" className="min-h-0 text-sm text-bad empty:hidden">
        {error}
      </div>
      {!error && notice && (
        <p role="status" className="text-sm text-muted">
          {notice}
        </p>
      )}
      <div>
        <label htmlFor="login-username" className="eyebrow mb-1.5 block">
          Username
        </label>
        <input
          id="login-username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus={!lockedUsername}
          readOnly={Boolean(lockedUsername)}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="field"
        />
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="login-password" className="eyebrow">
            Password
          </label>
          <button type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} className="text-xs text-muted hover:text-fg">
            {shown ? "Hide" : "Show"}
          </button>
        </div>
        <input
          id="login-password"
          name="password"
          type={shown ? "text" : "password"}
          autoComplete="current-password"
          required
          autoFocus={Boolean(lockedUsername)}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={trackCaps}
          onKeyUp={trackCaps}
          onBlur={() => setCapsLock(false)}
          className="field"
        />
        {capsLock && (
          <p role="status" className="mt-1.5 text-xs text-warn">
            Caps Lock is on.
          </p>
        )}
      </div>
      {showRemember && (
        <div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Keep me signed in on this device
          </label>
          <p className="ml-6 mt-0.5 text-xs text-muted">Don't tick this on a shared computer.</p>
        </div>
      )}
      <button type="submit" disabled={busy || !username.trim() || !password} className="btn btn-primary h-11 w-full text-[15px]">
        <Icon name="shield" />
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
