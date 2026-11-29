// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { LOGO_URL } from "../brand";
import { ScotriMark } from "./ScotriMark";
import type { ScotriMarkState } from "./ScotriMark";

/**
 * The deployment's logo: its own image when SCOTRI_UI_LOGO_URL is set (src/brand.ts), the Scotri mark
 * otherwise. For the places that show who the product is (sidebar, sign-in, empty state); the mark's
 * animations (thinking, sound cues) stay on ScotriMark, which they belong to. A custom logo only
 * takes the two states that carry meaning here: grey when the API is unreachable, a slow fade while
 * waiting on an answer.
 */
export function BrandMark({
  size = 24,
  className = "",
  state,
  healthy,
}: {
  size?: number;
  className?: string;
  state?: ScotriMarkState;
  healthy?: boolean | null;
}) {
  if (!LOGO_URL) return <ScotriMark size={size} className={className} state={state} healthy={healthy} />;
  const classes = [
    "object-contain",
    healthy === false ? "grayscale" : "",
    state && state !== "trace" && state !== "settle" ? "animate-breathe" : "",
    className,
  ];
  return <img src={LOGO_URL} alt="" aria-hidden width={size} height={size} className={classes.filter(Boolean).join(" ")} style={{ width: size, height: size }} />;
}
