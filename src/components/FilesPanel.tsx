// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getFileText } from "../api/scotriClient";
import { saveAllFiles, saveFile } from "../fileDownloads";
import type { SharedFile } from "../api/types";
import { isHandoff } from "../history/useTurnFiles";
import { CopyButton } from "./CopyButton";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { Icon } from "./ui";

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const downloadErrorText = (file: SharedFile, err: unknown) =>
  `Couldn't download ${file.name}${err instanceof Error && err.message ? `: ${err.message}` : "."}`;

/** Pretty-prints a .json file (two-space indent); anything that doesn't parse is shown as it is. */
function prettyJson(name: string, text: string): string {
  if (!/\.json$/i.test(name)) return text;
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function FileViewer({ token, file, onClose }: { token: string; file: SharedFile; onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // closing the viewer (or opening another file) stops the read instead of letting it land late
    const controller = new AbortController();
    getFileText(token, file.url, controller.signal)
      .then(setText)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not load the file");
      });
    return () => controller.abort();
  }, [token, file.url]);

  const shown = useMemo(() => (text === null ? null : prettyJson(file.name, text)), [file.name, text]);

  // A modal: focus moves in, Tab stays inside, Esc closes, and focus returns to where it was.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = dialogRef.current;
    node?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !node) return;
      const focusable = node.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])");
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, []);

  // Portalled to <body>: the turn fade-in animation leaves a transform on its ancestors, which would
  // make `fixed` position the dialog inside the message (off-screen) instead of the window.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 px-4 py-6 backdrop-blur-sm animate-backdrop-in"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={file.name}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-3xl flex-col rounded-2xl border border-line-strong bg-surface text-fg shadow-pop animate-pop-in"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-sm font-semibold">{file.name}</h2>
            <p className="truncate font-mono text-[11px] text-muted">{file.path}</p>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted">
            {shown !== null && <CopyButton text={shown} label="Copy" />}
            <button
              type="button"
              onClick={() => saveFile(token, file).catch((err) => setError(downloadErrorText(file, err)))}
              className="transition-colors hover:text-fg"
            >
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-md px-2 py-1 text-base leading-none hover:bg-fg/[0.07]"
            >
              ×
            </button>
          </div>
        </div>
        <div className="overflow-y-auto px-5 py-4 text-sm">
          {error ? (
            <p className="text-bad">{error}</p>
          ) : text === null ? (
            <p className="text-muted">Loading…</p>
          ) : shown === null ? null : file.name.endsWith(".md") ? (
            <div className="reply">
              <ScotriMarkdown>{text}</ScotriMarkdown>
            </div>
          ) : (
            <pre className="whitespace-pre-wrap break-words font-mono text-xs">{shown}</pre>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function FilesPanel({
  token,
  files,
  zipName,
  downloadAll: offerDownloadAll = true,
}: {
  token: string;
  files: SharedFile[];
  /** The zip's name; by default named after the run. */
  zipName?: string;
  /** Off where one "Download all" covers several lists (the whole conversation). */
  downloadAll?: boolean;
}) {
  const [open, setOpen] = useState<SharedFile | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);

  const downloadAll = async () => {
    setDownloadError(null);
    setZipping(true);
    try {
      const { failed } = await saveAllFiles(token, files, zipName);
      if (failed.length) setDownloadError(`Downloaded the rest; couldn't include ${failed.join(", ")}.`);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Couldn't download the files.");
    } finally {
      setZipping(false);
    }
  };

  return (
    <>
      {offerDownloadAll && files.length > 1 && (
        <div className="mb-1.5 flex justify-end">
          <button type="button" onClick={() => void downloadAll()} disabled={zipping} className="btn btn-ghost btn-sm">
            <Icon name="download" className="h-3.5 w-3.5" />
            {zipping ? "Preparing…" : `Download all (${files.length}) as .zip`}
          </button>
        </div>
      )}
      <ul className="card space-y-1 p-2 text-xs">
        {files.map((f) => (
          <li key={f.path} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-fg/[0.04]">
            <button
              type="button"
              onClick={() => setOpen(f)}
              className="min-w-0 flex-1 truncate text-left font-mono hover:text-fg"
              title={f.path}
            >
              {f.name}
            </button>
            {isHandoff(f) && (
              <span className="shrink-0 rounded-full bg-ok/10 px-2 py-0.5 text-[11px] font-medium text-ok">
                Handoff
              </span>
            )}
            <span className="shrink-0 text-muted">{formatSize(f.size)}</span>
            <button
              type="button"
              onClick={() => setOpen(f)}
              className="shrink-0 text-muted transition-colors hover:text-fg"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => {
                setDownloadError(null);
                saveFile(token, f).catch((err) => setDownloadError(downloadErrorText(f, err)));
              }}
              className="shrink-0 text-muted transition-colors hover:text-fg"
            >
              Download
            </button>
          </li>
        ))}
      </ul>
      {downloadError && (
        <p role="alert" className="mt-1.5 px-2 text-xs text-bad">
          {downloadError}
        </p>
      )}
      {open && <FileViewer token={token} file={open} onClose={() => setOpen(null)} />}
    </>
  );
}
