// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { createContext, useContext } from "react";
import type { AuthMode } from "./config";

export interface AuthContextValue {
  mode: AuthMode;
  /** The Bearer token for the Scotri API in dev mode (the shared dev token). COOKIE_SESSION (a marker, never sent) under
   * local sign-in: the session is an HttpOnly cookie the browser sends itself, and the app never holds a token. */
  token: string;
  /** Dev mode only: replace the shared token. A no-op under local sign-in. */
  setToken: (token: string) => void;
  /** Whether a person is signed in (dev: a token is set; local: the session is valid). */
  hasToken: boolean;
  /** Local: the signed-in person's display name; empty in dev mode. */
  account: string;
  /** Who is signed in, stable across sessions: keys this person's local history. Local: the user's subject; dev: "dev". */
  accountId: string;
  /** Local: the login name. */
  username?: string;
  /** Local: the roles shown as a badge in the account menu. */
  roles?: string[];
  signOut: () => void;
  /** Local: ends every session of this person, on every device. */
  signOutEverywhere?: () => void;
  /** Local: Settings → Account. Rejects with an AuthApiError (invalid_credentials, password_policy). */
  changePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthRoot");
  return ctx;
}
