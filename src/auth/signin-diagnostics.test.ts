// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getChat } from "../api/scotriClient";
import { ScotriApiError } from "../api/types";
import { apiFailure } from "./signin-diagnostics";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const refused = async (status: number, body: unknown): Promise<ScotriApiError> => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  return (await getChat("tok", "j").catch((e: unknown) => e)) as ScotriApiError;
};

describe("sign-in diagnostics", () => {

  it("accepts only server-shaped reason codes and correlation ids", () => {
    const a = apiFailure(401, { reason: "<img src=x>", correlation_id: "not-hex" }, "m");
    expect(a.reason).toBeUndefined();
    expect(a.correlationId).toBeUndefined();
  });

  it("puts the API's reason, correlation id and matched username on a refused sign-in", async () => {
    const e401 = await refused(401, { category: "credential", message: "expired", reason: "session_expired", correlation_id: "0123456789abcdef" });
    expect(e401.auth).toMatchObject({ status: 401, reason: "session_expired", correlationId: "0123456789abcdef" });
    const e403 = await refused(403, { category: "policy", message: "no role", reason: "no_access_role", username: "ann@x.com", correlation_id: "fedcba9876543210" });
    expect(e403.auth).toMatchObject({ reason: "no_access_role", username: "ann@x.com" });
  });

  it("leaves other refusals alone", async () => {
    expect((await refused(403, { detail: "Not your conversation" })).auth).toBeUndefined();
    expect((await refused(503, { reason: "queue_full", job_id: "j", prompt: "p" })).auth).toBeUndefined();
  });
});
