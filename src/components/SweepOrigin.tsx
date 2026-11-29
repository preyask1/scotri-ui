// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import { getConversation, getFiles } from "../api/scotriClient";
import type { ConversationTurnResponse, SharedFile } from "../api/types";
import { FilesPanel } from "./FilesPanel";
import { StepsPanel } from "./StepsPanel";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { Icon } from "./ui";

/**
 * The ticket sweep's own turn, at the top of a conversation that continues it: what the
 * sweep was asked, its whole answer, and on request its steps and files. Read-only and apart from the
 * conversation's turns: those are the person's own, and the server refuses an edit, retry or resume of
 * the sweep's job, so it never enters the turn tree the composer and branch switcher work on.
 */
export function SweepOrigin({
  token,
  jobId,
  conversationId,
  ticketKey,
  onOpenSweeps,
}: {
  token: string;
  jobId: string;
  conversationId: string | null;
  ticketKey: string | null;
  onOpenSweeps: () => void;
}) {
  const [turn, setTurn] = useState<ConversationTurnResponse | null | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [detail, setDetail] = useState<"steps" | "files" | null>(null);
  const [files, setFiles] = useState<SharedFile[] | null>(null);

  // keyed by the sweep's job id where it is used, so a different run starts from a fresh component
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    getConversation(token, conversationId)
      .then((conv) => !cancelled && setTurn(conv.turns.find((t) => t.job_id === jobId) ?? null))
      .catch((err) => !cancelled && setProblem(err instanceof Error ? err.message : "Couldn't load the sweep's answer"));
    return () => {
      cancelled = true;
    };
  }, [token, jobId, conversationId]);

  useEffect(() => {
    if (detail !== "files" || files !== null) return;
    let cancelled = false;
    getFiles(token, jobId)
      .then((r) => !cancelled && setFiles(r.files))
      .catch(() => !cancelled && setFiles([]));
    return () => {
      cancelled = true;
    };
  }, [detail, files, token, jobId]);

  const toggle = (d: "steps" | "files") => setDetail((cur) => (cur === d ? null : d));
  // with no conversation id (a continuation stored before it was kept) there is nothing to load
  const shown = conversationId ? turn : null;

  return (
    <section aria-label="The ticket sweep's investigation" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <Icon name="ticket" className="h-3.5 w-3.5 shrink-0" />
        <span>
          The ticket sweep&apos;s investigation{ticketKey ? ` of ${ticketKey}` : ""}, which this conversation continues
        </span>
        <span className="ml-auto flex gap-1.5">
          <button type="button" onClick={() => setOpen((o) => !o)} className="btn btn-secondary btn-sm" aria-expanded={open}>
            {open ? "Collapse" : "Show"}
          </button>
          <button type="button" onClick={onOpenSweeps} className="btn btn-secondary btn-sm">
            Jira sweeps <Icon name="arrowRight" className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>

      {open && (
        <div className="space-y-3 rounded-2xl border border-dashed border-line-strong p-3 sm:p-4">
          {problem ? (
            <p className="text-sm text-bad">{problem}</p>
          ) : shown === undefined ? (
            <div className="skeleton h-[72px]" aria-busy="true" aria-label="Loading the sweep's answer" />
          ) : shown === null ? (
            <p className="text-sm text-muted">The sweep&apos;s answer is no longer available.</p>
          ) : (
            <>
              <div className="flex justify-end">
                <div className="min-w-0 max-w-[85%] break-words rounded-2xl rounded-br-md bg-sunken px-4 py-2.5 text-sm sm:max-w-[75%]">
                  <span className="mb-1 block text-[11px] uppercase tracking-wide text-muted">Ticket sweep</span>
                  <ScotriMarkdown>{shown.prompt}</ScotriMarkdown>
                </div>
              </div>
              <div className="min-w-0 rounded-2xl border border-line bg-surface/85 px-4 py-3.5 text-sm shadow-card sm:px-5">
                <div className="reply">
                  <ScotriMarkdown>{shown.result ?? shown.error ?? "_The sweep's run ended without an answer._"}</ScotriMarkdown>
                </div>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => toggle("steps")} className="btn btn-secondary btn-sm" aria-pressed={detail === "steps"}>
                  <Icon name="steps" className="h-3.5 w-3.5" /> Steps
                </button>
                <button type="button" onClick={() => toggle("files")} className="btn btn-secondary btn-sm" aria-pressed={detail === "files"}>
                  <Icon name="file" className="h-3.5 w-3.5" /> Files
                </button>
              </div>
              {detail === "steps" && <StepsPanel token={token} jobId={jobId} status={shown.status} />}
              {detail === "files" &&
                (files === null ? (
                  <div className="skeleton h-[48px]" aria-busy="true" />
                ) : files.length === 0 ? (
                  <p className="text-sm text-muted">The sweep&apos;s run published no files.</p>
                ) : (
                  <FilesPanel token={token} files={files} zipName={`scotri-sweep-${ticketKey ?? jobId}`} />
                ))}
            </>
          )}
        </div>
      )}
    </section>
  );
}
