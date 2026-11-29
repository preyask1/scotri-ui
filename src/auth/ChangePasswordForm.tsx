// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import type { FormEvent } from "react";
import { NewPasswordFields } from "./PasswordFields";
import { policyProblems, useMinPasswordLength } from "./passwordPolicy";
import { AuthApiError } from "./authApi";

/** Current + new password, for Settings → Account and the forced change-password screen. */
export function ChangePasswordForm({
  onChange,
  onDone,
  idPrefix = "chg",
}: {
  onChange: (currentPassword: string, newPassword: string) => Promise<void>;
  onDone?: () => void;
  idPrefix?: string;
}) {
  const minLength = useMinPasswordLength();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthApiError | null>(null);
  const [saved, setSaved] = useState(false);

  const { list: problems, common } = policyProblems(error);
  const ready = current.length > 0 && password.length >= minLength && password === confirm;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await onChange(current, password);
      setCurrent("");
      setPassword("");
      setConfirm("");
      setSaved(true);
      onDone?.();
    } catch (err) {
      setError(err instanceof AuthApiError ? err : new AuthApiError(0, "Something went wrong. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const message = !error
    ? null
    : error.reason === "invalid_credentials"
      ? "Your current password is incorrect."
      : error.reason === "password_policy"
        ? "That password doesn't meet the requirements."
        : error.message;

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div role="alert" aria-live="assertive" className="text-sm text-bad empty:hidden">
        {message}
      </div>
      {saved && (
        <p role="status" className="text-sm text-ok">
          Password changed. Your other sessions were signed out.
        </p>
      )}
      <div>
        <label htmlFor={`${idPrefix}-current`} className="eyebrow mb-1.5 block">
          Current password
        </label>
        <input
          id={`${idPrefix}-current`}
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className="field"
        />
      </div>
      <NewPasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} minLength={minLength} commonFailed={common} idPrefix={idPrefix} />
      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-bad">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <button type="submit" disabled={busy || !ready} className="btn btn-primary h-10">
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
