// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { IconName } from "./components/ui";

/** Markdown formatting actions for the composer. Messages are sent as Markdown. */
export type FormatKind =
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "codeblock"
  | "link"
  | "bullet"
  | "numbered"
  | "quote"
  | "heading"
  | "table";

interface FormatAction {
  kind: FormatKind;
  label: string;
  icon: IconName;
  shortcut?: string;
}

export const FORMAT_ACTIONS: FormatAction[] = [
  { kind: "bold", label: "Bold", icon: "bold", shortcut: "Ctrl B" },
  { kind: "italic", label: "Italic", icon: "italic", shortcut: "Ctrl I" },
  { kind: "strike", label: "Strikethrough", icon: "strike", shortcut: "Ctrl Shift X" },
  { kind: "heading", label: "Heading", icon: "heading" },
  { kind: "bullet", label: "Bulleted list", icon: "listBullet", shortcut: "Ctrl Shift 8" },
  { kind: "numbered", label: "Numbered list", icon: "listNumber", shortcut: "Ctrl Shift 7" },
  { kind: "quote", label: "Quote", icon: "quote", shortcut: "Ctrl Shift 9" },
  { kind: "code", label: "Inline code", icon: "code", shortcut: "Ctrl E" },
  { kind: "codeblock", label: "Code block", icon: "codeblock", shortcut: "Ctrl Shift E" },
  { kind: "link", label: "Link", icon: "link", shortcut: "Ctrl Shift K" },
  { kind: "table", label: "Table", icon: "table" },
];

export interface Edit {
  value: string;
  start: number;
  end: number;
}

const WRAP: Partial<Record<FormatKind, [string, string]>> = {
  bold: ["**", "**"],
  italic: ["_", "_"],
  strike: ["~~", "~~"],
  code: ["`", "`"],
};

const lineStart = (v: string, i: number) => v.lastIndexOf("\n", i - 1) + 1;
const lineEnd = (v: string, i: number) => {
  const n = v.indexOf("\n", i);
  return n === -1 ? v.length : n;
};

/** Pure: returns the edited text and new selection for applying `kind` at [start, end). */
export function applyFormat(value: string, start: number, end: number, kind: FormatKind): Edit {
  const wrap = WRAP[kind];
  if (wrap) {
    const [open, close] = wrap;
    const selected = value.slice(start, end);
    // already wrapped just outside the selection: unwrap
    if (value.slice(start - open.length, start) === open && value.slice(end, end + close.length) === close) {
      return {
        value: value.slice(0, start - open.length) + selected + value.slice(end + close.length),
        start: start - open.length,
        end: end - open.length,
      };
    }
    // the selection itself includes the markers: unwrap
    if (selected.length >= open.length + close.length && selected.startsWith(open) && selected.endsWith(close)) {
      const inner = selected.slice(open.length, selected.length - close.length);
      return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
    }
    const text = selected || "text";
    const next = value.slice(0, start) + open + text + close + value.slice(end);
    return { value: next, start: start + open.length, end: start + open.length + text.length };
  }

  if (kind === "link") {
    const selected = value.slice(start, end) || "link text";
    const url = "https://";
    const next = value.slice(0, start) + `[${selected}](${url})` + value.slice(end);
    const urlStart = start + selected.length + 3;
    return { value: next, start: urlStart, end: urlStart + url.length };
  }

  if (kind === "codeblock") {
    const selected = value.slice(start, end) || "code";
    const before = start > 0 && value[start - 1] !== "\n" ? "\n" : "";
    const after = end < value.length && value[end] !== "\n" ? "\n" : "";
    const block = `${before}\`\`\`\n${selected}\n\`\`\`${after}`;
    const next = value.slice(0, start) + block + value.slice(end);
    const s = start + before.length + 4;
    return { value: next, start: s, end: s + selected.length };
  }

  if (kind === "table") {
    const before = start > 0 && value[start - 1] !== "\n" ? "\n\n" : "";
    const tpl = "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n";
    const next = value.slice(0, start) + before + tpl + value.slice(end);
    const s = start + before.length + tpl.indexOf("Column 1");
    return { value: next, start: s, end: s + "Column 1".length };
  }

  // line-based formats: apply to every line the selection touches, toggling off if all have it
  const from = lineStart(value, start);
  const to = lineEnd(value, end);
  const lines = value.slice(from, to).split("\n");
  const prefixFor = (i: number) => (kind === "bullet" ? "- " : kind === "numbered" ? `${i + 1}. ` : kind === "quote" ? "> " : "## ");
  const has = (l: string) =>
    kind === "bullet" ? /^[-*] /.test(l) : kind === "numbered" ? /^\d+\. /.test(l) : kind === "quote" ? /^> ?/.test(l) : /^#{1,6} /.test(l);
  const strip = (l: string) =>
    kind === "bullet" ? l.replace(/^[-*] /, "") : kind === "numbered" ? l.replace(/^\d+\. /, "") : kind === "quote" ? l.replace(/^> ?/, "") : l.replace(/^#{1,6} /, "");
  const allHave = lines.every((l) => l.trim() === "" || has(l));
  const out = lines.map((l, i) => (allHave ? strip(l) : l.trim() === "" ? l : prefixFor(i) + (kind === "heading" ? strip(l) : l)));
  const joined = out.join("\n");
  return { value: value.slice(0, from) + joined + value.slice(to), start: from, end: from + joined.length };
}

/** Maps a keydown to a format action, or null. Ctrl+K stays the command palette. */
export function formatForKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): FormatKind | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (!e.shiftKey) {
    if (k === "b") return "bold";
    if (k === "i") return "italic";
    if (k === "e") return "code";
    return null;
  }
  if (k === "x") return "strike";
  if (k === "e") return "codeblock";
  if (k === "k") return "link";
  if (e.key === "8" || e.key === "*") return "bullet";
  if (e.key === "7" || e.key === "&") return "numbered";
  if (e.key === "9" || e.key === "(") return "quote";
  return null;
}
