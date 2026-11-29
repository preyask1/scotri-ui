// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useAuth } from "./auth/AuthContext";
import { PLATFORM_MAP_API_URL } from "./api/scotriClient";
import { COOKIE_SESSION, handleSessionExpired } from "./auth/sessionExpiry";
import { addDownloadButton, blobScriptUrl, prepareMapHtml } from "./platformMapHtml";
import { PRODUCT } from "./brand";

/**
 * The onboarding platform map at `/platform-map`, behind the same sign-in as the app. It fetches the
 * built page (`GET /v1/platform-map`) and writes it into this document, so the
 * map's own `#lineage/...` and `#inventory/...` routing, history and "Copy link" keep working on this
 * address. Local sign-in is the session cookie, sent with no Authorization header; the dev token is sent
 * as a Bearer. The hash is never touched here: the login page's `returnTo` restores it after sign-in
 * (auth/returnTo.ts). Rendered inside AuthRoot, so by now there is a session (or a dev token to ask for).
 */
export function PlatformMapRoute() {
  const { token, hasToken, setToken, mode } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (!hasToken) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const get = () =>
          fetch(PLATFORM_MAP_API_URL, {
            credentials: "same-origin",
            headers: token && token !== COOKIE_SESSION ? { Authorization: `Bearer ${token}` } : {},
            signal: ctrl.signal,
          });
        let res = await get();
        // the session ended while the map was open: sign in again in the overlay, then ask once more
        if (res.status === 401 && (await handleSessionExpired())) res = await get();
        if (!res.ok) {
          let detail = `HTTP ${res.status}`;
          try {
            const body = (await res.json()) as { detail?: string; message?: string };
            detail = body.detail || body.message || detail;
          } catch {
            /* not JSON */
          }
          setError(res.status === 401 || res.status === 403 ? `That sign-in wasn't accepted by ${PRODUCT}.` : detail);
          return;
        }
        const html = await res.text();
        if (ctrl.signal.aborted) return;
        document.open();
        document.write(prepareMapHtml(html, blobScriptUrl)); // its inline code would break this origin's CSP
        document.close();
        addDownloadButton(document, html);
      } catch (e) {
        if (!ctrl.signal.aborted) setError(`The ${PRODUCT} API didn't answer. Check that it is running, then reload.`);
        void e;
      }
    })();
    return () => ctrl.abort();
  }, [token, hasToken]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim().replace(/^bearer\s+/i, "");
    if (v) setToken(v);
  };

  return (
    <div className="ambient flex min-h-dvh items-center justify-center bg-canvas px-4 text-fg">
      <main className="w-full max-w-sm rounded-3xl border border-line bg-surface p-8 shadow-pop">
        <h1 className="font-display text-xl font-semibold tracking-tight">Acme Data Platform Map</h1>
        {!hasToken && mode === "dev" ? (
          <form onSubmit={submit} className="mt-4 grid gap-3">
            <p className="text-sm text-muted">Dev sign-in: paste the {PRODUCT} dev token.</p>
            <input
              type="password"
              autoComplete="off"
              aria-label="Bearer token"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="h-10 rounded-lg border border-line bg-canvas px-3 text-sm"
            />
            <button className="btn btn-primary h-10" type="submit">
              Open
            </button>
          </form>
        ) : error ? (
          <p role="alert" className="mt-3 text-sm text-bad">
            {error}
          </p>
        ) : (
          <p role="status" className="mt-3 text-sm text-muted">
            Loading the map…
          </p>
        )}
      </main>
    </div>
  );
}
