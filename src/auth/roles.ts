// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/** A role as a short label: "scotri.admin" is "Admin"; a custom role keeps its own name. */
export function roleLabel(role: string): string {
  const name = role.replace(/^scotri\./, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const ROLE_ORDER = ["scotri.admin", "scotri.developer", "scotri.user"];

/** The one role the badge shows: the most privileged of the built-in ones, else the first. */
export function primaryRole(roles: string[] | undefined): string | null {
  if (!roles || roles.length === 0) return null;
  return ROLE_ORDER.find((r) => roles.includes(r)) ?? roles[0];
}
