// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { checkLines } from "../checks";
import type { TurnChecks } from "../api/types";
import { Icon } from "./ui";

/** A slim row under an answer saying which checks it passed. Nothing at all when none concluded. */
export function ChecksStrip({
  checks,
  business,
  result,
}: {
  checks: TurnChecks | null | undefined;
  business?: boolean;
  /** The answer, for the one thing its Verdict check note adds: a rebuttal that ran no new check. */
  result?: string | null;
}) {
  const lines = checkLines(checks, business, result);
  if (lines.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" aria-label="Checks on this answer" data-no-copy>
      {lines.map((line) => (
        <li
          key={line.text}
          title={line.title}
          className={`flex items-center gap-1.5 ${line.tone === "ok" ? "text-ok" : "text-warn"}`}
        >
          <Icon name={line.tone === "ok" ? "check" : "alert"} className="h-3.5 w-3.5" />
          {line.text}
        </li>
      ))}
    </ul>
  );
}
