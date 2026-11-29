// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/**
 * Splits Markdown into top-level blocks at blank lines, never inside a code fence, so the finished
 * blocks of a streaming answer can be rendered once and kept. Joining the blocks gives back the input.
 */
export function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let start = 0;
  let fence: string | null = null;
  let pos = 0;
  while (pos < text.length) {
    let end = text.indexOf("\n", pos);
    if (end === -1) end = text.length;
    const line = text.slice(pos, end);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (fence === null) fence = marker[0];
      else if (marker[0] === fence) fence = null;
    }
    const next = end + 1;
    // a blank line outside a fence ends the block; blank lines stay with the block before them
    if (fence === null && line.trim() === "" && next < text.length) {
      let after = next;
      while (after < text.length && text[after] === "\n") after++;
      blocks.push(text.slice(start, after));
      start = after;
      pos = after;
      continue;
    }
    pos = next;
  }
  if (start < text.length) blocks.push(text.slice(start));
  return blocks;
}

/** The info string a still-open ```mermaid fence is given while streaming: drawn as its source, not a diagram. */
export const PENDING_MERMAID = "mermaid-pending";

/**
 * While an answer streams, a ```mermaid fence that hasn't been closed yet is half a diagram: drawing it
 * on every chunk queues a full render each time and flashes parse errors. This relabels such a trailing
 * fence as PENDING_MERMAID, so it shows as source until its closing fence arrives. Closed fences are kept.
 */
export function holdOpenDiagram(text: string): string {
  let fence: string | null = null;
  let opener = -1;
  let pos = 0;
  while (pos < text.length) {
    let end = text.indexOf("\n", pos);
    if (end === -1) end = text.length;
    const line = text.slice(pos, end);
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (fence === null) {
        fence = marker[0];
        opener = pos;
      } else if (marker[0] === fence) fence = null;
    }
    pos = end + 1;
  }
  if (fence === null) return text;
  const m = /^( {0,3}(?:`{3,}|~{3,})[ \t]*)mermaid(?=[ \t]|\n|$)/.exec(text.slice(opener));
  if (!m) return text;
  const at = opener + m[1].length;
  return text.slice(0, at) + PENDING_MERMAID + text.slice(at + "mermaid".length);
}
