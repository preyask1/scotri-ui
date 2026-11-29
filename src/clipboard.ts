// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/**
 * Clipboard helpers so what leaves Scotri keeps its shape in Outlook, Word and Excel, and what
 * comes in from Excel lands as a table.
 *
 * Copy: we write two flavours. `text/html` carries inline styles (Outlook and Word ignore classes
 * and stylesheets), `text/plain` carries Markdown-ish text where tables become tab-separated rows,
 * which is what Excel pastes into cells. Paste: an Excel/Sheets range (HTML table or tab-separated
 * text) becomes a GitHub-flavoured Markdown table.
 */

export interface RichClip {
  html: string;
  text: string;
}

const FONT = "Calibri,'Segoe UI',Arial,sans-serif";
const MONO = "Consolas,'Courier New',monospace";

/** Inline styles per tag: the only styling Outlook/Word reliably keep. */
const INLINE_STYLES: Record<string, string> = {
  table: "border-collapse:collapse;margin:6px 0;",
  th: "border:1px solid #bfbfbf;padding:4px 8px;background:#f2f2f2;font-weight:bold;text-align:left;vertical-align:top;",
  td: "border:1px solid #bfbfbf;padding:4px 8px;vertical-align:top;",
  pre: `font-family:${MONO};font-size:10pt;background:#f5f5f5;border:1px solid #d9d9d9;padding:8px;margin:6px 0;white-space:pre-wrap;`,
  code: `font-family:${MONO};font-size:10pt;background:#f2f2f2;`,
  blockquote: "margin:6px 0;padding-left:10px;border-left:3px solid #bfbfbf;color:#595959;",
  h1: "font-size:18pt;font-weight:bold;margin:10px 0 4px;",
  h2: "font-size:15pt;font-weight:bold;margin:10px 0 4px;",
  h3: "font-size:13pt;font-weight:bold;margin:8px 0 4px;",
  h4: "font-size:11pt;font-weight:bold;margin:8px 0 4px;",
  p: "margin:0 0 8px;",
  a: "color:#0563c1;text-decoration:underline;",
};

const cleanCell = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\t/g, " ").trim();

/** Tab-separated rows of a table, one line per row. */
function tableToTsv(table: Element): string {
  return Array.from(table.querySelectorAll("tr"))
    .map((tr) => Array.from(tr.children).map((c) => cleanCell(c.textContent ?? "")).join("\t"))
    .join("\n");
}

/** Markdown-ish plain text of a DOM tree; tables become TSV so Excel pastes them into cells. */
function toPlain(node: Node, out: string[], listCtx: { ordered: boolean; n: number } | null = null): void {
  if (node.nodeType === Node.TEXT_NODE) {
    out.push((node.textContent ?? "").replace(/\s+/g, " "));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "svg" || tag === "button" || el.hasAttribute("data-no-copy")) return;
  if (tag === "br") return void out.push("\n");
  if (tag === "table") return void out.push("\n" + tableToTsv(el) + "\n");
  if (tag === "pre") return void out.push("\n" + (el.textContent ?? "").replace(/\n$/, "") + "\n");
  if (tag === "ul" || tag === "ol") {
    out.push("\n");
    const ctx = { ordered: tag === "ol", n: 0 };
    el.childNodes.forEach((c) => toPlain(c, out, ctx));
    out.push("\n");
    return;
  }
  if (tag === "li") {
    if (listCtx) listCtx.n += 1;
    out.push(listCtx?.ordered ? `${listCtx.n}. ` : "- ");
    el.childNodes.forEach((c) => toPlain(c, out, null));
    out.push("\n");
    return;
  }
  const block = /^(p|div|h[1-6]|blockquote|figure)$/.test(tag);
  if (block) out.push("\n");
  if (/^h[1-6]$/.test(tag)) out.push("#".repeat(Number(tag[1])) + " ");
  if (tag === "blockquote") out.push("> ");
  if (tag === "strong" || tag === "b") out.push("**");
  if (tag === "em" || tag === "i") out.push("_");
  if (tag === "code") out.push("`");
  el.childNodes.forEach((c) => toPlain(c, out, null));
  if (tag === "code") out.push("`");
  if (tag === "em" || tag === "i") out.push("_");
  if (tag === "strong" || tag === "b") out.push("**");
  if (tag === "a" && el.getAttribute("href")) out.push(` (${el.getAttribute("href")})`);
  if (block) out.push("\n");
}

