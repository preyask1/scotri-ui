// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { AuthCard } from "./AuthCard";
import { LoginForm } from "./LoginForm";
import type { LoginResult } from "./authApi";
import { PRODUCT } from "../brand";

/** `/login`: what a signed-out visit to any address shows. `?returnTo=` is read by the provider, which
 * restores it (through safeReturnTo) once the person is in. */
export function LoginPage({ onSignedIn, notice }: { onSignedIn: (result: LoginResult) => void | Promise<void>; notice?: string | null }) {
  return (
    <AuthCard title={`Welcome to ${PRODUCT}`} subtitle={`Your read-only data-platform assistant. Sign in with your ${PRODUCT} username and password.`}>
      <LoginForm onSignedIn={onSignedIn} notice={notice} />
      <p className="mt-5 text-center text-xs leading-relaxed text-muted">Trouble signing in? Ask your {PRODUCT} admin for a reset link.</p>
    </AuthCard>
  );
}
