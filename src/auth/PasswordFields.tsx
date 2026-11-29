// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { PASSWORD_MAX_LENGTH } from "./passwordPolicy";

function Item({ ok, children }: { ok: boolean | null; children: string }) {
  const mark = ok === null ? "○" : ok ? "✓" : "✗";
  const tone = ok === null ? "text-muted" : ok ? "text-ok" : "text-bad";
  return (
    <li className={`flex gap-2 ${tone}`}>
      <span aria-hidden="true" className="w-3 shrink-0 text-center">
        {mark}
      </span>
      <span>{children}</span>
      <span className="sr-only">{ok === null ? " (not checked yet)" : ok ? " (met)" : " (not met)"}</span>
    </li>
  );
}

/** The live checklist under the new-password field: length and match update as you type; "not a common
 * password" is only known once the server has judged a try (`commonFailed`). */
function PasswordChecklist({
  password,
  confirm,
  minLength,
  commonFailed,
}: {
  password: string;
  confirm: string;
  minLength: number;
  commonFailed: boolean;
}) {
  const long = password.length >= minLength && password.length <= PASSWORD_MAX_LENGTH;
  return (
    <ul aria-label="Password requirements" className="grid gap-1 text-xs">
      <Item ok={password ? long : null}>{`At least ${minLength} characters`}</Item>
      <Item ok={commonFailed ? false : null}>Not a commonly used password</Item>
      <Item ok={confirm ? password === confirm : null}>Both passwords match</Item>
    </ul>
  );
}

/** New + confirm password fields with a show/hide toggle and the live checklist. Controlled by the form. */
export function NewPasswordFields({
  password,
  confirm,
  onPassword,
  onConfirm,
  minLength,
  commonFailed,
  idPrefix = "new",
}: {
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
  minLength: number;
  commonFailed: boolean;
  idPrefix?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor={`${idPrefix}-password`} className="eyebrow">
            New password
          </label>
          <button type="button" onClick={() => setShown((s) => !s)} aria-pressed={shown} className="text-xs text-muted hover:text-fg">
            {shown ? "Hide" : "Show"}
          </button>
        </div>
        <input
          id={`${idPrefix}-password`}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          required
          maxLength={PASSWORD_MAX_LENGTH}
          value={password}
          onChange={(e) => onPassword(e.target.value)}
          className="field"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-confirm`} className="eyebrow mb-1.5 block">
          Confirm new password
        </label>
        <input
          id={`${idPrefix}-confirm`}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          required
          maxLength={PASSWORD_MAX_LENGTH}
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          className="field"
        />
      </div>
      <PasswordChecklist password={password} confirm={confirm} minLength={minLength} commonFailed={commonFailed} />
    </>
  );
}
