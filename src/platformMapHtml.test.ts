// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { addDownloadButton, prepareMapHtml } from "./platformMapHtml";
import nginxConf from "../deploy/nginx.conf.template?raw";
import securityHeaders from "../deploy/security-headers.conf?raw";

// The shape of Scotri's generated map (tools/platform_map/template.html): Google Fonts, a JSON data
// block, then the inline code that this origin's CSP refuses.
const MAP = `<!DOCTYPE html><html><head>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500&display=swap">
<style>body{color:red}</style></head><body><main id="app"></main>
<script type="application/json" id="data">{"x":"a<\\/script>b","n":1}</script>
<script>
(function(){ const D = JSON.parse(document.getElementById('data').textContent); window.__map = D; })();
</script>
<script type="module">window.__mod = 1;</script>
<script src="/already.js"></script>
</body></html>`;

describe("prepareMapHtml", () => {
  const codes: string[] = [];
  const out = prepareMapHtml(MAP, (code) => {
    codes.push(code);
    return `blob:test/${codes.length}`;
  });
  const doc = new DOMParser().parseFromString(out, "text/html");
  const scripts = Array.from(doc.querySelectorAll("script"));

  it("moves every inline script's code to a URL, in order, and keeps module type", () => {
    expect(codes).toHaveLength(2);
    expect(codes[0]).toContain("JSON.parse(document.getElementById('data')");
    expect(codes[1]).toBe("window.__mod = 1;");
    const code = scripts.filter((s) => s.getAttribute("src")?.startsWith("blob:"));
    expect(code.map((s) => [s.getAttribute("src"), s.type, s.textContent])).toEqual([
      ["blob:test/1", "", ""],
      ["blob:test/2", "module", ""],
    ]);
  });

  it("leaves the data block and existing src scripts alone", () => {
    const data = doc.getElementById("data");
    expect(data?.getAttribute("type")).toBe("application/json");
    expect(JSON.parse(data?.textContent ?? "")).toEqual({ x: "a</script>b", n: 1 });
    expect(scripts.some((s) => s.getAttribute("src") === "/already.js")).toBe(true);
    expect(out).not.toMatch(/<script>\s*\S/); // no inline code left for the CSP to refuse
  });

  it("swaps Google Fonts for the fonts this origin serves", () => {
    const links = Array.from(doc.querySelectorAll("link")).map((l) => [l.getAttribute("rel"), l.getAttribute("href")]);
    expect(links).toEqual([["stylesheet", "/fonts/fonts.css"]]);
    expect(out).not.toContain("googleapis");
    expect(doc.querySelector("style")?.textContent).toBe("body{color:red}");
  });

  it("starts with a doctype, so the page renders in standards mode", () => {
    expect(out.startsWith("<!DOCTYPE html>")).toBe(true);
  });
});

describe("the /platform-map location's CSP (deploy/nginx.conf.template)", () => {
  const conf = nginxConf;
  const base = /Content-Security-Policy "([^"]+)"/.exec(securityHeaders)![1];
  const block = /location ~ \^\/platform-map\/\?\$ \{([\s\S]*?)\n {4}\}/.exec(conf)?.[1] ?? "";
  const csp = /Content-Security-Policy "([^"]+)"/.exec(block)?.[1] ?? "";

  it("is the UI's policy with blob: added to script-src and nothing else", () => {
    expect(csp).not.toBe("");
    expect(csp).toBe(base.replace("script-src 'self';", "script-src 'self' blob:;"));
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  it("serves the app and keeps the other security headers", () => {
    expect(block).toContain("try_files /index.html =404;");
    for (const header of ["X-Content-Type-Options", "Referrer-Policy", "Strict-Transport-Security"]) {
      expect(block).toContain(header);
    }
  });
});

describe("addDownloadButton", () => {
  it("adds a button to the header that downloads the page as Scotri sent it", async () => {
    document.body.innerHTML = '<div class="toprow-r"><span>x</span></div>';
    const blobs: Blob[] = [];
    URL.createObjectURL = (b: Blob | MediaSource) => (blobs.push(b as Blob), "blob:test/dl");
    URL.revokeObjectURL = () => {};
    let name = "";
    HTMLAnchorElement.prototype.click = function () {
      name = this.download;
    };
    addDownloadButton(document, MAP);
    const btn = document.querySelector<HTMLButtonElement>(".toprow-r > button");
    expect(btn?.textContent).toBe("Download");
    btn?.click();
    expect(name).toBe("data-platform-map.html");
    expect(await blobs[0].text()).toBe(MAP);
    expect(document.querySelector("a")).toBeNull();
  });
});
