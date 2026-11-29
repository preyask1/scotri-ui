// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useContext, useEffect, useRef, useState } from "react";
import type { ClipboardEvent as ReactClipboardEvent, DragEvent, FormEvent } from "react";
import { uploadFile } from "../api/scotriClient";
import type { Effort, EngagementKind } from "../api/types";
import { ScotriApiError } from "../api/types";
import type { Turn } from "../history/useHistoryStore";
import { clipboardTableAsMarkdown } from "../clipboard";
import { FORMAT_ACTIONS, applyFormat, formatForKey } from "../formatting";
import type { FormatKind } from "../formatting";
import { EFFORTS, EFFORT_HINT, EFFORT_LABEL } from "../effort";
import { Dropdown } from "./Dropdown";
import { ScotriMarkdown } from "./ScotriMarkdown";
import { MAX_TICKETS, ticketKeys } from "../ticketKeys";
import { standingNotice, acknowledgeStanding, standingAcknowledged } from "../jiraApproval";
import { Icon } from "./ui";
import { useCapabilities } from "../auth/capabilities";
import { checkUploads, MAX_ATTACHMENTS } from "../uploadLimits";
import { TemplatesContext } from "../templatesStore";
import { findPlaceholder, matchTemplates, placeholderNames, slashQuery } from "../templates";
import { TEST_RUN_NOTICE, startFreshNotice, keysFromPrompt, keysMissingFromPrompt, parseRecallKeys } from "../startFresh";
import type { FreshOptions } from "../startFresh";
import { PRODUCT } from "../brand";

const NL = String.fromCharCode(10);
const TOOLBAR_KEY = "scotri.composerToolbar";
const readToolbarPref = () => {
  try {
    return localStorage.getItem(TOOLBAR_KEY) === "1";
  } catch {
    return false;
  }
};

export type Attachment = NonNullable<Turn["attachments"]>[number];

interface PendingFile {
  localId: string;
  filename: string;
  size: number;
  status: "uploading" | "ready" | "error";
  uploadId?: string;
  error?: string;
}

interface ComposerProps {
  /**
   * Resolves true when the message was accepted; on false the draft and attachments are kept for another try.
   * Always called with "chat": one box takes questions and ticket keys alike, and the server reads any
   * Jira key in the text before the run starts. "engagement" stays in the type for older ticket turns.
   */
  onSubmit: (kind: EngagementKind, input: string, attachments: Attachment[], fresh?: FreshOptions) => Promise<boolean>;
  disabled: boolean;
  /** How hard Scotri thinks on the next message, and the picker's way to change it. */
  effort: Effort;
  onEffortChange: (effort: Effort) => void;
  token: string;
  /** A starter prompt chosen elsewhere: fills the box and focuses it (a new nonce re-applies it). */
  prefill?: { text: string; kind: EngagementKind; nonce: number } | null;
  /** Called once the prefill is in the box, so the owner clears it and a remount doesn't put it back. */
  onPrefillApplied?: () => void;
  /**
   * "Let Scotri post to Jira this turn": when on, the next message is sent with `jira_approval: "standing"`.
   * The owner turns it off after each send; turning it on asks for confirmation the first time.
   */
  jiraStanding?: boolean;
  onJiraStandingChange?: (on: boolean) => void;
  /** Changes when something else (a refused Jira write) asks to offer the toggle: confirms, or turns it on. */
  standingRequest?: number;
  /**
   * The conversation the box is typing into ("new" for one not started yet). The Composer stays mounted
   * across switches, so the text and attachments are kept per key: switching shows the other
   * conversation's draft, and switching back brings this one back. An upload in flight lands on its own.
   */
  draftKey?: string;
  /**
   * Offer "Start fresh" and "Test run" (POST /v1/chat `recall_exclude`, `evaluation`): only on a new
   * conversation's first message, since a follow-up is seeded with the earlier turns anyway.
   */
  freshControls?: boolean;
  /** The conversation on screen was started as a test run: its follow-ups are sent as test runs too. */
  testRunConversation?: boolean;
}

const NO_FILES: PendingFile[] = [];

