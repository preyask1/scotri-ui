// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { previousMessageOffset } from "./scrollTargets";

describe("previousMessageOffset", () => {
  it("picks the nearest message above the view", () => {
    expect(previousMessageOffset([-2000, -900, -300, 150, 800])).toBe(-300);
  });

  it("skips the message already at the top of the view, so each press goes one further", () => {
    // after a jump the target sits 16px below the top: the next press goes to the one before it
    expect(previousMessageOffset([-1200, 16])).toBe(-1200);
    expect(previousMessageOffset([-1200, -10])).toBe(-1200);
  });

  it("has nothing above in view or below it", () => {
    expect(previousMessageOffset([0, 400])).toBeNull();
    expect(previousMessageOffset([])).toBeNull();
  });
});
