// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// What this deployment is configured with at run time: how people sign in, and the product name and logo.
// The container writes /config.json from its environment when it starts (deploy/40-scotri-config.sh), so one
// image serves any environment, and any client's branding, without a rebuild.
// Without that file, VITE_AUTH_MODE applies. Dev auth is the default only in a dev server (`vite`); a
// production build without a valid mode signs in with Scotri's own username and password ("local"),
// never the shared token.
// The name and logo: /config.json's own values win (SCOTRI_UI_APP_NAME, SCOTRI_UI_LOGO_URL). Whatever it
// leaves unset comes from the API's public GET /v1/auth/config (the profile's display name and logo), so a
// deployment normally sets neither. Without both, the UI is "Scotri" with the Scotri mark.

import { API_BASE_URL } from "../api/scotriClient";
import { parseAppName, parseLogoUrl } from "../brand";
import type { Brand } from "../brand";

export type AuthMode = "local" | "dev";

interface RuntimeConfig extends Brand {
  mode: AuthMode;
}

const DEFAULT_MODE: AuthMode = import.meta.env.DEV ? "dev" : "local";
/** How long the first render waits for the API's branding before showing the defaults. */
const BRAND_TIMEOUT_MS = 1500;

/** "local" and "dev" as given; anything else (unset, misspelt, the retired "msal") is the safe default for this build. */
function parseMode(value: unknown): AuthMode {
  return value === "dev" || value === "local" ? value : DEFAULT_MODE;
}

let loaded: Promise<RuntimeConfig> | null = null;

/** Reads /config.json once; later callers share the result. A missing or unreadable file means the build's own defaults. */
export function loadRuntimeConfig(): Promise<RuntimeConfig> {
  loaded ??= read();
  return loaded;
}

async function read(): Promise<RuntimeConfig> {
  // Read on its own: holding `import.meta.env` as one object makes Vite inline every VITE_* variable into the bundle.
  const mode = parseMode(import.meta.env.VITE_AUTH_MODE);
  const runtime = await readJson("/config.json");
  const own = {
    mode: runtime?.authMode ? parseMode(runtime.authMode) : mode,
    appName: given(runtime?.appName),
    logoUrl: given(runtime?.logoUrl),
  };
  const api = own.appName === undefined || own.logoUrl === undefined ? await readApiBrand() : {};
  return {
    mode: own.mode,
    appName: parseAppName(own.appName ?? api.appName),
    logoUrl: parseLogoUrl(own.logoUrl ?? api.logoUrl),
  };
}

/** A setting that was actually given: a non-blank string, else undefined (so the next source applies). */
function given(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

/** The JSON object at `url`, or null when it is missing, not JSON or unreachable. */
async function readJson(url: string, signal?: AbortSignal): Promise<Partial<Record<string, unknown>> | null> {
  try {
    const res = await fetch(url, { cache: "no-store", headers: { Accept: "application/json" }, credentials: "omit", signal });
    if (!res.ok || !(res.headers.get("Content-Type") ?? "").includes("json")) return null;
    const body: unknown = await res.json();
    return body && typeof body === "object" ? (body as Partial<Record<string, unknown>>) : null;
  } catch {
    return null;
  }
}

/** The deployment's display name and logo from the API's public sign-in config; nothing if it is slow or down. */
async function readApiBrand(): Promise<{ appName?: string; logoUrl?: string }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), BRAND_TIMEOUT_MS);
  try {
    const c = await readJson(`${API_BASE_URL}/v1/auth/config`, abort.signal);
    return { appName: given(c?.display_name), logoUrl: given(c?.logo_url) };
  } finally {
    clearTimeout(timer);
  }
}
