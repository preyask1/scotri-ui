// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import type { ExportKind } from "../exporter";
import { Dropdown } from "./Dropdown";
import { RenameField } from "./RenameField";
import { SoundToggle } from "./SoundToggle";
import { goBack, goForward, useNavHistory } from "../navHistory";
import { Icon } from "./ui";
import { PRODUCT } from "../brand";

interface TopBarProps {
  healthy: boolean | null;
  title: string;
  /** Small context line above/before the title, e.g. "Conversation" or a page name. */
  section: string;
  /** Present on a conversation you own: lets the title be renamed in place. */
  rename?: { hasCustom: boolean; onRename: (name: string) => void };
  /** Changes each time something (the command palette) asks to start renaming. */
  renameRequest?: number;
  /** Present on a conversation with something to export. */
  onExport?: (kind: ExportKind) => void;
  /** Present when the server holds the conversation: one zip with the answers and every file it produced. */
  onBundle?: () => void;
  /** Present for the owner's own server-recorded conversation: a backup "Import conversation" restores. */
  onBackup?: () => void;
  /** Present for the owner's own server-recorded conversation: opens the delete dialog. */
  onDelete?: () => void;
  /**
   * Shown only on a conversation: opens the thread for its owner and history admins only. A link to a
   * single reply by its job id no longer opens for anyone else either, so none is offered.
   */
  shareLink?: string;
  onToggleSidebar: () => void;
  onOpenPalette: () => void;
  /** Present on a conversation: shows or hides the Details panel (Steps, Files, Context). */
  details?: { open: boolean; onToggle: () => void };
}

export function TopBar({ healthy, title, rename, renameRequest, onExport, onBundle, onBackup, onDelete, section, shareLink, onToggleSidebar, onOpenPalette, details }: TopBarProps) {
  // a page supplies its own h1 (its header), so the bar title is only a heading on a conversation
  const Heading = section === "Conversation" ? "h1" : "span";
  const nav = useNavHistory();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [seenRename, setSeenRename] = useState(renameRequest);
  if (renameRequest !== seenRename) {
    setSeenRename(renameRequest);
    if (renameRequest) setEditing(true);
  }
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable — nothing useful to do
    }
  };

  const status =
    healthy === null
      ? { text: "Checking…", dot: "bg-muted", tone: "text-muted" }
      : healthy
        ? { text: "Operational", dot: "bg-ok", tone: "text-ok" }
        : { text: "Backend unreachable", dot: "bg-bad", tone: "text-bad" };

  return (
    <header className="z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas/80 px-3 backdrop-blur-md sm:px-5">
      <div className="flex min-w-0 items-center gap-2">
        <button onClick={onToggleSidebar} className="icon-btn" title="Toggle sidebar (Ctrl B)" aria-label="Toggle sidebar">
          <Icon name="sidebar" />
        </button>
        {/* back and forward through the conversations and pages opened in this tab */}
        <button onClick={goBack} disabled={!nav.canBack} className="icon-btn disabled:opacity-30" title="Back (Alt ←)" aria-label="Back">
          <Icon name="arrowLeft" />
        </button>
        <button
          onClick={goForward}
          disabled={!nav.canForward}
          className="icon-btn max-sm:hidden disabled:opacity-30"
          title="Forward (Alt →)"
          aria-label="Forward"
        >
          <Icon name="arrowRight" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-muted sm:inline">{section}</span>
          <Icon name="chevronRight" className="hidden h-3.5 w-3.5 shrink-0 text-muted sm:block" />
          {rename && editing ? (
            <RenameField
              floating
              value={title}
              hasCustom={rename.hasCustom}
              onSave={(name) => {
                setEditing(false);
                rename.onRename(name);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : rename ? (
            <button
              onClick={() => setEditing(true)}
              title="Rename this conversation"
              aria-label={`${title}. Rename this conversation`}
              className="group/title -mx-1.5 flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-fg/[0.06]"
            >
              <Heading key={title} className="animate-title-in truncate font-medium">
                {title}
              </Heading>
              <Icon name="edit" className="h-3.5 w-3.5 shrink-0 text-muted opacity-60 transition-opacity group-hover/title:opacity-100" />
            </button>
          ) : (
            <Heading className="truncate font-medium">{title}</Heading>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {onExport && (
          <Dropdown
            label="Export this conversation"
            triggerClassName="btn btn-ghost btn-sm"
            trigger={
              <>
                <Icon name="download" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </>
            }
            items={[
              { icon: "file", label: "Markdown (.md)", onSelect: () => onExport("markdown") },
              { icon: "file", label: "Word (.doc)", onSelect: () => onExport("word") },
              { icon: "print", label: "PDF (print)", onSelect: () => onExport("pdf") },
              ...(onBundle
                ? [{ icon: "download" as const, label: "Everything, with files (.zip)", onSelect: onBundle }]
                : []),
              ...(onBackup
                ? [{ icon: "download" as const, label: "Backup to import later (.zip)", onSelect: onBackup }]
                : []),
            ]}
          />
        )}
        {onDelete && (
          <button onClick={onDelete} className="icon-btn text-muted hover:text-bad" title="Delete this conversation" aria-label="Delete this conversation">
            <Icon name="trash" className="h-4 w-4" />
          </button>
        )}
        {shareLink && (
          <Dropdown
            label="Share"
            triggerClassName="btn btn-ghost btn-sm"
            trigger={
              <>
                <Icon name={copied ? "check" : "link"} className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{copied ? "Link copied" : "Share"}</span>
              </>
            }
            items={[
              { icon: "link" as const, label: "Copy link to conversation", hint: "Opens for you and history admins only", onSelect: () => void copyLink(shareLink) },
            ]}
          />
        )}
        <SoundToggle />
        <button onClick={onOpenPalette} className="icon-btn sm:hidden" aria-label="Search and jump to">
          <Icon name="search" />
        </button>
        <div
          role="status"
          title={healthy ? `${PRODUCT}'s API and queue are reachable` : healthy === false ? `${PRODUCT}'s API is not responding` : `Checking ${PRODUCT}'s API`}
          className={`flex h-8 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-medium shadow-card ${status.tone}`}
        >
          <span className="relative flex h-2 w-2">
            {healthy && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-50 ${status.dot}`} />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${status.dot}`} />
          </span>
          <span className="hidden sm:inline">{status.text}</span>
        </div>
        {details && (
          // the sidebar toggle's mirror: the panel on the right
          <button
            type="button"
            onClick={details.onToggle}
            aria-pressed={details.open}
            className={`icon-btn ${details.open ? "bg-fg/[0.08] text-fg" : ""}`}
            title={`${details.open ? "Hide" : "Show"} details: steps, files, context (Ctrl .)`}
            aria-label="Details panel"
          >
            <Icon name="sidebar" className="-scale-x-100" />
          </button>
        )}
      </div>
    </header>
  );
}
