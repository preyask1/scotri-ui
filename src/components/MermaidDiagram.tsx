// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useId, useState } from "react";
import { useTheme } from "../theme/useTheme";
import { CopyButton } from "./CopyButton";
import { DiagramViewer } from "./DiagramViewer";
import { diagramFileName, downloadSvgAsPng } from "./diagramExport";

type MermaidApi = typeof import("mermaid").default;

// Mermaid is ~1 MB; load it only when an answer actually contains a diagram.
let mermaidPromise: Promise<MermaidApi> | null = null;
const loadMermaid = () => (mermaidPromise ??= import("mermaid").then((m) => m.default));

// mermaid.initialize is global, so renders are serialised: two diagrams on screen in different
// themes (or a theme toggle mid-render) must not interleave initialize/render pairs.
let queue: Promise<unknown> = Promise.resolve();

/** Resolves null, without rendering, when the diagram was unmounted (or its source changed) while it waited. */
function renderSvg(id: string, source: string, dark: boolean, signal: { cancelled: boolean }): Promise<string | null> {
  const run = queue.then(async () => {
    if (signal.cancelled) return null;
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      // "strict" encodes HTML in labels and disables click handlers, so a diagram from an
      // answer can't run script in the app.
      securityLevel: "strict",
      theme: dark ? "dark" : "default",
      // A named family, not "inherit": the SVG is also drawn standalone for the PNG download, where
      // there is nothing to inherit from.
      fontFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
      // Labels as SVG <text>, not HTML in <foreignObject>: a canvas that draws foreignObject is
      // tainted in some browsers, which would make the PNG download fail.
      htmlLabels: false,
      flowchart: { htmlLabels: false },
    });
    const { svg } = await mermaid.render(id, source);
    return svg;
  });
  queue = run.catch(() => undefined);
  return run;
}

/** A diagram still being written (its fence isn't closed yet): its source so far, drawn once it is complete. */
export function PendingDiagram({ source }: { source: string }) {
  return (
    <figure className="not-prose my-4 rounded-lg border border-line">
      <div className="flex items-center border-b border-line px-3 py-1 text-[11px] text-muted">
        <span className="font-mono">diagram</span>
        <span className="ml-auto">Drawing once it's complete…</span>
      </div>
      <pre className="overflow-x-auto whitespace-pre px-3 py-2 font-mono text-xs">{source}</pre>
    </figure>
  );
}

/** Draws one mermaid source block; falls back to the source text if it doesn't parse. */
export function MermaidDiagram({ source }: { source: string }) {
  const { theme } = useTheme();
  const id = `mermaid-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [showSource, setShowSource] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  // Keyed by what was rendered, so a source/theme change shows "Drawing…" without resetting state
  // inside the effect.
  const key = `${theme}:${source}`;
  const [out, setOut] = useState<{ key: string; svg?: string; error?: string } | null>(null);
  const current = out?.key === key ? out : null;
  const svg = current?.svg ?? null;
  const error = current?.error ?? null;

  useEffect(() => {
    const signal = { cancelled: false };
    renderSvg(id, source, theme === "dark", signal).then(
      (svg) => svg !== null && !signal.cancelled && setOut({ key, svg }),
      (err: unknown) => {
        // mermaid leaves its error graphic in the body when a render fails; remove it.
        document.getElementById(`d${id}`)?.remove();
        if (!signal.cancelled) setOut({ key, error: err instanceof Error ? err.message : String(err) });
      },
    );
    return () => {
      signal.cancelled = true;
    };
  }, [id, key, source, theme]);

  const fileName = diagramFileName(source);
  const download = async () => {
    if (!svg) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      await downloadSvgAsPng(svg, fileName, theme === "dark" ? "#12151a" : "#f6f4ef");
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  };
  const ready = svg !== null && !error;

  return (
    <figure className="not-prose my-4 rounded-lg border border-line">
      <div className="flex items-center justify-end gap-3 border-b border-line px-3 py-1 text-[11px] text-muted">
        <span className="me-auto font-mono">diagram</span>
        {ready && (
          <>
            <button type="button" onClick={() => setExpanded(true)} className="hover:underline">
              Expand
            </button>
            <button type="button" onClick={download} disabled={downloading} className="hover:underline disabled:opacity-50">
              {downloading ? "Saving…" : "Download PNG"}
            </button>
          </>
        )}
        {!error && (
          <button type="button" onClick={() => setShowSource((s) => !s)} className="hover:underline">
            {showSource ? "Show diagram" : "Show source"}
          </button>
        )}
        <CopyButton text={source} label="Copy source" />
      </div>
      {error || showSource || svg === null ? (
        <div className="px-3 py-2">
          {error && (
            <p className="mb-2 text-xs text-warn">Couldn't draw this diagram: {error}</p>
          )}
          {!error && !showSource && svg === null ? (
            <p className="text-xs text-muted">Drawing diagram…</p>
          ) : (
            <pre className="overflow-x-auto whitespace-pre font-mono text-xs">{source}</pre>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          title="Open to zoom and pan"
          className="block w-full cursor-zoom-in p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
          // svg is mermaid's own output under securityLevel "strict".
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      {downloadError && (
        <p className="px-3 pb-2 text-xs text-warn">Couldn't save the PNG: {downloadError}</p>
      )}
      {expanded && svg && (
        <DiagramViewer
          svg={svg}
          title={fileName.replace(/\.png$/, "")}
          onClose={() => setExpanded(false)}
          onDownload={download}
          downloading={downloading}
        />
      )}
    </figure>
  );
}
