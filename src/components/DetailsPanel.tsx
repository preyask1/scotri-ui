// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef, useState } from "react";
import { getFiles } from "../api/scotriClient";
import type { SharedFile } from "../api/types";
import { isTerminalStatus } from "../api/types";
import { useCapabilities } from "../auth/capabilities";
import { useDetails, type DetailsTab } from "../detailsPanel";
import { saveAllFiles } from "../fileDownloads";
import { useLiveRun } from "../history/liveRuns";
import type { Turn } from "../history/useHistoryStore";
import { isHandoff, useTurnFiles } from "../history/useTurnFiles";
import { ContextBreakdown, FreshSessionHint } from "./ContextMeter";
import { FilesPanel } from "./FilesPanel";
import { StepsPanel } from "./StepsPanel";
import { Icon } from "./ui";

const TAB_LABEL: Record<DetailsTab, string> = { steps: "Steps", files: "Files", context: "Context" };

/** "Is ACME-7128 the same as…": a turn's question, short, on one line. */
function snippet(turn: Turn): string {
  const text = (turn.kind === "engagement" ? `Ticket: ${turn.input}` : turn.input).replace(/\s+/g, " ").trim();
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

const byHandoffThenPath = (a: SharedFile, b: SharedFile) =>
  Number(isHandoff(b)) - Number(isHandoff(a)) || a.path.localeCompare(b.path);

/** Every finished turn's files, fetched once each while the whole-conversation view is shown. */
function useConversationFiles(token: string, turns: Turn[]) {
  const [byJob, setByJob] = useState<Record<string, SharedFile[]>>({});
  const finished = turns.filter((t) => isTerminalStatus(t.status)).map((t) => t.jobId);
  const key = finished.join(",");
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    for (const jobId of key ? key.split(",") : []) {
      getFiles(token, jobId)
        .then((res) => !cancelled && setByJob((prev) => ({ ...prev, [jobId]: [...res.files].sort(byHandoffThenPath) })))
        .catch(() => {
          if (!cancelled) setByJob((prev) => ({ ...prev, [jobId]: [] }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [token, key]);
  const loading = finished.some((id) => !(id in byJob));
  return { byJob, loading };
}

function TurnFiles({ token, turn }: { token: string; turn: Turn }) {
  const files = useTurnFiles(token, turn.jobId, turn.status);
  if (!isTerminalStatus(turn.status)) return <p className="text-xs text-muted">Files show here once this turn finishes.</p>;
  if (files.length === 0) return <p className="text-xs text-muted">This turn wrote no files.</p>;
  return <FilesPanel token={token} files={files} />;
}

function ConversationFiles({
  token,
  turns,
  zipName,
  onShowTurn,
}: {
  token: string;
  turns: Turn[];
  zipName: string;
  onShowTurn: (jobId: string) => void;
}) {
  const { byJob, loading } = useConversationFiles(token, turns);
  const [zipping, setZipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withFiles = turns.map((t, i) => ({ turn: t, n: i + 1, files: byJob[t.jobId] ?? [] })).filter((x) => x.files.length > 0);
  const all = withFiles.flatMap((x) => x.files);

  const downloadAll = async () => {
    setError(null);
    setZipping(true);
    try {
      const { failed } = await saveAllFiles(token, all, zipName);
      if (failed.length) setError(`Downloaded the rest; couldn't include ${failed.join(", ")}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't download the files.");
    } finally {
      setZipping(false);
    }
  };

  if (withFiles.length === 0) {
    return <p className="text-xs text-muted">{loading ? "Looking for files…" : "No turn in this conversation wrote files."}</p>;
  }
  return (
    <div className="space-y-3">
      {all.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">
            {all.length} files from {withFiles.length} {withFiles.length === 1 ? "turn" : "turns"}
            {loading && " so far"}
          </span>
          <button type="button" onClick={() => void downloadAll()} disabled={zipping} className="btn btn-ghost btn-sm">
            <Icon name="download" className="h-3.5 w-3.5" />
            {zipping ? "Preparing…" : "Download all as .zip"}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
      {withFiles.map(({ turn, n, files }) => (
        <section key={turn.jobId} aria-label={`Turn ${n} files`}>
          <button
            type="button"
            onClick={() => onShowTurn(turn.jobId)}
            title="Show this turn"
            className="mb-1 block w-full truncate text-left text-[11px] font-medium uppercase tracking-wide text-muted hover:text-fg"
          >
            Turn {n} · <span className="normal-case tracking-normal">{snippet(turn)}</span>
          </button>
          <FilesPanel token={token} files={files} downloadAll={false} />
        </section>
      ))}
    </div>
  );
}

function ContextTab({ turn }: { turn: Turn }) {
  const run = useLiveRun(turn.jobId);
  const live = !isTerminalStatus(turn.status);
  if (!turn.context) {
    return (
      <p className="text-xs text-muted">
        {live ? "The context figures show once the run reports them." : "No context figures were recorded for this turn."}
      </p>
    );
  }
  return (
    <div className="text-xs">
      <ContextBreakdown context={turn.context} subagents={live ? run.subagents : turn.subagents} usage={turn.usage} />
      {!live && turn.kind === "chat" && (
        <div className="mt-3 -mx-1.5">
          <FreshSessionHint context={turn.context} />
        </div>
      )}
    </div>
  );
}

/**
 * The Details panel: one turn's Steps, Files and Context beside the chat (a drawer on a narrow screen).
 * It follows the latest turn until a turn's own button picks another; ‹ › step between turns.
 */
export function DetailsPanel({
  token,
  turns,
  conversationLabel,
}: {
  token: string;
  /** The branch on screen, oldest first. */
  turns: Turn[];
  /** Names the whole-conversation zip. */
  conversationLabel: string;
}) {
  const details = useDetails();
  const caps = useCapabilities();
  const [scope, setScope] = useState<"turn" | "conversation">("turn");
  const panelRef = useRef<HTMLElement>(null);

  // the drawer is modal-ish: Esc closes it and focus moves in
  const drawer = details ? !details.wide && details.open : false;
  useEffect(() => {
    if (!drawer) return;
    panelRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    // a dialog opened from the drawer (a file's viewer) takes its own Esc first
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[aria-modal="true"]') && details?.close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, details]);

  if (!details || !details.open || turns.length === 0) return null;
  // a picked turn that isn't on the branch shown (another version was chosen) falls back to the latest
  const picked = details.jobId ? turns.findIndex((t) => t.jobId === details.jobId) : -1;
  const index = picked >= 0 ? picked : turns.length - 1;
  const turn = turns[index];
  const following = details.jobId === null || turn.jobId === turns[turns.length - 1].jobId;
  const tabs: DetailsTab[] = caps.steps ? ["steps", "files", "context"] : ["files", "context"];
  const tab = tabs.includes(details.tab) ? details.tab : tabs[0];
  const goTo = (i: number) => details.setJobId(i >= turns.length - 1 ? null : turns[i].jobId);

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    details.setTab(next);
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>(`#details-tab-${next}`)?.focus());
  };

  const body = (
    <aside
      ref={panelRef}
      aria-label="Details"
      className={`flex flex-col bg-canvas ${
        details.wide
          ? "w-[360px] shrink-0 border-l border-line"
          : "animate-pop-in fixed inset-y-0 right-0 z-50 w-[min(420px,100vw)] border-l border-line-strong shadow-pop"
      }`}
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
        <div role="tablist" aria-label="Details" className="flex items-center gap-0.5" onKeyDown={onTabKey}>
          {tabs.map((t) => (
            <button
              key={t}
              id={`details-tab-${t}`}
              type="button"
              role="tab"
              aria-selected={t === tab}
              aria-controls="details-tabpanel"
              tabIndex={t === tab ? 0 : -1}
              onClick={() => details.setTab(t)}
              className={`btn btn-ghost btn-sm ${t === tab ? "bg-fg/[0.08] text-fg" : "text-muted"}`}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={details.close}
          className="icon-btn ml-auto"
          title="Hide details (Ctrl .)"
          aria-label="Hide details"
        >
          <Icon name={details.wide ? "columns" : "close"} />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1 border-b border-line px-3 py-2 text-xs">
        <button
          type="button"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          className="icon-btn h-7 w-7 disabled:opacity-30"
          aria-label="Earlier turn"
          title="Earlier turn"
        >
          <Icon name="chevronRight" className="h-3.5 w-3.5 rotate-180" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            Turn {index + 1} of {turns.length}
            {following && <span className="ml-1.5 font-normal text-muted">· latest</span>}
          </p>
          <p className="truncate text-muted" title={turn.input}>
            {snippet(turn)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          disabled={index >= turns.length - 1}
          className="icon-btn h-7 w-7 disabled:opacity-30"
          aria-label="Later turn"
          title="Later turn"
        >
          <Icon name="chevronRight" className="h-3.5 w-3.5" />
        </button>
      </div>

      <div id="details-tabpanel" role="tabpanel" aria-labelledby={`details-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "steps" &&
          (turn.kind === "chat" ? (
            // keyed: another turn starts its own trace
            <StepsPanel key={turn.jobId} token={token} jobId={turn.jobId} status={turn.status} embedded />
          ) : (
            <p className="text-xs text-muted">A ticket engagement has no step trace here; its files hold what it found.</p>
          ))}
        {tab === "files" && (
          <div className="space-y-3">
            <div role="radiogroup" aria-label="Which files" className="flex rounded-lg bg-fg/[0.05] p-0.5 text-xs">
              {(["turn", "conversation"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={scope === s}
                  onClick={() => setScope(s)}
                  className={`flex-1 rounded-md px-2 py-1 transition-colors ${scope === s ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"}`}
                >
                  {s === "turn" ? "This turn" : "Whole conversation"}
                </button>
              ))}
            </div>
            {scope === "turn" ? (
              <TurnFiles key={turn.jobId} token={token} turn={turn} />
            ) : (
              <ConversationFiles
                token={token}
                turns={turns}
                zipName={`scotri-${conversationLabel}-files.zip`}
                onShowTurn={(id) => {
                  details.setJobId(id === turns[turns.length - 1].jobId ? null : id);
                  setScope("turn");
                }}
              />
            )}
          </div>
        )}
        {tab === "context" && <ContextTab turn={turn} />}
      </div>
    </aside>
  );

  if (details.wide) return body;
  return (
    <>
      <div className="animate-backdrop-in fixed inset-0 z-40 bg-ink/40 backdrop-blur-sm" onClick={details.close} aria-hidden />
      {body}
    </>
  );
}
