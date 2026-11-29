// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { svgSize } from "./diagramExport";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Full-screen view of one rendered diagram: wheel or buttons to zoom, drag to pan, Esc to close. */
export function DiagramViewer({
  svg,
  title,
  onClose,
  onDownload,
  downloading,
}: {
  svg: string;
  title: string;
  onClose: () => void;
  onDownload: () => void;
  downloading: boolean;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  const fit = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !natural.width) return;
    const zoom = clamp(Math.min((stage.clientWidth - 48) / natural.width, (stage.clientHeight - 48) / natural.height, 1));
    setView({ zoom, x: (stage.clientWidth - natural.width * zoom) / 2, y: (stage.clientHeight - natural.height * zoom) / 2 });
  }, [natural]);

  // Size the SVG at its natural (viewBox) size, so zoom 100% means "as drawn" and text stays sharp.
  useLayoutEffect(() => {
    const el = contentRef.current?.querySelector("svg");
    if (!el) return;
    const size = svgSize(el);
    el.setAttribute("width", String(size.width));
    el.setAttribute("height", String(size.height));
    el.style.maxWidth = "none";
    setNatural(size);
  }, [svg]);

  useEffect(fit, [fit]);

  /** Zoom by `factor`, keeping the point (cx, cy) in stage coordinates fixed; default the centre. */
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const px = cx ?? stage.clientWidth / 2;
    const py = cy ?? stage.clientHeight / 2;
    setView((v) => {
      const zoom = clamp(v.zoom * factor);
      const k = zoom / v.zoom;
      return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") zoomAt(1.25);
      else if (e.key === "-") zoomAt(1 / 1.25);
      else if (e.key === "0") fit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // React's onWheel is passive, so preventDefault (stop the page scrolling) needs a native listener.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  });

  const onPointerDown = (e: ReactPointerEvent) => {
    drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (d) setView((v) => ({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
  };
  const endDrag = () => (drag.current = null);

  const btn =
    "btn btn-secondary btn-sm";

  // Portalled to <body>: a message bubble's fade-in transform would otherwise become the containing
  // block for this fixed overlay and trap it inside the bubble.
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[60] flex flex-col bg-canvas text-fg"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 text-xs">
        <span className="me-auto truncate font-medium">{title}</span>
        <button type="button" className={btn} onClick={() => zoomAt(1 / 1.25)} aria-label="Zoom out">−</button>
        <span className="w-12 text-center font-mono tabular-nums">{Math.round(view.zoom * 100)}%</span>
        <button type="button" className={btn} onClick={() => zoomAt(1.25)} aria-label="Zoom in">+</button>
        <button type="button" className={btn} onClick={fit}>Fit</button>
        <button
          type="button"
          className={btn}
          onClick={() => {
            const stage = stageRef.current;
            if (stage) setView({ zoom: 1, x: (stage.clientWidth - natural.width) / 2, y: 24 });
          }}
        >
          100%
        </button>
        <button type="button" className={btn} onClick={onDownload} disabled={downloading}>
          {downloading ? "Saving…" : "Download PNG"}
        </button>
        <button type="button" className={btn} onClick={onClose}>Close</button>
      </div>
      <div
        ref={stageRef}
        className="relative flex-1 cursor-grab overflow-hidden active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          zoomAt(2, e.clientX - r.left, e.clientY - r.top);
        }}
      >
        <div
          ref={contentRef}
          className="absolute left-0 top-0 origin-top-left select-none"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
          // svg is mermaid's own output under securityLevel "strict".
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[11px] text-muted">
          Scroll or +/− to zoom · drag to pan · double-click to zoom in · 0 to fit · Esc to close
        </p>
      </div>
    </div>,
    document.body,
  );
}
