// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ReactNode } from "react";
import { BrandMark } from "../components/BrandMark";

/** The centred card the sign-in, set-password and change-password screens share. */
export function AuthCard({ title, subtitle, busy = false, children }: { title: string; subtitle?: ReactNode; busy?: boolean; children?: ReactNode }) {
  return (
    <div className="ambient flex min-h-dvh items-center justify-center bg-canvas px-4 py-8 text-fg">
      <main className="animate-pop-in w-full max-w-sm rounded-3xl border border-line bg-surface p-8 shadow-pop">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-canvas shadow-card">
          <BrandMark size={30} state={busy ? "aperture" : undefined} />
        </div>
        <h1 className="text-center font-display text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mb-6 mt-2 text-center text-sm leading-relaxed text-muted">{subtitle}</p>}
        {children}
      </main>
    </div>
  );
}
