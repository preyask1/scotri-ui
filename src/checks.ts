// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { TurnChecks } from "./api/types";
import { PRODUCT } from "./brand";

interface CheckLine {
  /** "ok" is drawn in Verified teal, which means "this was checked" and nothing else (Scotri brand, Colour). */
  tone: "ok" | "warn";
  text: string;
  /** The longer explanation, on hover. */
  title: string;
}

/**
 * What a finished answer went through, in plain words (Scotri `checks`, domain/turn_checks.py). Only checks
 * that actually ran and reached a conclusion are listed: one that was skipped or broke says nothing, so a
 * missing line never reads as a pass. `business` drops the developer wording (evidence, transcript).
 */
export function checkLines(checks: TurnChecks | null | undefined, business = false, result?: string | null): CheckLine[] {
  if (!checks) return [];
  const lines: CheckLine[] = [];
  const n = checks.claims_checked;
  const counted = `${n} ${n === 1 ? "figure" : "figures"}`;
  if (checks.figures === "passed" && n > 0) {
    lines.push({
      tone: "ok",
      text: business ? "Figures checked against the data" : `${counted} checked`,
      title: business
        ? `Every number in this answer was found in the data ${PRODUCT} looked up for it.`
        : `Every number and table or file name in this answer (${counted}) was found in this run's own query results and reads.`,
    });
  } else if (checks.figures === "corrected") {
    lines.push({
      tone: "ok",
      text: business ? "Figures checked and corrected" : `${counted} checked, corrected once`,
      title: `Some figures weren't in the run's own results at first; ${PRODUCT} checked them again and rewrote the answer.`,
    });
  } else if (checks.figures === "noted") {
    lines.push({
      tone: "warn",
      text: "Some figures unconfirmed",
      title: `${PRODUCT} couldn't find every figure in its own results. The note at the end of the answer lists them.`,
    });
  }
  if (checks.verdict_downgraded || checks.verdict_check === "overturned") {
    lines.push({
      tone: "warn",
      text: "Second opinion disagreed",
      title: "A second check of the evidence didn't support the verdict, so it was changed to inconclusive. The answer's note says why.",
    });
  } else if (checks.verdict_check === "weakened") {
    lines.push({
      tone: "warn",
      text: "Verdict holds, with caveats",
      title: "A second check of the evidence supports the verdict less strongly. The answer's note says why.",
    });
  } else if (checks.verdict_check === "upheld") {
    lines.push({
      tone: "ok",
      text: "Verdict confirmed by a second check",
      title: "A second model read the same evidence on its own and reached the same verdict.",
    });
  }
  if (rebuttalRanNoCheck(result)) {
    lines.push({
      tone: "warn",
      text: "Rebuttal ran no new check",
      title:
        `The second opinion questioned the verdict and ${PRODUCT} got one turn to run the missing check, but it kept or changed the verdict without running a new query or read. The Verdict check note at the end of the answer has the full reason.`,
    });
  }
  return lines;
}

/**
 * Whether the answer's **Verdict check** note (Scotri verdict_verifier.verification_note) says the rebuttal
 * turn ran no new check: the case a reviewer most needs to notice. Only that opening is read, never the
 * rest of the reason, and only inside the note, so the agent's own words can't trigger it.
 */
function rebuttalRanNoCheck(result: string | null | undefined): boolean {
  if (!result) return false;
  const note = result.lastIndexOf("**Verdict check:**");
  return note >= 0 && /rebuttal turn that ran no new check/.test(result.slice(note));
}
