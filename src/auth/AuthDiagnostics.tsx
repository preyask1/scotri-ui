// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { REASON_HINTS, diagnosticsText, type ApiFailure } from "./signin-diagnostics";

/** Why a request was refused, as codes an operator can look up, and a button that copies them. Never a
 * token or a password: diagnosticsText strips anything token-shaped. */
export function AuthDiagnostics({ api, account }: { api?: ApiFailure | null; account?: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!api) return null;
  const copy = async () => {
    const text = diagnosticsText("chat UI", { api, account });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      window.prompt("Copy these diagnostics:", text);
    }
  };
  const rows: [string, string | undefined][] = [
    ["API status", String(api.status)],
    ["API reason", api.reason],
    ["API correlation id", api.correlationId],
    ["Matched username", api.username],
  ];
  const hint = api.reason ? REASON_HINTS[api.reason] : undefined;
  return (
    <section aria-label="Sign-in diagnostics" className="mt-4 rounded-2xl border border-line bg-canvas px-4 py-3 text-left text-xs">
      <h2 className="mb-2 text-[13px] font-semibold">Sign-in diagnostics</h2>
      <dl className="space-y-1">
        {rows
          .filter(([, v]) => v)
          .map(([label, value]) => (
            <div key={label} className="flex gap-2">
              <dt className="w-32 shrink-0 text-muted">{label}</dt>
              <dd className="break-all font-mono">{value}</dd>
            </div>
          ))}
      </dl>
      {hint && <p className="mt-2 text-bad">{hint}</p>}
      <button type="button" onClick={copy} className="btn mt-3 h-8 px-3 text-xs">
        {copied ? "Copied" : "Copy diagnostics"}
      </button>
    </section>
  );
}
