// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AuthCard } from "./AuthCard";
import { NewPasswordFields } from "./PasswordFields";
import { AuthApiError, setPassword, tokenFromHash } from "./authApi";
import { policyProblems, useMinPasswordLength } from "./passwordPolicy";
import { PRODUCT } from "../brand";

/** `/set-password#token=…`: the person chooses their first password (or a reset one). A 200 signs them in. */
export function SetPasswordPage({ onDone }: { onDone: () => void | Promise<void> }) {
  // Read once, then taken out of the address bar and the history entry; it lives only in this state.
  const [token] = useState(() => tokenFromHash(window.location.hash));
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const minLength = useMinPasswordLength();
  const [password, setPasswordValue] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthApiError | null>(null);
  const [expired, setExpired] = useState(token === "");

  if (expired) {
    return (
      <AuthCard title="This link has expired">
        <p role="alert" className="mt-3 text-center text-sm leading-relaxed text-muted">
          This link has expired. Ask your admin for a new one.
        </p>
        <a href="/login" className="btn mt-6 h-11 w-full text-[15px]">
          Go to sign in
        </a>
      </AuthCard>
    );
  }

  const { list: problems, common } = policyProblems(error);
  const ready = password.length >= minLength && password === confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await setPassword(token, password);
      setPasswordValue("");
      setConfirm("");
      await onDone();
    } catch (err) {
      if (err instanceof AuthApiError && (err.reason === "link_invalid" || (err.status === 401 && !err.reason))) {
        setExpired(true);
        return;
      }
      setError(err instanceof AuthApiError ? err : new AuthApiError(0, "Something went wrong. Try again."));
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Choose your password" subtitle={`Set the password you'll use to sign in to ${PRODUCT}.`}>
      <form onSubmit={submit} className="grid gap-4">
        <div role="alert" aria-live="assertive" className="text-sm text-bad empty:hidden">
          {error && (error.reason === "password_policy" ? "That password doesn't meet the requirements." : error.message)}
        </div>
        <NewPasswordFields password={password} confirm={confirm} onPassword={setPasswordValue} onConfirm={setConfirm} minLength={minLength} commonFailed={common} />
        {problems.length > 0 && (
          <ul className="list-disc pl-5 text-xs text-bad">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        )}
        <button type="submit" disabled={busy || !ready} className="btn btn-primary h-11 w-full text-[15px]">
          {busy ? "Saving…" : "Set password and sign in"}
        </button>
      </form>
    </AuthCard>
  );
}
