// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { getFileBlob } from "./api/scotriClient";
import type { SharedFile } from "./api/types";

function saveBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  // Revoking at once can cancel the download in Firefox and Safari, which read the URL after click() returns.
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function saveFile(token: string, file: SharedFile) {
  saveBlob(await getFileBlob(token, file.url), file.name);
}

/**
 * Every file of the turn in one zip, named after the run. A file that can't be fetched is left out and
 * named in the result; nothing is saved when none could be.
 */
export async function saveAllFiles(token: string, files: SharedFile[], zipName?: string): Promise<{ failed: string[] }> {
  const fetched = await Promise.all(
    files.map(async (f) => {
      try {
        return { file: f, data: new Uint8Array(await (await getFileBlob(token, f.url)).arrayBuffer()) };
      } catch {
        return { file: f, data: null };
      }
    }),
  );
  const ok = fetched.flatMap((x) => (x.data ? [{ file: x.file, data: x.data }] : []));
  const failed = fetched.filter((x) => x.data === null).map((x) => x.file.name);
  if (ok.length === 0) throw new Error(`Couldn't download ${files.length === 1 ? "the file" : "any of the files"}.`);
  const { buildZip, uniqueNames } = await import("./zip");
  const names = uniqueNames(ok.map((x) => x.file.name));
  const zip = buildZip(
    ok.map((x, i) => {
      const at = Date.parse(x.file.created_at);
      return { name: names[i], data: x.data, modified: Number.isFinite(at) ? new Date(at) : undefined };
    }),
  );
  const jobId = files[0]?.job_id ?? "";
  saveBlob(new Blob([zip as BlobPart], { type: "application/zip" }), zipName ?? `scotri-files-${jobId.slice(0, 8) || "run"}.zip`);
  return { failed };
}
