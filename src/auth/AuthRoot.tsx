// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ReactNode } from "react";
import { DevAuthProvider } from "./DevAuthProvider";
import { LocalAuthProvider } from "./LocalAuthProvider";
import type { AuthMode } from "./config";

/** Renders the app inside this deployment's sign-in (auth/config.ts picks the mode). */
export function AuthRoot({ mode, children }: { mode: AuthMode; children: ReactNode }) {
  if (mode === "dev") return <DevAuthProvider>{children}</DevAuthProvider>;
  return <LocalAuthProvider>{children}</LocalAuthProvider>;
}
