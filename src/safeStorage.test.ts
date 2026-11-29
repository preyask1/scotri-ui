// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readStorage, removeStorage, writeStorage } from "./safeStorage";
import { isTerminalStatus } from "./api/types";

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  failWrites = false;
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.failWrites) throw new DOMException("full", "QuotaExceededError");
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
}

const blocked = () => {
  throw new DOMException("blocked", "SecurityError");
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as { localStorage?: Storage }).localStorage;
  delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
});

describe("safe storage", () => {
  it("reads and writes through to the store", () => {
    const session = new MemoryStorage();
    vi.stubGlobal("sessionStorage", session);
    expect(writeStorage("session", "scotri.devSignedOut", "t")).toBe(true);
    expect(readStorage("session", "scotri.devSignedOut")).toBe("t");
    removeStorage("session", "scotri.devSignedOut");
    expect(session.length).toBe(0);
  });

  it("turns blocked storage into nothing stored instead of throwing", () => {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: blocked });
    Object.defineProperty(globalThis, "sessionStorage", { configurable: true, get: blocked });
    expect(readStorage("local", "scotri.theme")).toBeNull();
    expect(writeStorage("session", "scotri.devSignedOut", "t")).toBe(false);
    expect(() => removeStorage("local", "scotri.theme")).not.toThrow();
  });

  it("reports a full quota as a failed write", () => {
    const local = new MemoryStorage();
    local.failWrites = true;
    vi.stubGlobal("localStorage", local);
    expect(writeStorage("local", "scotri.effort", "high")).toBe(false);
  });
});

describe("isTerminalStatus", () => {
  it("treats every status but queued and running as finished, including new ones", () => {
    expect(isTerminalStatus("queued")).toBe(false);
    expect(isTerminalStatus("running")).toBe(false);
    for (const s of ["succeeded", "failed", "cancelled", "incomplete", "expired"]) expect(isTerminalStatus(s)).toBe(true);
  });
});
