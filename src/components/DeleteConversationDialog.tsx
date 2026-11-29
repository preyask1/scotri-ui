// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { Modal } from "./SettingsModal";
import { PRODUCT } from "../brand";

/**
 * Deleting a conversation on the server, for good (Scotri DELETE /v1/conversations/{id}). Says what goes
 * and what stays, offers a backup first, and asks twice before deleting. Where the server can, the
 * owner chooses whether its learnings go too (kept by default: the less destructive choice).
 * `onBackup` and `onDelete` throw a message the dialog shows; `onDelete` closes the dialog itself when it succeeds.
 */
export function DeleteConversationDialog({
  title,
  running,
  canKeepLearnings = false,
  count = 1,
  note,
  onBackup,
  onDelete,
  onClose,
}: {
  title: string;
  /** A turn is still queued or running: the server refuses the delete until it ends. */
  running: boolean;
  /** The server takes `keep_learnings` (capability `delete_keep_learnings`); otherwise learnings always go. */
  canKeepLearnings?: boolean;
  /** How many conversations go (a bulk delete from the sidebar's selection). */
  count?: number;
  /** Shown above the buttons, e.g. which selected conversations are skipped. */
  note?: string;
  /** Absent for a bulk delete: backups are downloaded one by one from each conversation's menu. */
  onBackup?: () => Promise<void>;
  onDelete: (keepLearnings: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [keepLearnings, setKeepLearnings] = useState(canKeepLearnings);
  const [busy, setBusy] = useState<"backup" | "delete" | null>(null);
  const [backedUp, setBackedUp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (what: "backup" | "delete", fn: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await fn();
      if (what === "backup") setBackedUp(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  };

  const many = count > 1;
  const its = many ? "their" : "its";

  return (
    <Modal title={many ? `Delete ${count} conversations?` : "Delete this conversation?"} onClose={() => busy === null && onClose()}>
      <div className="space-y-4 text-sm">
        <p className="font-medium [overflow-wrap:anywhere]">{many ? title : `“${title}”`}</p>
        {canKeepLearnings && (
          <fieldset className="space-y-1.5" disabled={busy !== null}>
            <legend className="sr-only">What to delete</legend>
            {[
              {
                keep: true,
                label: many ? `Delete the conversations, keep what ${PRODUCT} learned` : `Delete the conversation, keep what ${PRODUCT} learned`,
                hint: many ? "Their learnings stay in the team list and keep helping later runs." : "Its learnings stay in the team list and keep helping later runs.",
              },
              { keep: false, label: "Delete everything, learnings too", hint: many ? "As if they never happened." : "As if the conversation never happened." },
            ].map((o) => (
              <label
                key={String(o.keep)}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                  keepLearnings === o.keep ? "border-fg/40 bg-fg/[0.04]" : "border-line hover:bg-fg/[0.03]"
                }`}
              >
                <input
                  type="radio"
                  name="delete-scope"
                  checked={keepLearnings === o.keep}
                  onChange={() => {
                    setKeepLearnings(o.keep);
                    setConfirming(false);
                  }}
                  className="mt-1 accent-current"
                />
                <span>
                  <span className="block font-medium">{o.label}</span>
                  <span className="block text-xs text-muted">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <p className="text-muted">
          {keepLearnings
            ? `This deletes ${its} questions, answers, files and ${PRODUCT}'s working notes for good, on every device. What ${PRODUCT} learned from ${many ? "them" : "it"} stays.`
            : `This deletes ${its} questions, answers, files, learnings and ${PRODUCT}'s working notes for good, on every device.`}{" "}
          Usage and audit records are kept. Folders shared by a ticket stay for the others working on it.
        </p>
        <p className="text-muted">
          {onBackup
            ? "To keep a copy, download a backup first. You can import it later as a new conversation and carry on from there."
            : "To keep a copy of one, cancel and use “Download backup” in its menu first."}
        </p>
        {note && <p className="rounded-lg border border-line px-3 py-2 text-muted">{note}</p>}
        {running && (
          <p role="status" className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-warn">
            A reply is still being written. Stop it or wait for it to finish, then delete.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-bad">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy !== null} className="btn btn-ghost">
            Cancel
          </button>
          {onBackup && (
            <button
              type="button"
              onClick={() => void run("backup", onBackup)}
              disabled={busy !== null}
              className="btn btn-secondary"
            >
              {busy === "backup" ? "Preparing backup…" : backedUp ? "Backup downloaded ✓" : "Download backup first"}
            </button>
          )}
          {confirming ? (
            <button
              type="button"
              autoFocus
              onClick={() => void run("delete", () => onDelete(keepLearnings))}
              disabled={busy !== null || running}
              className="btn bg-bad text-white hover:bg-bad/90"
            >
              {busy === "delete" ? "Deleting…" : many ? `Yes, delete all ${count} for good` : "Yes, delete for good"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy !== null || running}
              className="btn border border-bad/40 text-bad hover:bg-bad/10"
            >
              Delete…
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
