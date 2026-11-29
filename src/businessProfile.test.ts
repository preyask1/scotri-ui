// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { startChat } from "./api/scotriClient";
import { ScotriApiError } from "./api/types";
import { businessRefusal, refusalSuggestions } from "./businessProfile";

afterEach(() => vi.unstubAllGlobals());

const business = { business_profile: true };
const developer = { business_profile: false };
const GATE = "I can't share information about individual people. I can give you totals by region instead.";

async function refusedChat(status: number, body: unknown): Promise<unknown> {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
  return startChat("tok", "list of MRs with their mobile numbers").catch((e) => e);
}

describe("businessRefusal", () => {
  it("shows the input gate's 422 detail as it is, for a business user", async () => {
    const err = await refusedChat(422, { detail: GATE });
    expect(err).toBeInstanceOf(ScotriApiError);
    expect(businessRefusal(err, "chat", business)).toBe(GATE);
  });

  it("leaves a developer's 422 to the ordinary error path", async () => {
    expect(businessRefusal(await refusedChat(422, { detail: GATE }), "chat", developer)).toBeNull();
  });

  it("leaves a validation-list 422 to the ordinary error path", async () => {
    const err = await refusedChat(422, { detail: [{ msg: "field required" }] });
    expect(businessRefusal(err, "chat", business)).toBeNull();
  });

  it("shows the 403 on a ticket investigation, and nothing else", () => {
    const ticket = new ScotriApiError(403, "http", "x", undefined, "Ticket investigations are for developers.");
    expect(businessRefusal(ticket, "engagement", business)).toBe("Ticket investigations are for developers.");
    expect(businessRefusal(ticket, "chat", business)).toBeNull();
    expect(businessRefusal(new Error("boom"), "chat", business)).toBeNull();
  });
});

describe("refusalSuggestions rephrasings", () => {
  it("offers the gate's rephrasings for a business user's refused chat", async () => {
    const err = await refusedChat(422, { detail: GATE, reasons: ["individual_pii"],
      suggestions: ["Visits last month by region", "Visits last month by store", "", 7] });
    expect(refusalSuggestions(err, "chat", business)).toEqual(["Visits last month by region", "Visits last month by store"]);
  });

  it("offers nothing to a developer, for a server without them, or for a ticket refusal", async () => {
    const err = await refusedChat(422, { detail: GATE, suggestions: ["Calls by region"] });
    expect(refusalSuggestions(err, "chat", developer)).toEqual([]);
    expect(refusalSuggestions(await refusedChat(422, { detail: GATE }), "chat", business)).toEqual([]);
    expect(refusalSuggestions(err, "engagement", business)).toEqual([]);
  });
});
