// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/** Saving a rendered mermaid diagram as a PNG, at a scale high enough to zoom into. */

// Browsers refuse canvases much past ~16k px a side or ~120M px in total; stay inside both.
const MAX_SIDE = 16000;
const MAX_AREA = 100_000_000;

/** The diagram's frontmatter title as a file name, else "diagram". */
export function diagramFileName(source: string): string {
  const title = /^\s*---\s*\n[\s\S]*?^\s*title\s*:\s*(.+?)\s*$[\s\S]*?^\s*---\s*$/m.exec(source)?.[1];
  const slug = (title ?? "diagram")
    .replace(/^['"]|['"]$/g, "")
    .replace(/[^a-zA-Z0-9_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${slug || "diagram"}.png`;
}

/** The SVG's natural size, from its viewBox (mermaid sets width="100%", so attributes don't help). */
export function svgSize(svg: SVGSVGElement): { width: number; height: number } {
  const vb = svg.viewBox.baseVal;
  if (vb && vb.width && vb.height) return { width: vb.width, height: vb.height };
  const box = svg.getBBox();
  return { width: box.width || 800, height: box.height || 600 };
}

export async function downloadSvgAsPng(svgMarkup: string, fileName: string, background: string, scale = 3) {
  const doc = new DOMParser().parseFromString(svgMarkup, "image/svg+xml");
  const svg = doc.documentElement as unknown as SVGSVGElement;
  // Measure in the live DOM: viewBox.baseVal isn't populated on a parsed, detached document in all browsers.
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;left:-99999px;top:0;visibility:hidden";
  probe.innerHTML = svgMarkup;
  document.body.appendChild(probe);
  const { width, height } = svgSize(probe.querySelector("svg") as SVGSVGElement);
  probe.remove();

  const s = Math.max(1, Math.min(scale, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height))));
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.style.removeProperty("max-width");

  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * s);
    canvas.height = Math.round(height * s);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available in this browser.");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The browser could not encode the PNG.");
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
