// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Where to come back to after the sign-in page. A signed-out visit to any address goes to
// /login?returnTo=<that address>, and the app's own address (path, query and hash) is restored from it
// after sign-in: a shared link keeps its meaning in the hash (a platform map view:
// /platform-map#lineage/table/gold_table%3Ax?up=4).

/** The page the user is on now, hash included. */
export function currentReturnTo(loc: Pick<Location, "pathname" | "search" | "hash"> = window.location): string {
  return loc.pathname + loc.search + loc.hash;
}

/** `returnTo` as an in-app address, or null when it isn't one: only a path starting with a single "/" is
 * restored, so a crafted link can't send the user anywhere else. */
export function safeReturnTo(state: string | undefined | null): string | null {
  if (!state || !state.startsWith("/") || state.startsWith("//") || state.startsWith("/\\")) return null;
  return state;
}
