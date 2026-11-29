// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { buildZip, uniqueNames } from "./zip";

const text = (s: string) => new TextEncoder().encode(s);

describe("zip", () => {

  it("writes each file stored, with a central directory that points back at it", () => {
    const zip = buildZip([
      { name: "ACME-1-handoff.md", data: text("# handoff"), modified: new Date(2026, 10, 17, 9, 30, 10) },
      { name: "résumé.txt", data: text("ok") },
    ]);
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const end = zip.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    const centralAt = v.getUint32(end + 16, true);
    expect(v.getUint32(centralAt, true)).toBe(0x02014b50);
    // the second central record's offset finds the second local header
    const firstNameLen = v.getUint16(centralAt + 28, true);
    const second = centralAt + 46 + firstNameLen;
    const secondLocal = v.getUint32(second + 42, true);
    expect(v.getUint32(secondLocal, true)).toBe(0x04034b50);
    const nameLen = v.getUint16(secondLocal + 26, true);
    expect(new TextDecoder().decode(zip.slice(secondLocal + 30, secondLocal + 30 + nameLen))).toBe("résumé.txt");
    expect(new TextDecoder().decode(zip.slice(secondLocal + 30 + nameLen))).toMatch(/^ok/);
  });

  it("an empty zip is just the end record", () => {
    expect(buildZip([]).length).toBe(22);
  });

  it("keeps names unique and flat", () => {
    expect(uniqueNames(["notes.md", "Notes.md", "notes.md", "a/b.md", "README", "README", ""])).toEqual([
      "notes.md",
      "Notes (2).md",
      "notes (3).md",
      "a_b.md",
      "README",
      "README (2)",
      "file",
    ]);
  });
});