/** `map` with `key` set to `v`, or without it when `v` is the empty value, so a cleared draft leaves nothing behind. */
function setEntry<T>(map: Record<string, T>, key: string, v: T): Record<string, T> {
  const isEmpty = v === "" || (Array.isArray(v) && v.length === 0);
  if (isEmpty ? !(key in map) : map[key] === v) return map;
  const out = { ...map };
  if (isEmpty) delete out[key];
  else out[key] = v;
  return out;
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function Composer({
  onSubmit,
  disabled,
  effort,
  onEffortChange,
  token,
  prefill,
  onPrefillApplied,
  jiraStanding = false,
  onJiraStandingChange,
  standingRequest,
  draftKey = "new",
  freshControls = false,
  testRunConversation = false,
}: ComposerProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [filesByKey, setFilesByKey] = useState<Record<string, PendingFile[]>>({});
  const value = values[draftKey] ?? "";
  const files = filesByKey[draftKey] ?? NO_FILES;
  const setValueFor = (key: string, next: string | ((v: string) => string)) =>
    setValues((prev) => setEntry(prev, key, typeof next === "function" ? next(prev[key] ?? "") : next));
  const setValue = (next: string | ((v: string) => string)) => setValueFor(draftKey, next);
  const setFilesFor = (key: string, next: (prev: PendingFile[]) => PendingFile[]) =>
    setFilesByKey((prev) => setEntry(prev, key, next(prev[key] ?? NO_FILES)));
  /** Updates one file wherever it is: its upload can finish after a switch to another conversation. */
  const patchFile = (localId: string, patch: Partial<PendingFile>) =>
    setFilesByKey((prev) => {
      const out: Record<string, PendingFile[]> = {};
      for (const [k, list] of Object.entries(prev)) out[k] = list.map((f) => (f.localId === localId ? { ...f, ...patch } : f));
      return out;
    });
  /** Files left out because the message already has MAX_ATTACHMENTS. */
  const [fileNotice, setFileNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [toolbar, setToolbar] = useState(readToolbarPref);
  const [preview, setPreview] = useState(false);
  // The last spreadsheet paste, so "Paste as plain text" can take the table back out.
  const [pasted, setPasted] = useState<{ markdown: string; plain: string; rows: number; cols: number } | null>(null);
  // Start fresh: on, and the keys typed into its field (null until edited: it then follows the prompt's keys).
  const [freshOn, setFreshOn] = useState(false);
  const [freshText, setFreshText] = useState<string | null>(null);
  const [testRun, setTestRun] = useState(false);
  // The first time the standing toggle is turned on, say what it allows and ask first.
  const [confirmingStanding, setConfirmingStanding] = useState(false);
  // Saved templates: typing "/" lists them; after one is inserted, Tab moves between its {placeholders}.
  const templatesCtx = useContext(TemplatesContext);
  const [filling, setFilling] = useState(false);
  const [menuIndex, setMenuIndex] = useState(0);
  const [menuClosedFor, setMenuClosedFor] = useState<string | null>(null);
  const slash = templatesCtx && templatesCtx.templates.length > 0 && menuClosedFor !== value ? slashQuery(value) : null;
  const matches = slash !== null && templatesCtx ? matchTemplates(templatesCtx.templates, slash) : [];
  const menuOpen = slash !== null;
  const menuOptions = matches.length + 1; // the templates, then "Manage templates"
  const [menuFor, setMenuFor] = useState(slash);
  if (slash !== menuFor) {
    setMenuFor(slash);
    setMenuIndex(0);
  }

  // what belongs to the draft on screen (a notice, the last table paste, template filling) is not carried over
  const [shownKey, setShownKey] = useState(draftKey);
  if (shownKey !== draftKey) {
    setShownKey(draftKey);
    setFileNotice(null);
    setPasted(null);
    setFilling(false);
    setPreview(false);
  }

  const turnOnStanding = () => {
    if (standingAcknowledged()) onJiraStandingChange?.(true);
    else setConfirmingStanding(true);
  };
  const toggleStanding = () => {
    if (jiraStanding) onJiraStandingChange?.(false);
    else turnOnStanding();
  };

  useEffect(() => {
    if (!standingRequest || !onJiraStandingChange) return;
    // a request from the command palette: the confirmation card is opened in response to it
    // oxlint-disable-next-line react/set-state-in-effect
    turnOnStanding();
    textRef.current?.focus();
  }, [standingRequest]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleToolbar = () =>
    setToolbar((v) => {
      try {
        localStorage.setItem(TOOLBAR_KEY, v ? "0" : "1");
      } catch {
        // ignore (private mode, storage disabled, etc.)
      }
      return !v;
    });

  /**
   * Replaces [from, to) with `text` through the browser's own editing command, so Ctrl+Z still
   * undoes formatting and pastes; falls back to a plain state update where that's unavailable.
   */
  const replaceRange = (from: number, to: number, text: string, selStart: number, selEnd: number) => {
    const el = textRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(from, to);
    const done = typeof document.execCommand === "function" && document.execCommand("insertText", false, text);
    if (!done) setValue(el.value.slice(0, from) + text + el.value.slice(to));
    requestAnimationFrame(() => textRef.current?.setSelectionRange(selStart, selEnd));
  };

  /** Puts a template's text in the box, its first placeholder selected ready to type over. */
  const insertTemplate = (text: string) => {
    const el = textRef.current;
    if (!el) return;
    setPreview(false);
    const first = findPlaceholder(text);
    replaceRange(0, el.value.length, text, first ? first[0] : text.length, first ? first[1] : text.length);
    setFilling(first !== null);
  };

  const chooseMenuOption = (index: number) => {
    if (index < matches.length) insertTemplate(matches[index].text);
    else {
      setMenuClosedFor(value);
      templatesCtx?.openManager();
    }
  };

  const format = (kindToApply: FormatKind) => {
    const el = textRef.current;
    if (!el) return;
    setPreview(false);
    const old = el.value;
    const edit = applyFormat(old, el.selectionStart, el.selectionEnd, kindToApply);
    let p = 0;
    while (p < old.length && p < edit.value.length && old[p] === edit.value[p]) p++;
    let q = 0;
    while (q < old.length - p && q < edit.value.length - p && old[old.length - 1 - q] === edit.value[edit.value.length - 1 - q]) q++;
    replaceRange(p, old.length - q, edit.value.slice(p, edit.value.length - q), edit.start, edit.end);
  };

  // Excel / Sheets ranges arrive as HTML tables or tab-separated text: turn them into a table that
  // renders aligned, instead of a smear of tab characters.
  const handlePaste = (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
    const markdown = clipboardTableAsMarkdown(e.clipboardData);
    if (!markdown) {
      // Files copied in Explorer/Finder, or a screenshot: attach them like a picked file. A table
      // takes precedence because Excel also puts a picture of the range on the clipboard.
      const pastedFiles = Array.from(e.clipboardData.files);
      if (pastedFiles.length > 0 && !disabled) {
        e.preventDefault();
        addFiles(pastedFiles);
      }
      return;
    }
    e.preventDefault();
    const el = e.currentTarget;
    const from = el.selectionStart;
    const to = el.selectionEnd;
    const before = from > 0 && el.value[from - 1] !== NL ? NL + NL : "";
    const after = to < el.value.length && el.value[to] !== NL ? NL + NL : NL;
    const insert = before + markdown + after;
    replaceRange(from, to, insert, from + insert.length, from + insert.length);
    const lines = markdown.split(NL);
    setPasted({
      markdown,
      plain: e.clipboardData.getData("text/plain"),
      rows: lines.length - 1,
      cols: lines[0].split(" | ").length,
    });
  };

  const undoTablePaste = () => {
    if (!pasted || !textRef.current) return;
    const at = textRef.current.value.indexOf(pasted.markdown);
    if (at >= 0) replaceRange(at, at + pasted.markdown.length, pasted.plain, at + pasted.plain.length, at + pasted.plain.length);
    setPasted(null);
  };

  // the text is derived while rendering; focusing and telling the owner happen after it is in the box
  const [appliedPrefill, setAppliedPrefill] = useState<typeof prefill>(undefined);
  if (prefill !== appliedPrefill) {
    setAppliedPrefill(prefill);
    if (prefill) setValue(prefill.text);
  }
  useEffect(() => {
    if (!prefill) return;
    const el = textRef.current;
    el?.focus();
    // a template from the palette: its first placeholder is selected, as when picked with "/"
    const first = findPlaceholder(prefill.text);
    if (el && first) el.setSelectionRange(first[0], first[1]);
    // oxlint-disable-next-line react/set-state-in-effect
    setFilling(first !== null);
    onPrefillApplied?.();
  }, [prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  // Grow with the text up to a cap, then scroll — no fixed 3-row slab.
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  // A business user can't start a ticket investigation, so no Jira wording for them.
  const business = useCapabilities().business_profile;
  const tickets = business ? [] : ticketKeys(value);
  const freshKeys = freshText === null ? keysFromPrompt(value) : parseRecallKeys(freshText);
  const fresh: FreshOptions | undefined = freshControls
    ? { evaluation: testRun || undefined, recallExclude: freshOn && freshKeys.length ? freshKeys : undefined }
    : undefined;
  // Start fresh only leaves history out: a key named only in its field is never investigated.
  // A business user can't start a ticket investigation, so adding the key to the message would do nothing.
  const freshMissing = freshControls && freshOn && !business ? keysMissingFromPrompt(freshKeys, value) : [];
  const addMissingKeys = () => {
    const el = textRef.current;
    if (!el) return;
    setPreview(false);
    const end = el.value.length;
    const sep = el.value.trim() === "" ? "" : /\s$/.test(el.value) ? "" : " ";
    const text = sep + freshMissing.join(", ");
    replaceRange(end, end, text, end + text.length, end + text.length);
  };
  const uploading = files.some((f) => f.status === "uploading");
  const failed = files.some((f) => f.status === "error");

  // Upload on pick, so sending isn't held up by a large file and a refused one is flagged right away.
  // Size and count are checked here first (Scotri's limits); anything else the server refuses lands on the chip.
  const addFiles = (picked: FileList | File[] | null) => {
    if (!picked || disabled) return;
    const key = draftKey;
    const { accepted, tooBig, overCount } = checkUploads(
      Array.from(picked),
      files.filter((f) => f.status !== "error").length,
    );
    // too big: flagged on its chip at once, never uploaded
    setFilesFor(key, (prev) => [
      ...prev,
      ...tooBig.map((file) => ({
        localId: crypto.randomUUID(),
        filename: file.name,
        size: file.size,
        status: "error" as const,
        error: `${file.name} is ${formatSize(file.size)}; files can be up to 10 MB.`,
      })),
    ]);
    setFileNotice(
      overCount.length
        ? `A message can have up to ${MAX_ATTACHMENTS} files, so ${overCount.length === 1 ? "this one wasn't" : "these weren't"} added: ${overCount.map((f) => f.name).join(", ")}.`
        : null,
    );
    for (const file of accepted) {
      const localId = crypto.randomUUID();
      setFilesFor(key, (prev) => [...prev, { localId, filename: file.name, size: file.size, status: "uploading" }]);
      uploadFile(token, file)
        .then((res) => patchFile(localId, { status: "ready", uploadId: res.upload_id, filename: res.filename }))
        .catch((err) => {
          // nginx answers a body over its own cap with a bare 413 page, so say what the limit is
          const message =
            err instanceof ScotriApiError && err.status === 413
              ? `${file.name} is over the 10 MB upload limit.`
              : err instanceof Error
                ? err.message
                : "Upload failed";
          patchFile(localId, { status: "error", error: message });
        });
    }
  };

  const removeFile = (localId: string) => {
    setFilesFor(draftKey, (prev) => prev.filter((f) => f.localId !== localId));
    setFileNotice(null);
  };

  // Clear only once the server has accepted the message — if the backend is down the send fails,
  // nothing is recorded in history, and clearing here would lose the draft entirely.
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed || disabled || uploading || failed || sending) return;
    const sentFiles = files;
    // the draft that was sent is the one cleared, even if the person has switched conversations since
    const key = draftKey;
    setSending(true);
    try {
      const ok = await onSubmit(
        "chat",
        trimmed,
        sentFiles.flatMap((f) => (f.uploadId ? [{ uploadId: f.uploadId, filename: f.filename }] : [])),
        fresh,
      );
      if (ok) {
        // each new conversation starts with both off: neither is a standing preference
        setFreshOn(false);
        setFreshText(null);
        setTestRun(false);
        // leave anything typed or attached while the request was in flight
        setValueFor(key, (v) => (v.trim() === trimmed ? "" : v));
        setFilling(false);
        setFilesFor(key, (prev) => prev.filter((f) => !sentFiles.some((s) => s.localId === f.localId)));
        setFileNotice(null);
      }
    } finally {
      setSending(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const canSend = !(disabled || value.trim().length === 0 || uploading || failed || sending);
  const unfilled = filling ? placeholderNames(value) : [];

  return (
    <form
      onSubmit={handleSubmit}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
      className="relative px-3 pb-3 pt-1 sm:px-5 sm:pb-5"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-2">
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Attached files">
            {files.map((f) => (
              <li
                key={f.localId}
                title={f.error}
                className={`animate-pop-in flex max-w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs shadow-card ${
                  f.status === "error" ? "border-bad/30 bg-bad/10 text-bad" : "border-line bg-surface"
                }`}
              >
                <Icon name={f.status === "error" ? "alert" : "file"} className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-medium">{f.filename}</span>
                <span className="shrink-0 text-muted">
                  {f.status === "uploading" ? "uploading…" : f.status === "error" ? "failed" : formatSize(f.size)}
                </span>
                <button
                  type="button"
                  onClick={() => removeFile(f.localId)}
                  aria-label={`Remove ${f.filename}`}
                  className="shrink-0 rounded text-muted transition-colors hover:text-fg"
                >
                  <Icon name="close" className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {failed && (
          <p role="alert" className="text-xs text-bad">
            {files.find((f) => f.status === "error")?.error} Remove the file to send.
          </p>
        )}
        {unfilled.length > 0 && (
          <p id="composer-placeholders" role="status" className="text-xs text-muted">
            Fill in {unfilled.map((n) => `{${n}}`).join(", ")}: <span className="kbd">Tab</span> moves to the next one.
          </p>
        )}
        {fileNotice && (
          <p role="alert" className="text-xs text-warn">
            {fileNotice}
          </p>
        )}

        <div
          className={`relative rounded-2xl border bg-surface shadow-lift transition-all duration-200 focus-within:border-fg/40 focus-within:shadow-pop ${
            dragging ? "border-ok bg-ok/5" : "border-line-strong"
          }`}
        >
          {menuOpen && (
            <ul
              id="template-menu"
              role="listbox"
              aria-label="Templates"
              className="animate-pop-in absolute inset-x-0 bottom-full z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border border-line-strong bg-surface p-1.5 shadow-pop"
            >
              {matches.length === 0 && <li className="px-3 py-2 text-xs text-muted">No template matches “{slash}”. Enter sends it as typed.</li>}
              {[...matches.map((t) => ({ key: t.id, label: t.name, detail: t.text })), { key: "manage", label: "Manage templates…", detail: "" }].map((o, i) => (
                <li
                  key={o.key}
                  id={`template-option-${i}`}
                  role="option"
                  aria-selected={i === menuIndex}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setMenuIndex(i)}
                  onClick={() => chooseMenuOption(i)}
                  className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === menuIndex ? "bg-fg/[0.08]" : ""} ${o.key === "manage" ? "text-muted" : ""}`}
                >
                  <span className="block truncate">{o.label}</span>
                  {o.detail && <span className="block truncate text-xs text-muted">{o.detail}</span>}
                </li>
              ))}
            </ul>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = ""; // allow picking the same file again after removing it
            }}
          />
          {toolbar && (
            <div role="toolbar" aria-label="Formatting" className="animate-fade-in flex flex-wrap items-center gap-0.5 border-b border-line px-2 py-1.5">
              {FORMAT_ACTIONS.map((a, i) => (
                <span key={a.kind} className="flex items-center">
                  {(i === 3 || i === 7) && <span className="mx-1 h-4 w-px bg-line" aria-hidden />}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => format(a.kind)}
                    title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label}
                    aria-label={a.label}
                    className="icon-btn h-7 w-7"
                  >
                    <Icon name={a.icon} className="h-4 w-4" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => setPreview((v) => !v)}
                aria-pressed={preview}
                className={`btn btn-ghost btn-sm ml-auto ${preview ? "bg-fg/[0.08] text-fg" : ""}`}
                title="Preview how your message will render"
              >
                <Icon name="eye" className="h-3.5 w-3.5" />
                Preview
              </button>
            </div>
          )}
          {preview && (
            <div className="reply max-h-[260px] min-h-[52px] overflow-y-auto px-4 py-3 text-[15px]">
              {value.trim() ? <ScotriMarkdown>{value}</ScotriMarkdown> : <p className="text-muted">Nothing to preview yet.</p>}
            </div>
          )}
          <textarea
            ref={textRef}
            data-composer
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onPaste={handlePaste}
            onKeyDown={(e) => {
              if (menuOpen && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const step = e.key === "ArrowDown" ? 1 : -1;
                  setMenuIndex((i) => (i + step + menuOptions) % menuOptions);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMenuClosedFor(value);
                  return;
                }
                // with nothing matching, Enter still sends the text as typed
                if ((e.key === "Enter" && !e.shiftKey && matches.length > 0) || e.key === "Tab") {
                  e.preventDefault();
                  chooseMenuOption(menuIndex);
                  return;
                }
              }
              if (e.key === "Tab" && !e.shiftKey && filling) {
                const el = e.currentTarget;
                const next = findPlaceholder(el.value, el.selectionEnd);
                if (next) {
                  e.preventDefault();
                  el.setSelectionRange(next[0], next[1]);
                  return;
                }
                setFilling(false); // all filled: Tab leaves the box as usual
              }
              const shortcut = formatForKey(e);
              if (shortcut) {
                e.preventDefault();
                format(shortcut);
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
            aria-label={`Message ${PRODUCT}`}
            aria-describedby={[tickets.length ? "composer-tickets" : "", unfilled.length ? "composer-placeholders" : ""].filter(Boolean).join(" ") || undefined}
            aria-autocomplete={templatesCtx ? "list" : undefined}
            aria-controls={menuOpen ? "template-menu" : undefined}
            aria-activedescendant={menuOpen ? `template-option-${menuIndex}` : undefined}
            placeholder={
              business
                ? "Ask about a KPI, a dashboard number or a trend"
                : `Ask ${PRODUCT} anything, or paste a Jira ticket key like PROJ-2041`
            }
            rows={1}
            className={`${preview ? "hidden " : ""}block max-h-[220px] min-h-[52px] w-full resize-none bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-relaxed text-fg outline-none placeholder:text-muted`}
          />
          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            {/* wraps rather than pushing Effort and Send out of the box when every control is shown */}
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={disabled}
                title="Attach files: up to 10 files, 10 MB each (key and certificate files are refused)"
                aria-label="Attach files"
                className="icon-btn"
              >
                <Icon name="paperclip" />
              </button>
              <button
                type="button"
                onClick={toggleToolbar}
                aria-pressed={toolbar}
                title="Formatting options"
                aria-label="Formatting options"
                className={`icon-btn ${toolbar ? "bg-fg/[0.08] text-fg" : ""}`}
              >
                <Icon name="type" />
              </button>
              {templatesCtx && value.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => templatesCtx.requestSave(value)}
                  title="Save this message as a template"
                  aria-label="Save as template"
                  className="icon-btn"
                >
                  <Icon name="star" />
                </button>
              )}
              {onJiraStandingChange && (
                <button
                  type="button"
                  onClick={toggleStanding}
                  disabled={disabled}
                  role="switch"
                  aria-checked={jiraStanding}
                  title={jiraStanding ? `On for this message: ${standingNotice()}` : `Let ${PRODUCT} post to Jira this turn`}
                  className={`btn btn-ghost btn-sm ${jiraStanding ? "bg-warn/15 text-warn hover:bg-warn/20" : ""}`}
                >
                  <Icon name="ticket" className="h-3.5 w-3.5" />
                  <span className="max-sm:sr-only">{jiraStanding ? `${PRODUCT} may post to Jira` : `Let ${PRODUCT} post to Jira this turn`}</span>
                </button>
              )}
              {freshControls && (
                <>
                  <button
                    type="button"
                    onClick={() => setFreshOn((v) => !v)}
                    disabled={disabled}
                    role="switch"
                    aria-checked={freshOn}
                    title="Start fresh: don't read earlier learnings or past runs on the tickets you name"
                    className={`btn btn-ghost btn-sm ${freshOn ? "bg-fg/[0.08] text-fg" : ""}`}
                  >
                    <Icon name="filter" className="h-3.5 w-3.5" />
                    <span className="max-lg:sr-only">Start fresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTestRun((v) => !v)}
                    disabled={disabled}
                    role="switch"
                    aria-checked={testRun}
                    title={TEST_RUN_NOTICE}
                    className={`btn btn-ghost btn-sm ${testRun ? "bg-fg/[0.08] text-fg" : ""}`}
                  >
                    <Icon name="shield" className="h-3.5 w-3.5" />
                    <span className="max-lg:sr-only">Test run</span>
                  </button>
                </>
              )}
              {!freshControls && testRunConversation && (
                <span
                  role="status"
                  title="This conversation started as a test run, so this message is sent as one too"
                  className="ml-1 flex items-center gap-1.5 rounded-lg bg-fg/[0.05] px-2 py-1 text-xs text-muted"
                >
                  <Icon name="shield" className="h-3.5 w-3.5 shrink-0" />
                  <span className="max-sm:sr-only">Test run</span>
                </span>
              )}
              {tickets.length > 0 && (
                <span
                  id="composer-tickets"
                  role="status"
                  title={`${PRODUCT} reads ${tickets.length === 1 ? "this ticket" : "these tickets"} from Jira before it starts${
                    tickets.length === MAX_TICKETS ? ` (up to ${MAX_TICKETS} per message)` : ""
                  }`}
                  className="animate-fade-in ml-1 flex min-w-0 items-center gap-1.5 truncate rounded-lg bg-fg/[0.05] px-2 py-1 text-xs text-muted"
                >
                  <Icon name="ticket" className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    Will read <span className="font-medium text-fg">{tickets.join(", ")}</span> from Jira
                  </span>
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden whitespace-nowrap text-[11px] text-muted sm:inline">
                <span className="kbd">↵</span> send · <span className="kbd">⇧↵</span> new line
              </span>
              <Dropdown
                label={`Effort: ${EFFORT_LABEL[effort]}`}
                direction="up"
                triggerClassName="btn btn-ghost btn-sm"
                trigger={
                  <>
                    <Icon name="spark" className="h-3.5 w-3.5" />
                    <span className="max-sm:hidden">Effort: {EFFORT_LABEL[effort]}</span>
                    <span className="sm:hidden">{EFFORT_LABEL[effort]}</span>
                  </>
                }
                items={EFFORTS.map((level) => ({
                  icon: "spark" as const,
                  label: EFFORT_LABEL[level],
                  hint: EFFORT_HINT[level],
                  selected: level === effort,
                  onSelect: () => onEffortChange(level),
                }))}
              />
              <button
                type="submit"
                disabled={!canSend}
                title={uploading ? "Waiting for uploads to finish" : sending ? "Sending…" : "Send"}
                aria-label="Send"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-fg text-canvas transition-all duration-150 enabled:hover:scale-105 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-25`}
              >
                <Icon name="send" className="h-[18px] w-[18px]" />
              </button>
            </div>
          </div>
        </div>
        {freshControls && freshOn && (
          <div role="group" aria-labelledby="fresh-title" className="animate-fade-in rounded-xl border border-line bg-surface px-3 py-2.5 text-xs shadow-card">
            <label id="fresh-title" htmlFor="fresh-keys" className="font-medium text-fg">
              Start fresh: leave out what {PRODUCT} learned from
            </label>
            <input
              id="fresh-keys"
              value={freshText ?? freshKeys.join(", ")}
              onChange={(e) => setFreshText(e.target.value)}
              placeholder="Ticket keys, like ACME-7128 (up to 10)"
              aria-describedby="fresh-hint"
              spellCheck={false}
              className="mt-1.5 w-full rounded-lg border border-line bg-canvas/60 px-2.5 py-1.5 font-mono text-[13px] text-fg outline-none focus:border-fg/40"
            />
            <p id="fresh-hint" className="mt-1.5 text-muted">
              {freshKeys.length === 0 ? "Name at least one ticket, or nothing is left out. " : ""}
              {startFreshNotice()}
            </p>
            {freshMissing.length > 0 && (
              <div role="status" className="mt-2 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-2 text-warn">
                <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  {freshMissing.join(", ")} {freshMissing.length === 1 ? "isn't" : "aren't"} in your message, so {PRODUCT} won't
                  investigate {freshMissing.length === 1 ? "it" : "them"}. Start fresh only leaves out earlier history.
                </span>
                <button type="button" onClick={addMissingKeys} disabled={disabled} className="btn btn-ghost btn-sm -my-1 shrink-0">
                  Add to message
                </button>
              </div>
            )}
          </div>
        )}
        {freshControls && testRun && (
          <p role="status" className="animate-fade-in flex items-start gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted">
            <Icon name="shield" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {TEST_RUN_NOTICE}
          </p>
        )}
        {confirmingStanding && (
          <div role="alertdialog" aria-labelledby="standing-title" aria-describedby="standing-body" className="animate-pop-in rounded-xl border border-warn/30 bg-warn/10 px-3.5 py-3 text-sm shadow-card">
            <p id="standing-title" className="font-medium text-warn">Let {PRODUCT} post to Jira on your next message?</p>
            <p id="standing-body" className="mt-1 text-[13px] leading-relaxed text-fg">{standingNotice()}</p>
            <div className="mt-2.5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmingStanding(false)} className="btn btn-secondary btn-sm">
                Cancel
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  acknowledgeStanding();
                  setConfirmingStanding(false);
                  onJiraStandingChange?.(true);
                  textRef.current?.focus();
                }}
                className="btn btn-primary btn-sm"
              >
                Allow for this message
              </button>
            </div>
          </div>
        )}
        {jiraStanding && !confirmingStanding && (
          <div role="status" className="animate-fade-in flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
            <Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{standingNotice()}</span>
            <button type="button" onClick={() => onJiraStandingChange?.(false)} className="btn btn-ghost btn-sm -my-1 shrink-0">
              Turn off
            </button>
          </div>
        )}
        {pasted && value.includes(pasted.markdown) && (
          <div role="status" className="animate-pop-in flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-card">
            <span className="flex items-center gap-2">
              <Icon name="table" className="h-4 w-4 text-ok" />
              Pasted {pasted.rows} {pasted.rows === 1 ? "row" : "rows"} × {pasted.cols} columns as a table.
            </span>
            <button type="button" onClick={undoTablePaste} className="btn btn-ghost btn-sm">
              <Icon name="undo" className="h-3.5 w-3.5" />
              Paste as plain text
            </button>
          </div>
        )}
        <p className="text-center text-[11px] text-muted">
          {business
            ? `${PRODUCT} only reads your data and never changes it. Drop files anywhere here to attach them.`
            : `${PRODUCT} is read-only: it plans, analyzes and runs read-only queries, and never edits code or pushes. Drop files anywhere here to attach them.`}
        </p>
      </div>
      {dragging && (
        <div className="pointer-events-none absolute inset-x-3 inset-y-1 flex items-center justify-center rounded-2xl border-2 border-dashed border-ok bg-canvas/70 text-sm font-medium text-ok backdrop-blur-sm sm:inset-x-5">
          Drop to attach
        </div>
      )}
    </form>
  );
}
