// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Capabilities, EngagementKind } from "./api/types";
import { ScotriApiError } from "./api/types";

/**
 * The server's own reason when it turned a business user's message away, or null.
 * POST /v1/chat answers a prompt outside what a business user may ask (one person's data, a breakdown
 * fine enough to single people out, Scotri's internals) with a 422 whose `detail` is already plain
 * business language; POST /v1/engagements refuses them with a 403 worded the same way. Both are shown
 * as they are, not as an error. A 422 validation list (no plain `detail`) stays an error.
 */
/** The gate's rephrasings of a refused business prompt, to offer as chips; empty when there are none. */
export function refusalSuggestions(err: unknown, kind: EngagementKind, caps: Pick<Capabilities, "business_profile">): string[] {
  if (kind !== "chat" || businessRefusal(err, kind, caps) === null) return [];
  return (err as ScotriApiError).suggestions ?? [];
}

export function businessRefusal(err: unknown, kind: EngagementKind, caps: Pick<Capabilities, "business_profile">): string | null {
  if (!caps.business_profile || !(err instanceof ScotriApiError) || !err.detail) return null;
  if (kind === "chat" && err.status === 422) return err.detail;
  if (kind === "engagement" && err.status === 403) return err.detail;
  return null;
}
