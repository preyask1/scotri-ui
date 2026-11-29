// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { PRODUCT } from "./brand";
// The platform map page (Scotri's GET /v1/platform-map) carries its code as an inline <script>, which
// this origin's Content-Security-Policy refuses (script-src 'self', no 'unsafe-inline'). Each inline
// script is handed back as a URL instead (a blob: URL in the browser), which the /platform-map
// location's policy allows (deploy/nginx.conf.template); the JSON data block isn't code and stays as it
// is. The Google Fonts stylesheet, which style-src also refuses, becomes the same fonts served here.

const SELF_HOSTED_FONTS = "/fonts/fonts.css";
const DATA_TYPES = new Set(["application/json", "application/ld+json", "importmap", "speculationrules"]);

const isCode = (script: HTMLScriptElement): boolean => {
  const type = script.type.trim().toLowerCase();
  return !script.src && !DATA_TYPES.has(type) && (type === "" || type === "module" || type.includes("javascript"));
};

/** The page to write into this document: inline code moved to `toScriptUrl(code)`, fonts made local. */
export function prepareMapHtml(html: string, toScriptUrl: (code: string) => string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const script of Array.from(doc.querySelectorAll("script"))) {
    if (!isCode(script)) continue;
    script.src = toScriptUrl(script.textContent ?? "");
    script.textContent = "";
  }
  for (const link of Array.from(doc.querySelectorAll("link[href]"))) {
    const host = new URL(link.getAttribute("href") ?? "", "https://x.invalid").hostname;
    if (host !== "fonts.googleapis.com" && host !== "fonts.gstatic.com") continue;
    if (link.getAttribute("rel")?.toLowerCase() === "stylesheet") link.setAttribute("href", SELF_HOSTED_FONTS);
    else link.remove();
  }
  return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
}

/** In the browser: each script's code as a blob: URL (kept for the page's life). */
export const blobScriptUrl = (code: string): string =>
  URL.createObjectURL(new Blob([code], { type: "text/javascript" }));

const DOWNLOAD_NAME = "data-platform-map.html";

/**
 * Puts a "Download" button in the written page's header that saves `rawHtml` — the page as Scotri sent it,
 * not the rewritten one in this document, whose scripts are blob: URLs that stop existing once saved. The
 * file runs on its own (its inline code is allowed from a file), so it can be shared with someone who has
 * no access to Scotri.
 */
export function addDownloadButton(doc: Document, rawHtml: string): void {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "btn";
  button.textContent = "Download";
  button.title = `Save this page as one HTML file that works without ${PRODUCT}, to share`;
  button.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([rawHtml], { type: "text/html" }));
    const a = doc.createElement("a");
    a.href = url;
    a.download = DOWNLOAD_NAME;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
  // The page is still being parsed when document.write returns: wait for its header.
  let tries = 0;
  const place = () => {
    const slot = doc.querySelector(".toprow-r");
    if (slot) return void slot.prepend(button);
    if (++tries < 100) return void setTimeout(place, 50);
    if (doc.body) {
      button.style.cssText = "position:fixed;top:12px;right:12px;z-index:10";
      doc.body.appendChild(button);
    }
  };
  place();
}
