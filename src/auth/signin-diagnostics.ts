// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { PRODUCT } from "../brand";
// Why a request was refused, in a form someone can paste into a ticket. It comes from
// the Scotri API: its reason code and correlation id (what the API's log is searched by), plus the sign-in
// name it matched on a 403.
// "Copy diagnostics" copies only these codes and ids, the page origin and the time. Never a password or a
// token: every string is passed through `redact`, which removes anything shaped like a JWT or a bearer value.

export interface ApiFailure {
  status: number;
  reason?: string;
  correlationId?: string;
  username?: string;
  message: string;
}

const JWT = /eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
const BEARER = /bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;

/** Removes anything that could be a token, then clips. */
function redact(text: unknown, max = 300): string {
  const s = String(text ?? "").replace(JWT, "[token removed]").replace(BEARER, "Bearer [removed]");
  return s.length > max ? s.slice(0, max) + "…" : s;
}

/** What a fix looks like, per Scotri reason code (the API). */
export const REASON_HINTS: Record<string, string> = {
  invalid_credentials: "The username or password is wrong. Passwords are case-sensitive; ask an admin for a reset link if you can't remember it.",
  account_locked: "Too many wrong passwords. The account unlocks by itself after a while, or an admin can unlock it.",
  get account_disabled() {
    return `An admin disabled this account. Ask your ${PRODUCT} admin.`;
  },
  password_change_required: "You must choose a new password before anything else.",
  session_missing: "No session reached the API. Sign in again; if it keeps happening, this browser may be blocking cookies for this site.",
  session_expired: "The session timed out. Sign in again.",
  session_revoked: "You were signed out elsewhere, or your password was changed or reset. Sign in again.",
  get csrf_origin_mismatch() {
    return `The request came from an address the API does not accept. Open ${PRODUCT} from its normal address; if you did, tell an admin (CHAT_UI_URL).`;
  },
  get link_invalid() {
    return `This set-password link is unknown, already used or expired. Ask your ${PRODUCT} admin for a new one.`;
  },
  password_policy: "The new password breaks the password policy.",
  get no_access_role() {
    return `Signed in, but you have no ${PRODUCT} role. Ask an admin to give you one in the Users page.`;
  },
  no_feature_role: "Signed in, but your role does not include this feature.",
  role_required: "Signed in, but this needs an admin role.",
};

/** The API's error body, for an ApiError. */
export function apiFailure(status: number, body: unknown, fallback: string): ApiFailure {
  const b = (body || {}) as { reason?: unknown; correlation_id?: unknown; username?: unknown; message?: unknown; detail?: unknown };
  const reason = typeof b.reason === "string" && /^[a-z0-9_]{3,40}$/.test(b.reason) ? b.reason : undefined;
  const correlationId = typeof b.correlation_id === "string" && /^[0-9a-f]{16}$/.test(b.correlation_id) ? b.correlation_id : undefined;
  return {
    status,
    reason,
    correlationId,
    username: typeof b.username === "string" ? redact(b.username, 120) : undefined,
    message: redact(typeof b.message === "string" ? b.message : typeof b.detail === "string" ? b.detail : fallback),
  };
}

/** The block "Copy diagnostics" puts on the clipboard. */
export function diagnosticsText(app: string, parts: { api?: ApiFailure | null; account?: string | null }): string {
  const lines = [
    `${PRODUCT} sign-in diagnostics (${app})`,
    `time_utc: ${new Date().toISOString()}`,
    `page: ${typeof location === "undefined" ? "unknown" : location.origin + location.pathname}`,
  ];
  if (parts.account) lines.push(`account: ${redact(parts.account, 120)}`);
  const a = parts.api;
  if (a) {
    lines.push(`api_status: ${a.status}`);
    if (a.reason) lines.push(`api_reason: ${a.reason}`, `api_hint: ${REASON_HINTS[a.reason] || ""}`);
    if (a.correlationId) lines.push(`api_correlation_id: ${a.correlationId}`);
    if (a.username) lines.push(`matched_username: ${a.username}`);
    lines.push(`api_message: ${redact(a.message, 400)}`);
  }
  lines.push("(no password or token included)");
  return redact(lines.join("\n"), 4000);
}
