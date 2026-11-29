// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { checkUploads, MAX_ATTACHMENTS } from "./uploadLimits";

const file = (name: string, size = 100) => ({ name, size });

describe("checkUploads", () => {
  it("accepts files up to 10 MB and flags larger ones", () => {
    const ok = file("ok", (10 * 1024 * 1024));
    const big = file("big", (10 * 1024 * 1024) + 1);
    expect(checkUploads([ok, big], 0)).toEqual({ accepted: [ok], tooBig: [big], overCount: [] });
  });

  it("stops at 10 attachments, counting the ones already on the message", () => {
    const picked = [file("a"), file("b"), file("c")];
    const res = checkUploads(picked, MAX_ATTACHMENTS - 2);
    expect(res.accepted.map((f) => f.name)).toEqual(["a", "b"]);
    expect(res.overCount.map((f) => f.name)).toEqual(["c"]);
  });

  it("doesn't let an oversized file use up a slot", () => {
    const res = checkUploads([file("big", (10 * 1024 * 1024) + 1), file("a")], MAX_ATTACHMENTS - 1);
    expect(res.accepted.map((f) => f.name)).toEqual(["a"]);
    expect(res.tooBig).toHaveLength(1);
  });
});