/** Builds the HTML + plain-text flavours for a DOM subtree (a reply, a table, a selection). */
export function richFromNode(root: Node): RichClip {
  const wrapper = document.createElement("div");
  wrapper.appendChild(root.cloneNode(true));

  // Strip UI chrome and everything Outlook can't use; inline the styles it can.
  wrapper.querySelectorAll("button, svg, [data-no-copy], script, style").forEach((n) => n.remove());
  wrapper.querySelectorAll<HTMLElement>("*").forEach((el) => {
    const style = INLINE_STYLES[el.tagName.toLowerCase()];
    el.removeAttribute("class");
    el.removeAttribute("data-index");
    el.removeAttribute("style");
    if (style) el.setAttribute("style", style);
  });
  // code inside pre keeps the block's look, not the inline-chip background
  wrapper.querySelectorAll<HTMLElement>("pre code").forEach((c) => c.setAttribute("style", `font-family:${MONO};`));
  wrapper.querySelectorAll("table").forEach((t) => t.setAttribute("border", "1"));

  const parts: string[] = [];
  toPlain(wrapper, parts);
  const text = parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const html = `<div style="font-family:${FONT};font-size:11pt;color:#000;">${wrapper.innerHTML}</div>`;
  return { html, text };
}

/** Writes both flavours; falls back to plain text where rich clipboard isn't available. */
export async function writeRich({ html, text }: RichClip): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      return true;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Document-level copy handler: selecting text inside a reply (or one of your own messages) and
 * pressing Ctrl+C yields clean, inline-styled HTML plus Excel-friendly plain text, instead of
 * whatever the dark theme's computed colours happen to be.
 */
export function installRichCopy(): () => void {
  const onCopy = (e: ClipboardEvent) => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !e.clipboardData) return;
    const range = sel.getRangeAt(0);
    const anchor = range.commonAncestorContainer;
    const host = (anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement)?.closest(
      "[data-rich-copy]",
    );
    if (!host) return;
    // A selection inside a single code block copies as exactly that text.
    const { html, text } = richFromNode(range.cloneContents());
    e.preventDefault();
    e.clipboardData.setData("text/html", html);
    e.clipboardData.setData("text/plain", text);
  };
  document.addEventListener("copy", onCopy);
  return () => document.removeEventListener("copy", onCopy);
}

/* ---------------------------- paste: Excel / Sheets -> table ---------------------------- */

/** Parses Excel-style TSV, honouring quoted cells that contain tabs or newlines. */
function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const escapeCell = (s: string) => cleanCell(s).replace(/\|/g, "\\|");

function rowsToMarkdownTable(rows: string[][]): string {
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => escapeCell(r[i] ?? ""));
  const [head, ...body] = rows.map(pad);
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map(() => "---")), ...body.map(line)].join("\n");
}

/**
 * If the clipboard holds a spreadsheet range (an HTML `<table>`, or tab-separated lines), returns
 * it as a Markdown table; otherwise null so the paste proceeds normally.
 */
export function clipboardTableAsMarkdown(data: DataTransfer): string | null {
  const html = data.getData("text/html");
  if (/<table[\s>]/i.test(html)) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    const rows = Array.from(table?.querySelectorAll("tr") ?? [])
      .map((tr) => Array.from(tr.children).map((c) => c.textContent ?? ""))
      .filter((r) => r.some((c) => c.trim() !== ""));
    if (rows.length >= 1 && Math.max(...rows.map((r) => r.length)) >= 2) return rowsToMarkdownTable(rows);
  }
  const text = data.getData("text/plain");
  if (text.includes("\t")) {
    const rows = parseTsv(text).filter((r) => r.some((c) => c.trim() !== ""));
    if (rows.length >= 2 && Math.max(...rows.map((r) => r.length)) >= 2) return rowsToMarkdownTable(rows);
  }
  return null;
}
