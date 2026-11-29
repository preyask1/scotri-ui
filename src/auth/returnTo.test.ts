// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { currentReturnTo, safeReturnTo } from "./returnTo";

describe("return address across sign-in", () => {
  it("keeps the path, query and hash of a platform map lineage link", () => {
    const loc = { pathname: "/platform-map", search: "", hash: "#lineage/table/gold_table%3Ax?up=4" };
    expect(safeReturnTo(currentReturnTo(loc))).toBe("/platform-map#lineage/table/gold_table%3Ax?up=4");
  });

  it("keeps an inventory link's filters, sort and direction", () => {
    const loc = { pathname: "/platform-map", search: "", hash: "#inventory/tables?f.refresh=daily&sort=2&dir=-1" };
    expect(safeReturnTo(currentReturnTo(loc))).toBe("/platform-map#inventory/tables?f.refresh=daily&sort=2&dir=-1");
  });

  it("keeps a conversation path as before", () => {
    expect(safeReturnTo(currentReturnTo({ pathname: "/c/abc", search: "", hash: "" }))).toBe("/c/abc");
  });

  it("refuses anything that is not an in-app path", () => {
    for (const bad of [undefined, null, "", "https://evil.example/", "//evil.example/x", "/" + String.fromCharCode(92) + "evil.example", "c/abc"]) {
      expect(safeReturnTo(bad)).toBeNull();
    }
  });
});
