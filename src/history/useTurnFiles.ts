// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import { getFiles } from "../api/scotriClient";
import type { EngagementStatus, SharedFile } from "../api/types";

const isTerminal = (status: EngagementStatus) => status !== "queued" && status !== "running";
export const isHandoff = (f: SharedFile) => f.name.endsWith("-handoff.md");

/**
 * The markdown files a finished run wrote (GET /v1/engagements/{id}/files), fetched once the turn is
 * terminal — the server publishes them before it reports the job finished. Handoff first. A run
 * that wrote nothing, or one this user can't read (403/404), just shows no files.
 */
export function useTurnFiles(token: string, jobId: string, status: EngagementStatus) {
  const [files, setFiles] = useState<SharedFile[]>([]);
  const terminal = isTerminal(status);

  useEffect(() => {
    if (!terminal || !token) return;
    let cancelled = false;
    getFiles(token, jobId)
      .then((res) => {
        if (cancelled) return;
        setFiles([...res.files].sort((a, b) => Number(isHandoff(b)) - Number(isHandoff(a)) || a.path.localeCompare(b.path)));
      })
      .catch(() => {
        // no files shown; a lost session is the sign-in overlay's to handle (api/scotriClient.ts)
      });
    return () => {
      cancelled = true;
    };
  }, [token, jobId, terminal]);

  return files;
}

