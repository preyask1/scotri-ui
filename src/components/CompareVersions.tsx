// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { createPortal } from "react-dom";
import type { Turn } from "../history/useHistoryStore";
import { comparePair } from "../history/branches";
import { Modal } from "./SettingsModal";
import { ScotriMarkdown } from "./ScotriMarkdown";

/** What a version's answer column says when there is no finished answer to show. */
function answerState(turn: Turn): string | null {
  switch (turn.status) {
    case "queued":
    case "running":
      return "Still answering. Its reply shows here once it is done.";
    case "failed":
      return `Failed${turn.error ? `: ${turn.error}` : "."}`;
    case "cancelled":
      return "Stopped before it answered.";
    default:
      return turn.result ? null : "No answer was returned.";
  }
}

function Column({
  versions,
  index,
  onPick,
  onShow,
  side,
}: {
  versions: Turn[];
  index: number;
  onPick: (index: number) => void;
  onShow: () => void;
  side: string;
}) {
  const turn = versions[index];
  const state = answerState(turn);
  return (
    <section aria-label={`${side}: version ${index + 1}`} className="flex min-w-0 flex-col rounded-xl border border-line bg-canvas">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <label className="flex items-center gap-2 text-xs text-muted">
          <span className="sr-only">{side} version</span>
          <select
            value={index}
            onChange={(e) => onPick(Number(e.target.value))}
            className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-fg"
          >
            {versions.map((v, i) => (
              <option key={v.jobId} value={i}>
                Version {i + 1} of {versions.length}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={onShow} className="btn btn-ghost btn-sm">
          Show this version
        </button>
      </div>
      <div className="max-h-[60dvh] overflow-y-auto px-4 py-3">
        <p className="mb-3 whitespace-pre-wrap break-words rounded-lg bg-fg/[0.05] px-3 py-2 text-sm">
          {turn.kind === "engagement" ? `Ticket: ${turn.input}` : turn.input}
        </p>
        {state ? (
          <p className="text-sm text-muted">{state}</p>
        ) : (
          <div className="reply text-sm">
            <ScotriMarkdown>{turn.result ?? ""}</ScotriMarkdown>
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Two versions of one message side by side: the message as each version sent it, and its answer.
 * Opens on the version on screen against its neighbour; either side can be switched to any version.
 */
export function CompareVersions({
  versions,
  current,
  onShow,
  onClose,
}: {
  /** Every version of the message, oldest first. */
  versions: Turn[];
  /** The version on screen. */
  current: number;
  /** Shows that version in the conversation (and closes). */
  onShow: (index: number) => void;
  onClose: () => void;
}) {
  const [pair, setPair] = useState(() => comparePair(versions.length, current));
  const show = (i: number) => {
    onShow(i);
    onClose();
  };
  // to the page itself: inside the conversation, an animated ancestor would hold the overlay to its column
  return createPortal(
    <Modal title="Compare versions" onClose={onClose} wide="full">
      <div className="grid gap-3 md:grid-cols-2">
        <Column side="Left" versions={versions} index={pair[0]} onPick={(i) => setPair([i, pair[1]])} onShow={() => show(pair[0])} />
        <Column side="Right" versions={versions} index={pair[1]} onPick={(i) => setPair([pair[0], i])} onShow={() => show(pair[1])} />
      </div>
    </Modal>,
    document.body,
  );
}
