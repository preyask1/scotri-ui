// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.resetModules();
});

describe("wipeLocalData", () => {
  it("removes the app's keys from both stores, keeps everyone else's, and marks the page as signed out", async () => {
    const { localDataWiped, wipeLocalData } = await import("./localData");
    localStorage.setItem("scotri.conversations:alice", "[]");
    localStorage.setItem("scotri.pinned", "[]");
    localStorage.setItem("scotri.theme", "dark");
    localStorage.setItem("other.app", "keep");
    sessionStorage.setItem("scotri.devSignedOut", "t");
    sessionStorage.setItem("scotri-admin.token", "the admin panel's own"); // a separate page: not this app's to clear
    sessionStorage.setItem("other.cache", "another app's own");
    expect(localDataWiped()).toBe(false);

    wipeLocalData();

    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem("other.app")).toBe("keep");
    expect(sessionStorage.getItem("scotri.devSignedOut")).toBeNull();
    expect(sessionStorage.getItem("other.cache")).not.toBeNull();
    expect(sessionStorage.getItem("scotri-admin.token")).not.toBeNull();
    expect(localDataWiped()).toBe(true);
  });
});
