// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { contextTone, formatPercent, formatTokens, parseContext, shareOf } from "./contextUsage";

describe("formatTokens", () => {
  it("writes thousands as k and millions as M, one decimal", () => {
    expect(formatTokens(61_000)).toBe("61.0k");
    expect(formatTokens(24_000)).toBe("24.0k");
    expect(formatTokens(200_000)).toBe("200.0k");
    expect(formatTokens(1_200_000)).toBe("1.2M");
    expect(formatTokens(999_990)).toBe("1.0M");
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(0)).toBe("0");
  });
});

describe("formatPercent", () => {
  it("keeps a decimal under 10% and rounds above", () => {
    expect(formatPercent(2.4)).toBe("2.4%");
    expect(formatPercent(25)).toBe("25%");
    expect(formatPercent(30.5)).toBe("31%");
    expect(formatPercent(0)).toBe("0.0%");
  });

  it("gives a category's share of the whole window", () => {
    expect(formatPercent(shareOf(24_000, 1_000_000))).toBe("2.4%");
    expect(shareOf(5, 0)).toBe(0);
  });
});

describe("contextTone", () => {
  it("turns amber from 70% and red from 85%", () => {
    expect([0, 69.9, 70, 84.9, 85, 100].map(contextTone)).toEqual(["ok", "ok", "warn", "warn", "bad", "bad"]);
  });
});

describe("parseContext", () => {
  const full = {
    type: "context",
    tokens: 61_000,
    max_tokens: 200_000,
    percent: 30.5,
    categories: [
      { name: "Messages", tokens: 40_000, kind: "used" },
      { name: "Free space", tokens: 139_000, kind: "free" },
      { name: "Odd", tokens: -3, kind: "weird" },
      { tokens: 4 },
    ],
    memory_files: [{ name: "CLAUDE.md", type: "Project", tokens: 800 }, { type: "x" }],
  };

  it("reads a context object, dropping malformed categories and files", () => {
    const c = parseContext(full);
    expect(c?.tokens).toBe(61_000);
    expect(c?.categories.map((x) => [x.name, x.tokens, x.kind])).toEqual([
      ["Messages", 40_000, "used"],
      ["Free space", 139_000, "free"],
      ["Odd", 0, "used"],
    ]);
    expect(c?.memory_files).toEqual([{ name: "CLAUDE.md", type: "Project", tokens: 800 }]);
  });

  it("is null for anything that is not a context, and omits an absent file list", () => {
    expect(parseContext(null)).toBeNull();
    expect(parseContext({ tokens: 1 })).toBeNull();
    expect(parseContext({ tokens: 1, max_tokens: 0 })).toBeNull();
    expect(parseContext({ tokens: 10, max_tokens: 100, percent: 10, categories: [] })).toEqual({
      tokens: 10,
      max_tokens: 100,
      percent: 10,
      categories: [],
    });
  });
});
