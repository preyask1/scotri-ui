// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { richFromNode } from "./clipboard";
import type { Conversation } from "./history/useHistoryStore";
import { PRODUCT } from "./brand";

export type ExportKind = "markdown" | "word" | "pdf";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "conversation";

const stamp = () => new Date().toISOString().slice(0, 10);

function download(name: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Saves `text` as a file named `name` (the templates export). */
export function downloadText(name: string, text: string, type = "application/json"): void {
  download(name, new Blob([text], { type: `${type};charset=utf-8` }));
}

/** Saves the server's zip of the conversation: answers, every deliverable at its newest version, a manifest. */
export async function downloadBundle(token: string, serverConversationId: string): Promise<void> {
  const { getConversationBundle } = await import("./api/scotriClient");
  const { blob, filename } = await getConversationBundle(token, serverConversationId);
  download(filename, blob);
}

/** Saves a backup of the conversation, which "Import conversation" can restore later. */
export async function downloadBackup(token: string, serverConversationId: string): Promise<void> {
  const { getConversationBackup } = await import("./api/scotriClient");
  const { blob, filename } = await getConversationBackup(token, serverConversationId);
  download(filename, blob);
}

/** The conversation as Markdown: your messages and Scotri's replies as they were written (the caller passes the branch shown). */
function conversationToMarkdown(conversation: Conversation, title: string): string {
  const lines = [`# ${title}`, "", `_Exported from ${PRODUCT} on ${new Date().toLocaleDateString(undefined, { dateStyle: "long" })}_`, ""];
  for (const t of conversation.turns) {
    lines.push("## You", "", t.kind === "engagement" ? `Ticket: ${t.input}` : t.input, "");
    if (t.status === "succeeded" || t.status === "incomplete") {
      lines.push(`## ${PRODUCT}`, "", t.result ?? "_No result returned._", "");
    } else if (t.status === "failed" || t.status === "cancelled") {
      lines.push(`## ${PRODUCT}`, "", `_${t.status === "failed" ? "Failed" : "Stopped"}${t.error ? `: ${t.error}` : "."}_`, "");
    }
  }
  return lines.join("\n");
}

/** The conversation as one inline-styled HTML document, built from what is on screen so tables and code keep their look. */
function conversationToHtml(root: ParentNode, title: string): string {
  const parts: string[] = [];
  root.querySelectorAll<HTMLElement>("[data-export]").forEach((el) => {
    const who = el.dataset.export === "you" ? "You" : PRODUCT;
    const { html } = richFromNode(el);
    parts.push(
      `<h3 style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#595959;margin:18px 0 4px;text-transform:uppercase;letter-spacing:.05em">${who}</h3>${html}`,
    );
  });
  const safeTitle = title.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] as string);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title></head><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000;max-width:46rem;margin:24px auto"><h1 style="font-size:20pt;margin:0 0 4px">${safeTitle}</h1><p style="color:#595959;margin:0 0 12px">Exported from ${PRODUCT} on ${new Date().toLocaleDateString(undefined, { dateStyle: "long" })}</p>${parts.join("")}</body></html>`;
}

/**
 * Saves the open conversation as Markdown or a Word file, or opens the print dialog for PDF.
 * Word opens an HTML file saved as .doc, which keeps tables and formatting. Diagrams are not included.
 */
export function exportConversation(kind: ExportKind, conversation: Conversation, title: string, root: ParentNode = document): void {
  const base = `${slug(title)}-${stamp()}`;
  if (kind === "markdown") {
    download(`${base}.md`, new Blob([conversationToMarkdown(conversation, title)], { type: "text/markdown;charset=utf-8" }));
    return;
  }
  const html = conversationToHtml(root, title);
  if (kind === "word") {
    download(`${base}.doc`, new Blob(["﻿", html], { type: "application/msword" }));
    return;
  }
  // PDF: print a clean copy from a hidden frame; "Save as PDF" is in the print dialog
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) return void frame.remove();
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 2000);
  }, 250);
}
