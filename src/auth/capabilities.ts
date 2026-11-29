// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { createContext, useContext } from "react";
import type { Capabilities } from "../api/types";

/** Everything allowed: what a server older than roles (no /v1/me) gave every caller. */
export const ALL_CAPABILITIES: Capabilities = {
  admin: false,
  developer: true,
  role: "developer",
  business_profile: false,
  steps: true,
  review: true,
  assigned_reviews: true,
  learnings: true,
  usage: true,
  review_any: false,
  read_any_history: false,
  team_learnings: false,
  // a server older than feedback has no such routes, so none of its controls show
  feedback: false,
  feedback_all: false,
  feedback_triage: false,
};

/** Nothing allowed: shown until /v1/me answers, so a controls-for-everyone flash never appears. */
export const NO_CAPABILITIES: Capabilities = {
  admin: false,
  developer: false,
  role: "business_user",
  // not known until /v1/me answers: keep the default wording rather than flash the business one
  business_profile: false,
  steps: false,
  review: false,
  assigned_reviews: false,
  learnings: false,
  usage: false,
  review_any: false,
  read_any_history: false,
  team_learnings: false,
  feedback: false,
  feedback_all: false,
  feedback_triage: false,
};

/** What the signed-in caller may do (GET /v1/me), so the UI shows only what applies. Hiding a control
 * is only UX: Scotri enforces each capability on its own route. */
export const CapabilitiesContext = createContext<Capabilities>(ALL_CAPABILITIES);

export function useCapabilities(): Capabilities {
  return useContext(CapabilitiesContext);
}
