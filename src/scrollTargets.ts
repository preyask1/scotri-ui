// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/**
 * Where "Previous message" goes: the nearest of your messages that starts above the view, given each
 * message's top relative to the view's top (negative = above it), in page order. Null when none is
 * above (the caller then goes to the very top). A message starting just a few pixels above counts as
 * the one being read, so a press moves on to the one before it instead of nudging the same bubble.
 */
export function previousMessageOffset(offsets: number[], slack = 24): number | null {
  let best: number | null = null;
  for (const top of offsets) if (top < -slack) best = top;
  return best;
}
