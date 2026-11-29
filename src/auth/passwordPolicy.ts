// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import { DEFAULT_AUTH_CONFIG, getAuthConfig } from "./authApi";
import type { AuthApiError } from "./authApi";

export const PASSWORD_MAX_LENGTH = 128;

/** The policy's minimum length, from GET /v1/auth/config (6, the API's minimum, until it answers). */
export function useMinPasswordLength(): number {
  const [min, setMin] = useState(DEFAULT_AUTH_CONFIG.password_min_length);
  useEffect(() => {
    let cancelled = false;
    void getAuthConfig().then((c) => !cancelled && setMin(c.password_min_length));
    return () => {
      cancelled = true;
    };
  }, []);
  return min;
}

/** What the server said was wrong with a refused new password: its `problems`, which also mark the
 * "common password" line (that one can only be judged by the server, against its list). */
export function policyProblems(e: AuthApiError | null): { list: string[]; common: boolean } {
  const list = e?.reason === "password_policy" ? e.problems : [];
  return { list, common: list.some((p) => /common/i.test(p)) };
}
