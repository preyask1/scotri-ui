// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { TurnChecks } from "./api/types";
import { checkLines } from "./checks";

const checks = (over: Partial<TurnChecks>): TurnChecks => ({
  figures: "passed",
  claims_checked: 12,
  verdict_check: null,
  verdict_downgraded: false,
  ...over,
});

describe("checkLines (Scotri checks on an answer)", () => {
  it("says nothing without checks, or when none concluded", () => {
    expect(checkLines(undefined)).toEqual([]);
    expect(checkLines(null)).toEqual([]);
    for (const figures of ["skipped", "error", "cancelled"] as const) {
      expect(checkLines(checks({ figures, verdict_check: "error" }))).toEqual([]);
    }
    expect(checkLines(checks({ claims_checked: 0 }))).toEqual([]); // nothing to check is not "checked"
  });

  it("reports passed and corrected figures in Verified teal, with the count for a developer", () => {
    expect(checkLines(checks({}))).toMatchObject([{ tone: "ok", text: "12 figures checked" }]);
    expect(checkLines(checks({ claims_checked: 1 }))[0].text).toBe("1 figure checked");
    expect(checkLines(checks({ figures: "corrected" }))).toMatchObject([{ tone: "ok", text: "12 figures checked, corrected once" }]);
    expect(checkLines(checks({ figures: "noted" }))).toMatchObject([{ tone: "warn" }]);
  });

  it("words it for a business user without counts or internals", () => {
    const [line] = checkLines(checks({}), true);
    expect(line.text).toBe("Figures checked against the data");
    expect(line.title).not.toMatch(/table|file|query/i);
  });

  it("reports the second opinion on the verdict", () => {
    expect(checkLines(checks({ verdict_check: "upheld" }))[1]).toMatchObject({ tone: "ok", text: "Verdict confirmed by a second check" });
    expect(checkLines(checks({ verdict_check: "weakened" }))[1]).toMatchObject({ tone: "warn" });
    expect(checkLines(checks({ verdict_check: "overturned" }))[1].text).toBe("Second opinion disagreed");
    // an upheld verdict at low confidence still downgrades it: that wins over "upheld"
    expect(checkLines(checks({ verdict_check: "upheld", verdict_downgraded: true }))[1].text).toBe("Second opinion disagreed");
  });


});
