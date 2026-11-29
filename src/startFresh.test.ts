// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { keysFromPrompt, keysMissingFromPrompt, parseRecallKeys } from "./startFresh";

describe("keysMissingFromPrompt", () => {
  it("lists the keys the message doesn't name, matching case-insensitively", () => {
    expect(keysMissingFromPrompt(["PROJ-7128", "PROJ-7104"], "investigate proj-7128")).toEqual(["PROJ-7104"]);
    expect(keysMissingFromPrompt(["PROJ-7128"], "investigate")).toEqual(["PROJ-7128"]);
    expect(keysMissingFromPrompt([], "investigate")).toEqual([]);
  });

  it("finds a key past the server's three-ticket prefetch cap", () => {
    expect(keysMissingFromPrompt(["PROJ-4"], "PROJ-1 PROJ-2 PROJ-3 PROJ-4")).toEqual([]);
  });
});

describe("Start fresh keys", () => {
  it("pre-fills with every ticket key in the prompt, up to the server's cap", () => {
    expect(keysFromPrompt("Why is PROJ-7128 back? Compare with PROJ-7104 and PROJ-7128.")).toEqual(["PROJ-7128", "PROJ-7104"]);
    const many = Array.from({ length: 12 }, (_, i) => `PROJ-${100 + i}`).join(" ");
    expect(keysFromPrompt(many)).toHaveLength(10);
    expect(keysFromPrompt("a UTF-8 question")).toEqual([]);
  });

  it("reads typed keys split on commas or spaces, upper-cased, once each", () => {
    expect(parseRecallKeys(" proj-7128, PROJ-7104;proj-7128\nPROJ-7 ")).toEqual(["PROJ-7128", "PROJ-7104", "PROJ-7"]);
    expect(parseRecallKeys("")).toEqual([]);
  });

  it("passes a malformed key through, so the server's 422 says what is wrong", () => {
    expect(parseRecallKeys("DP2057")).toEqual(["DP2057"]);
  });
});
