// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { announceAuth, listenAuth } from "./broadcast";

// one shared "bus", like the browser's: a message reaches every other channel of the same name
const open = new Set<FakeChannel>();
class FakeChannel {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  readonly name: string;
  constructor(name: string) {
    this.name = name;
    open.add(this);
  }
  postMessage(data: unknown) {
    for (const c of open) if (c !== this && c.name === this.name) c.onmessage?.({ data });
  }
  close() {
    open.delete(this);
  }
}

afterEach(() => {
  open.clear();
  vi.unstubAllGlobals();
});

describe("scotri-auth broadcast", () => {
  it("tells other tabs about a sign-out and a sign-in, on the scotri-auth channel", () => {
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const heard: string[] = [];
    const stop = listenAuth((m) => heard.push(m));
    announceAuth("signed-out");
    announceAuth("signed-in");
    expect(heard).toEqual(["signed-out", "signed-in"]);
    stop();
    announceAuth("signed-out");
    expect(heard).toHaveLength(2);
  });

  it("ignores messages it does not know", () => {
    vi.stubGlobal("BroadcastChannel", FakeChannel);
    const heard = vi.fn();
    listenAuth(heard);
    new FakeChannel("scotri-auth").postMessage("something-else");
    expect(heard).not.toHaveBeenCalled();
  });

  it("does nothing where BroadcastChannel does not exist", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(() => announceAuth("signed-out")).not.toThrow();
    expect(() => listenAuth(() => {})()).not.toThrow();
  });
});
