// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { holdOpenDiagram, splitBlocks } from "./streamingBlocks";

describe("splitBlocks", () => {
  it("splits at blank lines and joins back to the original", () => {
    const text = "# Title\n\npara one\nstill one\n\n- a\n- b\n";
    const blocks = splitBlocks(text);
    expect(blocks).toHaveLength(3);
    expect(blocks.join("")).toBe(text);
  });

  it("does not split inside a code fence", () => {
    const text = "```sql\nselect 1\n\nselect 2\n```\n\nafter\n";
    const blocks = splitBlocks(text);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toContain("select 2");
    expect(blocks.join("")).toBe(text);
  });

  it("keeps an unfinished fence in the last block", () => {
    const text = "intro\n\n```\nline\n\nmore";
    const blocks = splitBlocks(text);
    expect(blocks.at(-1)).toBe("```\nline\n\nmore");
    expect(blocks.join("")).toBe(text);
  });

  it("handles empty text and runs of blank lines", () => {
    expect(splitBlocks("")).toEqual([]);
    expect(splitBlocks("a\n\n\n\nb").join("")).toBe("a\n\n\n\nb");
  });

  it("only changes the last block as text is appended", () => {
    const a = splitBlocks("one\n\ntwo\n\nthr");
    const b = splitBlocks("one\n\ntwo\n\nthree\n");
    expect(b.slice(0, 2)).toEqual(a.slice(0, 2));
  });
});

describe("holdOpenDiagram", () => {
  it("relabels a trailing mermaid fence that isn't closed yet", () => {
    expect(holdOpenDiagram("Intro\n\n```mermaid\ngraph TD\nA-->")).toBe("Intro\n\n```mermaid-pending\ngraph TD\nA-->");
  });

  it("leaves a closed mermaid fence to be drawn", () => {
    const text = "```mermaid\ngraph TD\nA-->B\n```\n\nMore text";
    expect(holdOpenDiagram(text)).toBe(text);
  });

  it("relabels only the open fence when an earlier diagram is complete", () => {
    expect(holdOpenDiagram("```mermaid\nA\n```\n\n```mermaid\nB")).toBe("```mermaid\nA\n```\n\n```mermaid-pending\nB");
  });

  it("leaves other open fences alone", () => {
    expect(holdOpenDiagram("```python\nprint(1)")).toBe("```python\nprint(1)");
    expect(holdOpenDiagram("```mermaidish\nx")).toBe("```mermaidish\nx");
  });
});
