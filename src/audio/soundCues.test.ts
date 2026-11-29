// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it, vi } from "vitest";
import { cueForTransition, isGateRefusal, successCue } from "./soundCues";

describe("cueForTransition", () => {
  it("plays the start cue when a job leaves the queue", () => {
    expect(cueForTransition("queued", "running")).toBe("runStarted");
  });

  it("maps how a run ended", () => {
    expect(cueForTransition("running", "succeeded")).toBe("success");
    expect(cueForTransition("queued", "succeeded")).toBe("success");
    expect(cueForTransition("running", "failed")).toBe("gate");
    expect(cueForTransition("running", "incomplete")).toBe("successInconclusive");
  });

  it("is quiet when the owner stopped the run, and a gate when it was refused or timed out", () => {
    expect(cueForTransition("running", "cancelled", "user")).toBeNull();
    expect(cueForTransition("queued", "cancelled", "busy")).toBe("gate");
    expect(cueForTransition("queued", "cancelled", "queue_timeout")).toBe("gate");
    expect(cueForTransition("queued", "cancelled", "admin")).toBe("gate");
  });

  it("plays nothing when nothing new happened", () => {
    expect(cueForTransition("running", "running")).toBeNull();
    expect(cueForTransition("succeeded", "failed")).toBeNull();
    expect(cueForTransition("running", "queued")).toBeNull();
  });
});



describe("successCue", () => {
  it("plays the question cue for an answer that asks something, without a lookup", async () => {
    const lookup = vi.fn(async () => "not_a_bug");
    expect(await successCue(true, lookup)).toBe("question");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("uses the run's verdict", async () => {
    expect(await successCue(false, async () => "not_a_bug", 0)).toBe("successNotABug");
  });

  it("asks once more when the verdict isn't written yet", async () => {
    const lookup = vi.fn<() => Promise<string | null>>().mockResolvedValueOnce(null).mockResolvedValueOnce("inconclusive");
    expect(await successCue(false, lookup, 1)).toBe("successInconclusive");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("asks once more after a 404: the history row is written just after the job is marked done", async () => {
    const lookup = vi.fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error("404"))
      .mockResolvedValueOnce("not_a_bug");
    expect(await successCue(false, lookup, 1)).toBe("successNotABug");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("falls back to the plain finish when both reads fail", async () => {
    const lookup = vi.fn(async () => Promise.reject(new Error("403")));
    expect(await successCue(false, lookup, 1)).toBe("successConfirmed");
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});

describe("isGateRefusal", () => {
  it("counts a busy refusal, a rate limit and a 422 gate", () => {
    expect(isGateRefusal(503, true)).toBe(true);
    expect(isGateRefusal(429, false)).toBe(true);
    expect(isGateRefusal(422, false)).toBe(true);
    expect(isGateRefusal(401, false)).toBe(false);
    expect(isGateRefusal(500, false)).toBe(false);
  });
});
