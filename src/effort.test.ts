// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startChat, startEngagement } from "./api/scotriClient";
import type { Effort } from "./api/types";
import { ScotriApiError } from "./api/types";
import { effortForTurn, effortToSend, isHighEffort, newConversationEffort, saveEffort } from "./effort";
import { branchTurns, mergeServerTurns, serverTurn } from "./history/branches";
import type { Conversation, Turn } from "./history/useHistoryStore";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
  };
  vi.stubGlobal("localStorage", storage);
  return data;
}

afterEach(() => vi.unstubAllGlobals());

describe("effort in requests", () => {
  const sentBody = async (call: () => Promise<unknown>, fetchMock = vi.fn()) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ job_id: "j", effort: "medium" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await call();
    return JSON.parse(fetchMock.mock.calls[0][1].body as string);
  };

  it("startChat sends effort only when set", async () => {
    expect(await sentBody(() => startChat("t", "hi", { effort: "high" }))).toEqual({ prompt: "hi", effort: "high" });
    expect(await sentBody(() => startChat("t", "hi", {}))).toEqual({ prompt: "hi" });
  });

  it("startEngagement sends effort only when set", async () => {
    expect(await sentBody(() => startEngagement("t", "ACME-1", [], { effort: "max" }))).toEqual({ ticket_key: "ACME-1", effort: "max" });
    expect(await sentBody(() => startEngagement("t", "ACME-1", ["u1"]))).toEqual({ ticket_key: "ACME-1", attachment_ids: ["u1"] });
  });

  it("surfaces the API's message for a 422 on effort", async () => {
    const msg = "effort must be one of low, medium, high, xhigh, max";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: msg }), { status: 422 })));
    const err = await startChat("t", "hi", { effort: "high" }).catch((e) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    expect(err.status).toBe(422);
    expect(err.message).toBe(msg);
  });
});

describe("stored default", () => {
  beforeEach(() => fakeStorage());




  it("falls back to medium, and does not throw, when storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(() => saveEffort("high")).not.toThrow();
    expect(newConversationEffort()).toEqual({ level: "medium", chosen: false });
  });
});

describe("what a send carries", () => {
  it("names the level only when the user chose one", () => {
    expect(effortToSend({ level: "medium", chosen: false })).toBeUndefined();
    expect(effortToSend({ level: "medium", chosen: true })).toBe("medium");
    expect(effortToSend({ level: "high", chosen: true })).toBe("high");
  });

  it("a conversation's level carries to the follow-up, a default one stays unsent", () => {
    expect(effortToSend(effortForTurn("high"))).toBe("high");
    expect(effortToSend(effortForTurn(null))).toBeUndefined();
  });
});

describe("reopening a conversation", () => {
  const apiTurn = (id: string, parent: string | null, effort?: string | null) =>
    serverTurn({
      job_id: id,
      conversation_id: "c",
      prompt: id,
      status: "succeeded",
      result: "r",
      error: null,
      created_at: id === "a" ? 1 : 2,
      parent_job_id: parent,
      effort: effort as never,
    });

  it("restores the level of the latest turn", () => {
    const conv: Conversation = { id: "c", updatedAt: 0, turns: [apiTurn("a", null, "low"), apiTurn("b", "a", "xhigh")] };
    expect(effortForTurn(branchTurns(conv).at(-1)?.effort)).toEqual({ level: "xhigh", chosen: true });
  });

  it("treats null as the default", () => {
    const conv: Conversation = { id: "c", updatedAt: 0, turns: [apiTurn("a", null, "high"), apiTurn("b", "a", null)] };
    expect(effortForTurn(branchTurns(conv).at(-1)?.effort)).toEqual({ level: "medium", chosen: false });
  });

  it("learns a local turn's level from the server", () => {
    const local: Turn = { jobId: "a", kind: "chat", input: "a", status: "succeeded", result: "r", error: null, createdAt: 1 };
    const merged = mergeServerTurns({ id: "c", updatedAt: 0, turns: [{ ...local, parentJobId: null, editOfJobId: null }] }, [apiTurn("a", null, "max")]);
    expect(merged.turns[0].effort).toBe("max");
  });
});

describe("the turn chip", () => {
  it("is for high, xhigh and max only", () => {
    const levels: (Effort | null | undefined)[] = ["low", "medium", "high", "xhigh", "max", null, undefined];
    expect(levels.map((e) => isHighEffort(e))).toEqual([false, false, true, true, true, false, false]);
  });
});
