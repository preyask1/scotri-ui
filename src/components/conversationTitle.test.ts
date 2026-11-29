// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import type { Conversation } from "../history/useHistoryStore";
import { conversationTitle } from "../history/conversationTitle";

const conv = (over: Partial<Conversation>, input = "first prompt", kind: "chat" | "engagement" = "chat"): Conversation => ({
  id: "c",
  updatedAt: 0,
  turns: [{ jobId: "j", kind, input, status: "succeeded", result: null, error: null, createdAt: 0 }],
  ...over,
});

describe("conversationTitle", () => {
  it("prefers the owner's own name", () => {
    expect(conversationTitle(conv({ customTitle: "Mine", title: "Theirs" }))).toBe("Mine");
  });
  it("then the name Scotri gave it", () => {
    expect(conversationTitle(conv({ title: "Doubled totals" }))).toBe("Doubled totals");
  });
  it("then the first prompt, or the ticket key", () => {
    expect(conversationTitle(conv({}))).toBe("first prompt");
    expect(conversationTitle(conv({}, "ACME-1", "engagement"))).toBe("Ticket: ACME-1");
  });
  it("has a name for an empty conversation", () => {
    expect(conversationTitle(conv({ turns: [] }))).toBe("New conversation");
  });
});
