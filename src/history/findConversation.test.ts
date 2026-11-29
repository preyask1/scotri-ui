// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { findConversation } from "./useHistoryStore";
import type { Conversation } from "./useHistoryStore";

describe("findConversation", () => {
  const local1: Conversation = { id: "browser-id", serverConversationId: "srv-1", turns: [{ jobId: "job-1" } as Conversation["turns"][number]], updatedAt: 1 };
  it("matches the browser id, then the server conversation id, then a job id", () => {
    expect(findConversation([local1], "browser-id")).toBe(local1);
    expect(findConversation([local1], "srv-1")).toBe(local1);
    expect(findConversation([local1], "job-1")).toBe(local1);
    expect(findConversation([local1], "other")).toBeUndefined();
  });
});
