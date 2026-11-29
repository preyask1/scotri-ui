// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Scotri's own sign-in endpoints (plan §7a). These go straight to fetch, not through api/scotriClient.ts
// `send()`: a wrong password or an expired link is an answer to show on the form, not a lost session to
// re-login for. The session itself is an HttpOnly cookie the API sets; nothing here can read or keep it.
import { API_BASE_URL } from "../api/scotriClient";
import type { Me } from "../api/types";
import { PRODUCT } from "../brand";

export class AuthApiError extends Error {
  readonly status: number;
  /** One of the §7a reason codes, when the API sent one. */
  readonly reason?: string;
  readonly retryAfterSeconds?: number;
  readonly problems: string[];
  readonly correlationId?: string;

  constructor(status: number, message: string, extra: { reason?: string; retryAfterSeconds?: number; problems?: string[]; correlationId?: string } = {}) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
    this.reason = extra.reason;
    this.retryAfterSeconds = extra.retryAfterSeconds;
    this.problems = extra.problems ?? [];
    this.correlationId = extra.correlationId;
  }
}

async function call(path: string, init: { method?: string; body?: unknown } = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: init.method ?? "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json", ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new AuthApiError(0, `Could not reach the ${PRODUCT} server. Check your connection and try again.`);
  }
  if (res.ok) return res;
  let body: { message?: unknown; detail?: unknown; reason?: unknown; retry_after_seconds?: unknown; problems?: unknown; correlation_id?: unknown } = {};
  try {
    body = await res.json();
  } catch {
    // not JSON
  }
  const retry = typeof body.retry_after_seconds === "number" ? body.retry_after_seconds : Number(res.headers.get("Retry-After")) || undefined;
  throw new AuthApiError(
    res.status,
    typeof body.message === "string" ? body.message : typeof body.detail === "string" ? body.detail : `Request failed with status ${res.status}`,
    {
      reason: typeof body.reason === "string" ? body.reason : undefined,
      retryAfterSeconds: retry,
      problems: Array.isArray(body.problems) ? body.problems.filter((p): p is string => typeof p === "string") : [],
      correlationId: typeof body.correlation_id === "string" ? body.correlation_id : undefined,
    },
  );
}

export interface LoginResult {
  display_name: string;
  must_change_password?: boolean;
}

export async function login(username: string, password: string, remember: boolean): Promise<LoginResult> {
  return (await (await call("/v1/auth/login", { method: "POST", body: { username, password, remember } })).json()) as LoginResult;
}

export async function logout(): Promise<void> {
  await call("/v1/auth/logout", { method: "POST" });
}

export async function logoutAll(): Promise<void> {
  await call("/v1/auth/logout-all", { method: "POST" });
}

/** Signed in: other sessions are revoked, this one is rotated. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await call("/v1/auth/password", { method: "POST", body: { current_password: currentPassword, new_password: newPassword } });
}

/** The link's token is the credential: a 200 signs the person in. */
export async function setPassword(token: string, newPassword: string): Promise<{ display_name: string }> {
  return (await (await call("/v1/auth/set-password", { method: "POST", body: { token, new_password: newPassword } })).json()) as { display_name: string };
}

interface PublicAuthConfig {
  auth_mode?: "local" | "dev";
  password_min_length: number;
  remember_me_days: number;
}

export const DEFAULT_AUTH_CONFIG: PublicAuthConfig = { password_min_length: 6, remember_me_days: 30 };

/** GET /v1/auth/config; the plan's defaults when the API doesn't answer, so the form still works. */
export async function getAuthConfig(): Promise<PublicAuthConfig> {
  try {
    const c = (await (await call("/v1/auth/config")).json()) as Partial<PublicAuthConfig>;
    return {
      auth_mode: c.auth_mode,
      password_min_length: typeof c.password_min_length === "number" ? c.password_min_length : DEFAULT_AUTH_CONFIG.password_min_length,
      remember_me_days: typeof c.remember_me_days === "number" ? c.remember_me_days : DEFAULT_AUTH_CONFIG.remember_me_days,
    };
  } catch {
    return DEFAULT_AUTH_CONFIG;
  }
}

/** The session, as GET /v1/me answers it. Throws AuthApiError (401 = signed out). */
export async function getSession(): Promise<Me> {
  return (await (await call("/v1/me")).json()) as Me;
}

/** The one-time link's token, from `#token=…` (the fragment keeps it out of server logs and referrers). */
export function tokenFromHash(hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, "")).get("token")?.trim() ?? "";
}

/** The sentence the login form shows for a refused sign-in. */
export function loginErrorMessage(e: unknown): string {
  if (!(e instanceof AuthApiError)) return "Something went wrong. Try again.";
  if (e.reason === "account_locked" || e.status === 429) {
    const minutes = Math.max(1, Math.ceil((e.retryAfterSeconds ?? 60) / 60));
    return `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  }
  if (e.reason === "account_disabled") return `Your account is disabled. Contact your ${PRODUCT} admin.`;
  if (e.reason === "invalid_credentials" || e.status === 401) return "Username or password is incorrect.";
  if (e.reason === "csrf_origin_mismatch") return `${PRODUCT} doesn't accept sign-in from this address. Open ${PRODUCT} from its usual link.`;
  return e.message;
}
