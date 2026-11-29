// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { OUTCOME_LABELS } from "../api/types";
import type { ReviewOutcome } from "../api/types";

// "Unreviewed" is dashed and neutral on purpose: it must never read as a pass.
const STYLES: Record<ReviewOutcome, string> = {
  unreviewed: "border border-dashed border-line-strong text-muted",
  upheld: "bg-ok/10 text-ok",
  partially_upheld: "bg-warn/15 text-warn",
  overturned: "bg-bad/15 text-bad ring-1 ring-bad/30",
};

export function OutcomeBadge({ outcome, small = false }: { outcome: ReviewOutcome; small?: boolean }) {
  return (
    <span
      className={`inline-block shrink-0 whitespace-nowrap rounded-full font-sans font-medium ${
        small ? "px-1.5 text-[10px]" : "px-2 py-0.5 text-xs"
      } ${STYLES[outcome]}`}
    >
      {OUTCOME_LABELS[outcome]}
    </span>
  );
}
