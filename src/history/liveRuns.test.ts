// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { stepLabel } from "./liveRuns";

describe("stepLabel", () => {
  it("uses plain words and never a tool's input", () => {
    expect(stepLabel("Skill", "jira-intake")).toBe("Using jira-intake");
    expect(stepLabel("Bash", null)).toBe("Running a command");
    expect(stepLabel("mcp__x__y", null)).toBe("Checking a connected system");
    expect(stepLabel("Mystery", null)).toBe("Working");
  });
});
