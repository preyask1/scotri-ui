// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/** True for the platform map's address (`/platform-map`, with or without a trailing slash). */
export const isPlatformMapPath = (pathname: string): boolean => /^\/platform-map\/?$/.test(pathname)

/** True for a link to this origin's platform map, relative or absolute (Scotri's platform-map-link prints the absolute one). */
export function isPlatformMapHref(href: string | undefined, origin = window.location.origin): boolean {
  if (!href) return false
  try {
    const url = new URL(href.trim(), origin)
    return url.origin === origin && isPlatformMapPath(url.pathname)
  } catch {
    return false
  }
}
