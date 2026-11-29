// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// The product name and logo this deployment shows. They come from the engine's profile (GET /v1/auth/config),
// unless /config.json overrides them (SCOTRI_UI_APP_NAME, SCOTRI_UI_LOGO_URL; see src/auth/config.ts), so one
// image can be white-labelled per client. Without either the UI is plain "Scotri" with the Scotri mark.
//
// `PRODUCT` is a live binding: main.tsx calls `applyBrand` once, before the first render, and every
// component reads it while rendering. Do not read it into a module-level constant, which would be
// evaluated before the configuration arrives; use a function instead.

const DEFAULT_PRODUCT = "Scotri";
/** The favicon the page ships with; the logo URL replaces it as the tab icon. */
const DEFAULT_ICON = "/favicon.svg";
const MAX_NAME_LENGTH = 60;

export interface Brand {
  /** The display name, in place of "Scotri". */
  appName: string;
  /** An image to show in place of the Scotri mark, or null for the mark itself. */
  logoUrl: string | null;
}

/** The product name in UI copy. */
export let PRODUCT: string = DEFAULT_PRODUCT;
/** The deployment's own logo, or null when the Scotri mark is shown. */
export let LOGO_URL: string | null = null;

/** A display name as given: trimmed, one line, never empty, a sane length; anything else is "Scotri". */
export function parseAppName(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_PRODUCT;
  const name = value.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
  return name || DEFAULT_PRODUCT;
}

/** A logo address: a path on this origin or an http(s) URL; anything else (including data: and javascript:) is none. */
export function parseLogoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const url = value.trim();
  if (/^\/(?![/\\])/.test(url) || /^https?:\/\/[^\s]+$/i.test(url)) return url;
  return null;
}

/** Sets the brand and puts it on the page: the tab title, the tab icon and the application name. */
export function applyBrand(raw: { appName?: unknown; logoUrl?: unknown }): void {
  PRODUCT = parseAppName(raw.appName);
  LOGO_URL = parseLogoUrl(raw.logoUrl);
  if (typeof document === "undefined") return;
  document.title = PRODUCT;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="application-name"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "application-name";
    document.head.appendChild(meta);
  }
  meta.content = PRODUCT;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) {
    icon.href = LOGO_URL ?? DEFAULT_ICON;
    if (LOGO_URL) icon.removeAttribute("type");
  }
}
