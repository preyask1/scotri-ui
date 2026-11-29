// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { AuthContext } from "./AuthContext";
import { wipeLocalData } from "./localData";
import { readStorage, removeStorage, writeStorage } from "../safeStorage";

// Set by a sign-out, for this tab: the reload after it must not sign straight back in with the
// .env.local token. Pasting a token clears it; a new tab starts without it.
const SIGNED_OUT_KEY = "scotri.devSignedOut";

// The token is kept in memory only: a reload asks for it again (or re-reads .env.local).
function readInitialToken(): string {
  // Only a dev server reads the token from .env.local; a production build drops this branch, token included.
  const envToken = import.meta.env.DEV ? import.meta.env.VITE_DEV_AUTH_TOKEN : undefined;
  if (readStorage("session", SIGNED_OUT_KEY)) return "";
  return typeof envToken === "string" ? envToken : "";
}

/** Dev-only auth: one shared static Bearer token (Scotri's SCOTRI_AUTH_MODE=dev). */
export function DevAuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string>(readInitialToken);

  const value = useMemo(() => {
    return {
      mode: "dev" as const,
      token,
      setToken: (next: string) => {
        if (next.trim()) removeStorage("session", SIGNED_OUT_KEY);
        setTokenState(next);
      },
      hasToken: token.trim().length > 0,
      account: "",
      accountId: "dev",
      signOut: () => {
        wipeLocalData();
        writeStorage("session", SIGNED_OUT_KEY, "1");
        // reload so the previous person's conversations leave memory too, not just storage
        window.location.reload();
      },
    };
  }, [token]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
