// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// The one place a refused session is handled. api/scotriClient.ts `send()` calls `handleSessionExpired()`
// on a 401 whose reason is session_missing, session_expired or session_revoked. Under local sign-in the
// provider has registered a handler that opens the re-login overlay over the current page and resolves
// true once the person is signed in again, and `send()` then retries the call. Any other 401 (and every
// 401 without a handler, as in dev mode) goes to `onUnauthorized` listeners instead, which is how the dev
// token box opens.

/** What `token` holds under local sign-in: a signed-in session whose credential is the HttpOnly cookie. It
 * is not a secret and is never sent; api/scotriClient.ts `send()` leaves the Authorization header out for it
 * (and for an empty token), so the many `if (!token)` guards across the app keep meaning "signed in". */
export const COOKIE_SESSION = "cookie-session";

type SessionHandler = () => Promise<boolean>;

let handler: SessionHandler | null = null;
// Calls that fail while the overlay is open all wait on the same sign-in.
let pending: Promise<boolean> | null = null;
const listeners = new Set<(reason: string | undefined) => void>();

/** The reasons (Scotri's API contract) that mean "sign in again", as opposed to a refusal of this request. */
export const isSessionReason = (reason: string | undefined): boolean => typeof reason === "string" && reason.startsWith("session_");

export function setSessionExpiredHandler(next: SessionHandler | null): void {
  handler = next;
  if (!next) pending = null;
}

/** Resolves true when the person signed in again (retry the call); false when there is nobody to ask. */
export function handleSessionExpired(): Promise<boolean> {
  if (!handler) return Promise.resolve(false);
  pending ??= handler().finally(() => {
    pending = null;
  });
  return pending;
}

/** Called for a 401 that the session handler did not take. Returns the unsubscribe. */
export function onUnauthorized(listener: (reason: string | undefined) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitUnauthorized(reason: string | undefined): void {
  for (const l of [...listeners]) l(reason);
}
