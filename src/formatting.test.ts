// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { applyFormat, formatForKey } from "./formatting";

describe("applyFormat", () => {
  it("wraps the selection and keeps it selected", () => {
    const e = applyFormat("hello world", 0, 5, "bold");
    expect(e.value).toBe("**hello** world");
    expect(e.value.slice(e.start, e.end)).toBe("hello");
  });

  it("unwraps when the selection is already wrapped", () => {
    expect(applyFormat("**hello** world", 2, 7, "bold").value).toBe("hello world");
  });

  it("inserts placeholder text when nothing is selected", () => {
    expect(applyFormat("", 0, 0, "code").value).toBe("`text`");
  });

  it("toggles a bullet list on every touched line, and off again", () => {
    const on = applyFormat("one\ntwo", 0, 7, "bullet");
    expect(on.value).toBe("- one\n- two");
    expect(applyFormat(on.value, on.start, on.end, "bullet").value).toBe("one\ntwo");
  });

  it("numbers lines in order", () => {
    expect(applyFormat("a\nb\nc", 0, 5, "numbered").value).toBe("1. a\n2. b\n3. c");
  });

  it("puts a code block on its own lines", () => {
    expect(applyFormat("see x here", 4, 5, "codeblock").value).toBe("see \n```\nx\n```\n here");
  });
});

describe("formatForKey", () => {
  const key = (k: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) =>
    formatForKey({ key: k, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...mods });

  it("maps the documented shortcuts", () => {
    expect(key("b")).toBe("bold");
    expect(key("i")).toBe("italic");
    expect(key("e", { shiftKey: true })).toBe("codeblock");
  });

  it("leaves Ctrl+K to the command palette", () => {
    expect(key("k")).toBeNull();
  });

  it("ignores a plain key", () => {
    expect(key("b", { ctrlKey: false })).toBeNull();
  });
});
