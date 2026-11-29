// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { branchTurns } from "../history/branches";
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { ADMIN_OVERVIEW_PAGE_URL, ADMIN_PAGE_URL, PLATFORM_MAP_PAGE_URL, PORTAL_PAGE_URL } from "../api/scotriClient";
import { OUTCOME_LABELS } from "../api/types";
import type { ReviewOutcome } from "../api/types";
import type { Page } from "../App";
import { useAuth } from "../auth/AuthContext";
import { useCapabilities } from "../auth/capabilities";
import type { Conversation, Turn } from "../history/useHistoryStore";
import { lastTurn } from "../history/useHistoryStore";
import { conversationTitle } from "../history/conversationTitle";
import { GROUP_NAME_MAX } from "../history/useConversationGroups";
import type { ConversationGroup, ConversationGroups } from "../history/useConversationGroups";
import { initials } from "../initials";
import { AccountMenu } from "./AccountMenu";
import { OutcomeBadge } from "./OutcomeBadge";
import { RenameField } from "./RenameField";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";
import { Icon } from "./ui";
import type { IconName } from "./ui";
import { PRODUCT } from "../brand";

const STATUS_DOT: Record<Turn["status"], string> = {
  queued: "bg-warn animate-breathe",
  running: "bg-warn animate-breathe",
  succeeded: "bg-ok",
  failed: "bg-bad",
  cancelled: "bg-muted",
  incomplete: "bg-warn",
};

const STATUS_LABEL: Record<Turn["status"], string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Done",
  failed: "Failed",
  cancelled: "Stopped",
  incomplete: "Partial",
};

// How long the pointer has to rest over a rail item before it peeks open, and how long it
// lingers after the pointer leaves (so briefly overshooting past the flyout doesn't close it).
const PEEK_OPEN_DELAY_MS = 1200;
const PEEK_CLOSE_DELAY_MS = 300;

// Hover-to-peek is a mouse affordance; on touch (no real hover, coarse pointer) skip it entirely
// so a tap always just selects, and no flyout appears from a synthesized hover.
const supportsHoverPeek = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(hover: hover) and (pointer: fine)").matches;

// Conversations are replaced, never edited, so the count is worked out once per conversation object
// instead of walking its branches twice for every row on every render.
const branchCounts = new WeakMap<Conversation, number>();
function branchCount(conversation: Conversation): number {
  let n = branchCounts.get(conversation);
  if (n === undefined) {
    n = branchTurns(conversation).length;
    branchCounts.set(conversation, n);
  }
  return n;
}

const OUTCOME_DOT: Record<ReviewOutcome, string> = {
  unreviewed: "",
  upheld: "bg-ok",
  partially_upheld: "bg-warn",
  overturned: "bg-bad",
};

/** The review outcome of a conversation's latest turn, once it has a verdict (a succeeded turn) to review. */
function latestOutcome(conversation: Conversation, outcomes: Record<string, ReviewOutcome>): ReviewOutcome | undefined {
  const last = lastTurn(conversation);
  return last?.status === "succeeded" ? outcomes[last.jobId] : undefined;
}

const DAY = 86_400_000;
function groupLabel(updatedAt: number, now: number): string {
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  if (updatedAt >= startOfToday) return "Today";
  if (updatedAt >= startOfToday - DAY) return "Yesterday";
  if (updatedAt >= startOfToday - 6 * DAY) return "Previous 7 days";
  if (updatedAt >= startOfToday - 29 * DAY) return "Previous 30 days";
  return "Older";
}

interface NavItem {
  page: Page;
  label: string;
  /** Compact label for the two-column nav grid. */
  short: string;
  icon: IconName;
  hint: string;
}

interface SharedProps {
  conversations: Conversation[];
  /** Review outcome by job id, from /v1/history. */
  reviewOutcomes: Record<string, ReviewOutcome>;
  selectedId: string | null;
  page: Page | null;
  isAdmin: boolean;
  /** May open the admin panel, an admin or view only: shows the Overview and Admin links. */
  canViewAdmin?: boolean;
  hasToken: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** Hides a conversation from this browser's list; nothing changes on the server. */
  onRemove: (id: string) => void;
  /** Downloads a backup / opens the delete dialog; only offered for the caller's own server-recorded conversations. */
  onBackup?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** Conversations archived in this browser: kept, but listed under a folded "Archived" section. */
  archivedIds?: ReadonlySet<string>;
  onArchive?: (ids: string[]) => void;
  onUnarchive?: (ids: string[]) => void;
  /** Opens the delete dialog for several conversations at once (the ones that can't be deleted are skipped there). */
  onDeleteMany?: (ids: string[]) => void;
  /** Picks a backup file and restores it as a new conversation. */
  onImport?: () => void;
  /** Replies waiting to be read (and, for a handler, new items) on the Feedback link. */
  feedbackBadge: number;
  /** Conversations kept at the top, and ones whose answer arrived while you were elsewhere. */
  pinnedIds: Set<string>;
  unreadIds: Set<string>;
  onTogglePin: (id: string) => void;
  /** The user's own groups; pinned conversations still sit above them. */
  groups: ConversationGroups;
  /** Rename a conversation; an empty name restores the one Scotri gave it. */
  onRename: (id: string, title: string) => void;
  onClearAll: () => void;
  onOpenSettings: () => void;
  onOpenPage: (page: Page) => void;
  onOpenPalette: () => void;
  /** Backend reachability, tinting the logo's top layer green/red; null/omitted keeps it static. */
  healthy?: boolean | null;
}

function useNavItems(hasToken: boolean): NavItem[] {
  const caps = useCapabilities();
  return useMemo(() => {
    if (!hasToken) return [];
    const items: NavItem[] = [];
    if (caps.learnings) items.push({ page: "learnings", label: "Learnings", short: "Learnings", icon: "book", hint: "What past investigations found" });
    if (caps.assigned_reviews) items.push({ page: "assigned", label: "Assigned to me", short: "Assigned", icon: "inbox", hint: "Verdicts an admin asked you to check" });
    if (caps.sweeps) items.push({ page: "sweeps", label: "Jira sweeps", short: "Sweeps", icon: "ticket", hint: "Tickets the scheduled sweep investigated: read and continue them" });
    if (caps.usage) items.push({ page: "usage", label: "My usage", short: "Usage", icon: "chart", hint: "What your runs cost" });
    if (caps.feedback) items.push({ page: "feedback", label: "Feedback", short: "Feedback", icon: "feedback", hint: "Send feedback and read the team's replies" });
    return items;
  }, [caps.learnings, caps.assigned_reviews, caps.sweeps, caps.usage, caps.feedback, hasToken]);
}

type ToolLink = { href: string; label: string; hint: string; icon: IconName };

/** Links out to Scotri's own pages (and the platform map route). The admin panel is Scotri's, served and
 * signed in to on its own (Scotri services/app/static/admin/): nothing is handed to it but the address. */
function useToolLinks(isAdmin: boolean, hasToken: boolean, canViewAdmin = isAdmin): ToolLink[] {
  const caps = useCapabilities();
  return useMemo(() => {
    if (!hasToken) return [];
    const links: ToolLink[] = [];
    if (caps.developer || isAdmin) links.push({ href: PORTAL_PAGE_URL, label: "Developer portal", hint: "API reference with a Try it console", icon: "code" });
    links.push({ href: PLATFORM_MAP_PAGE_URL, label: "Platform map", hint: "Workspaces, tables and lineage", icon: "map" });
    if (canViewAdmin || isAdmin) {
      links.push({ href: ADMIN_OVERVIEW_PAGE_URL, label: "Overview", hint: "Admin overview — Redis, governor, running jobs, mirror freshness", icon: "activity" });
      links.push({ href: ADMIN_PAGE_URL, label: "Admin", hint: "Admin — health, engagements, logs, caller apps, audit", icon: "shield" });
    }
    return links;
  }, [caps.developer, isAdmin, canViewAdmin, hasToken]);
}

function ToolLinkAnchor({ link, rail = false }: { link: ToolLink; rail?: boolean }) {
  return (
    <a
      href={link.href}
      // each is a page of its own (portal, map, admin): open it beside the conversation, not over it
      target="_blank"
      rel="noopener"
      aria-label={link.label}
      title={`${link.label} — ${link.hint} (opens in a new tab)`}
      className={
        rail
          ? "icon-btn flex h-9 w-9 items-center justify-center"
          : "flex h-8 min-w-0 max-w-[3.5rem] flex-1 items-center justify-center rounded-lg text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
      }
    >
      <Icon name={link.icon} className={rail ? undefined : "h-4 w-4"} />
    </a>
  );
}

function AccountFooter({ onOpenSettings, collapsed = false }: { onOpenSettings: () => void; collapsed?: boolean }) {
  const { mode, account } = useAuth();
  const local = mode === "local";
  const label = local ? account || "Account" : "Dev token";
  const avatar = (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fg text-[11px] font-semibold text-canvas">
      {local ? initials(account) : "DV"}
    </span>
  );
  if (collapsed) {
    return local ? (
      <AccountMenu onOpenSettings={onOpenSettings} className="rounded-full">
        {avatar}
      </AccountMenu>
    ) : (
      <button onClick={onOpenSettings} title={`${label} — settings`} aria-label="Account and settings" className="rounded-full">
        {avatar}
      </button>
    );
  }
  const face = (
    <>
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{label}</span>
        <span className="block text-[11px] text-muted">{local ? "Account" : "Settings"}</span>
      </span>
    </>
  );
  const faceClass = "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-fg/[0.06]";
  return (
    <div className="flex items-center gap-1 border-t border-line px-2 py-1.5">
      {local ? (
        <AccountMenu onOpenSettings={onOpenSettings} className={faceClass}>
          {face}
        </AccountMenu>
      ) : (
        <button onClick={onOpenSettings} className={faceClass} aria-label="Account and settings">
          {face}
        </button>
      )}
      <ThemeToggle />
      <SignOutButton />
    </div>
  );
}

/** Signs out on the second click: the first only arms it, since signing out also clears this app's data
 * in this browser (auth/localData.ts). Leaving the button or waiting a few seconds disarms it. Dev mode
 * only: under local sign-in, Sign out is in the account menu. */
function SignOutButton() {
  const { mode, signOut } = useAuth();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  const label = armed ? "Click again to sign out" : "Sign out";
  if (mode === "local") return null;
  return (
    <button
      type="button"
      onClick={() => (armed ? signOut() : setArmed(true))}
      onBlur={() => setArmed(false)}
      title={label}
      aria-label={label}
      // `!`: armed shows while the pointer is still on the button, over .icon-btn's own hover colours
      className={`icon-btn ${armed ? "bg-bad/15! text-bad!" : ""}`}
    >
      <Icon name="logout" />
    </button>
  );
}

/** Inline rename for a group heading: Enter saves, Esc or leaving the field cancels. */
function GroupNameField({ value, onSave, onCancel }: { value: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      autoFocus
      value={draft}
      maxLength={GROUP_NAME_MAX}
      onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={onCancel}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (draft.trim()) onSave(draft);
          else onCancel();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
      aria-label="Group name"
      autoComplete="off"
      className="mb-1 h-7 w-full rounded-md border border-line-strong bg-surface px-2 text-[12px] text-fg outline-none focus:border-fg/50"
    />
  );
}

/** The "more" menu on a conversation row: pin, group, rename, back up, hide, delete. Keyboard-operable. */
function RowMenu({
  label,
  canRename,
  hasCustom,
  pinned,
  groups,
  groupId,
  onAssignGroup,
  onNewGroup,
  onTogglePin,
  onRename,
  onRestore,
  onRemove,
  onBackup,
  onDelete,
  archived = false,
  onArchive,
  onStartSelect,
}: {
  label: string;
  canRename: boolean;
  hasCustom: boolean;
  pinned: boolean;
  groups: ConversationGroup[];
  /** The group this conversation is in, if any. */
  groupId: string | undefined;
  onAssignGroup: (groupId: string | null) => void;
  onNewGroup: (name: string) => void;
  onTogglePin: () => void;
  onRename: () => void;
  onRestore: () => void;
  onRemove: () => void;
  /** Absent when this conversation can't be backed up or deleted here (not yours, or not on the server yet). */
  onBackup?: () => void;
  onDelete?: () => void;
  archived?: boolean;
  /** Archives the conversation, or brings it back when `archived`. */
  onArchive?: () => void;
  /** Starts selecting several conversations, this one first. */
  onStartSelect?: () => void;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [view, setView] = useState<"main" | "groups">("main");
  const [newGroup, setNewGroup] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const groupName = groups.find((g) => g.id === groupId)?.name;

  const close = (returnFocus = true) => {
    setPos(null);
    setView("main");
    setNewGroup("");
    if (returnFocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!pos) return;
    menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    const onDown = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !trigger.current?.contains(e.target as Node)) setPos(null);
    };
    const dismiss = () => setPos(null);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", dismiss);
    };
    // re-run only when the menu opens or closes, not on every position change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos !== null]);

  // switching between the actions and the group list moves focus to the first entry of the new view
  useEffect(() => {
    if (pos) menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const toggle = () => {
    if (pos) return close(false);
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    setView("main");
    setNewGroup("");
    // fixed to the window so the sidebar's scroll area never clips it; flips up near the bottom
    const height = 300;
    const top = r.bottom + 4 + height > window.innerHeight ? r.top - height - 4 : r.bottom + 4;
    setPos({ top: Math.max(8, top), left: Math.max(8, Math.min(r.right - 208, window.innerWidth - 216)) });
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role^="menuitem"]'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  const item = (icon: IconName, text: string, run: () => void, danger = false) => (
    <button
      role="menuitem"
      onClick={() => {
        close(false);
        run();
      }}
      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08] ${
        danger ? "text-bad" : ""
      }`}
    >
      <Icon name={icon} className="h-4 w-4 shrink-0" />
      {text}
    </button>
  );

  return (
    <>
      <button
        ref={trigger}
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={pos !== null}
        title="More"
        aria-label={`More actions for ${label}`}
        className={`icon-btn absolute right-1 top-1/2 h-7 w-7 -translate-y-1/2 bg-sunken/90 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${
          pos ? "opacity-100" : "opacity-0"
        }`}
      >
        <Icon name="more" className="h-4 w-4" />
      </button>
      {pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={`Actions for ${label}`}
            onKeyDown={onKeyDown}
            style={{ top: pos.top, left: pos.left }}
            className="animate-pop-in fixed z-[65] w-52 rounded-xl border border-line-strong bg-surface p-1 text-fg shadow-pop"
          >
            {view === "main" ? (
              <>
                {item("pin", pinned ? "Unpin" : "Pin to top", onTogglePin)}
                <button
                  role="menuitem"
                  aria-haspopup="menu"
                  onClick={() => setView("groups")}
                  className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08]"
                >
                  <Icon name="filter" className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{groupName ? `Group: ${groupName}` : "Add to group…"}</span>
                </button>
                {canRename && item("edit", "Rename", onRename)}
                {hasCustom && item("undo", `Restore ${PRODUCT}'s name`, onRestore)}
                {onBackup && item("download", "Download backup", onBackup)}
                {onStartSelect && item("check", "Select…", onStartSelect)}
                {onArchive && item(archived ? "undo" : "archive", archived ? "Unarchive" : "Archive", onArchive)}
                {item("close", "Hide from this list", onRemove)}
                {onDelete && item("trash", "Delete…", onDelete, true)}
              </>
            ) : (
              <>
                <button
                  role="menuitem"
                  onClick={() => setView("main")}
                  className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[12px] font-medium text-muted outline-none hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08]"
                >
                  <Icon name="reply" className="h-3.5 w-3.5 shrink-0" />
                  Groups
                </button>
                <div className="max-h-48 overflow-y-auto">
                  {groups.map((g) => (
                    <button
                      key={g.id}
                      role="menuitemradio"
                      aria-checked={g.id === groupId}
                      onClick={() => {
                        close(false);
                        onAssignGroup(g.id);
                      }}
                      className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08]"
                    >
                      <span className="w-4 shrink-0 text-center">{g.id === groupId ? "✓" : ""}</span>
                      <span className="min-w-0 flex-1 truncate">{g.name}</span>
                    </button>
                  ))}
                </div>
                {groupId && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      close(false);
                      onAssignGroup(null);
                    }}
                    className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08]"
                  >
                    <Icon name="undo" className="h-4 w-4 shrink-0" />
                    Remove from group
                  </button>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newGroup.trim()) return;
                    close(false);
                    onNewGroup(newGroup);
                  }}
                  className="p-1"
                >
                  <input
                    value={newGroup}
                    onChange={(e) => setNewGroup(e.target.value)}
                    maxLength={GROUP_NAME_MAX}
                    placeholder="New group…"
                    aria-label="New group name"
                    autoComplete="off"
                    className="h-8 w-full rounded-md border border-line-strong bg-canvas px-2 text-[13px] outline-none placeholder:text-muted focus:border-fg/50"
                  />
                </form>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

const NO_IDS: ReadonlySet<string> = new Set();

/** Whether this conversation can be backed up or deleted from here: the caller's own, already on the server. */
function canDelete(conversation: Conversation): boolean {
  return Boolean(conversation.serverConversationId) && !conversation.notMine;
}

/** The expanded sidebar's contents — shared by the normal panel and the collapsed rail's peek flyout. */
function FullSidebarBody({
  conversations,
  reviewOutcomes,
  selectedId,
  page,
  isAdmin,
  canViewAdmin,
  hasToken,
  onSelect,
  onNew,
  onRemove,
  onBackup,
  onDelete,
  archivedIds = NO_IDS,
  onArchive,
  onUnarchive,
  onDeleteMany,
  onImport,
  feedbackBadge,
  pinnedIds,
  unreadIds,
  onTogglePin,
  groups: groupsStore,
  onRename,
  onClearAll,
  onOpenSettings,
  onOpenPage,
  onOpenPalette,
  onPin,
  healthy,
}: SharedProps & {
  /** Present only for the collapsed rail's peek flyout — pins it into a real, sticky expand. */
  onPin?: () => void;
}) {
  const navItems = useNavItems(hasToken);
  const toolLinks = useToolLinks(isAdmin, hasToken, canViewAdmin);
  const [filter, setFilter] = useState("");
  const filterRef = useRef<HTMLInputElement>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingClear) return;
    const t = setTimeout(() => setConfirmingClear(false), 4000);
    return () => clearTimeout(t);
  }, [confirmingClear]);

  // Date.now() isn't read while rendering; a minute tick keeps the "Today / Yesterday" grouping current
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);

  // Selecting several conversations (the "Select" button, a row's menu, or Ctrl/⌘/Shift-click) for a bulk archive or delete.
  const canSelect = Boolean(onArchive || onDeleteMany);
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<string>>(NO_IDS);
  const anchorRef = useRef<string | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const stopSelecting = () => {
    setSelecting(false);
    setChecked(NO_IDS);
    anchorRef.current = null;
  };

  // Pinned first, then the user's groups (in the order they made them), then the rest by date; archived ones apart.
  const { sections, archivedItems } = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const pinnedItems: Conversation[] = [];
    const archivedItems: Conversation[] = [];
    const byGroup = new Map<string, Conversation[]>(groupsStore.groups.map((g) => [g.id, []]));
    const dated: { label: string; items: Conversation[] }[] = [];
    for (const c of conversations) {
      if (q && !conversationTitle(c).toLowerCase().includes(q)) continue;
      if (archivedIds.has(c.id)) {
        archivedItems.push(c);
        continue;
      }
      if (pinnedIds.has(c.id)) {
        pinnedItems.push(c);
        continue;
      }
      const inGroup = byGroup.get(groupsStore.members[c.id]);
      if (inGroup) {
        inGroup.push(c);
        continue;
      }
      const label = groupLabel(c.updatedAt, now);
      const last = dated[dated.length - 1];
      if (last?.label === label) last.items.push(c);
      else dated.push({ label, items: [c] });
    }
    const out: { key: string; label: string; groupId?: string; items: Conversation[] }[] = [];
    if (pinnedItems.length > 0) out.push({ key: "pinned", label: "Pinned", items: pinnedItems });
    for (const g of groupsStore.groups) {
      const items = byGroup.get(g.id) ?? [];
      // an empty group stays visible (so it can be renamed or deleted) unless a filter is narrowing the list
      if (items.length > 0 || !q) out.push({ key: `group:${g.id}`, label: g.name, groupId: g.id, items });
    }
    for (const d of dated) out.push({ key: `date:${d.label}`, ...d });
    return { sections: out, archivedItems };
  }, [conversations, filter, pinnedIds, archivedIds, groupsStore.groups, groupsStore.members, now]);

  // a typed filter opens the archive too, so a match there isn't missed
  const showArchived = archivedOpen || filter.trim() !== "";
  /** The rows on screen, top to bottom: what Shift-click ranges over and "Select all" takes. */
  const visibleIds = useMemo(
    () => [...sections.flatMap((s) => s.items), ...(showArchived ? archivedItems : [])].map((c) => c.id),
    [sections, archivedItems, showArchived],
  );
  const checkedConversations = useMemo(() => conversations.filter((c) => checked.has(c.id)), [conversations, checked]);
  const deletableCount = checkedConversations.filter(canDelete).length;
  const allArchived = checkedConversations.length > 0 && checkedConversations.every((c) => archivedIds.has(c.id));
  const allVisibleChecked = visibleIds.length > 0 && visibleIds.every((id) => checked.has(id));

  const toggleChecked = (id: string, range: boolean) => {
    // read before the updater: React may run it after the anchor below has already moved
    const anchor = anchorRef.current;
    const from = anchor ? visibleIds.indexOf(anchor) : -1;
    const to = visibleIds.indexOf(id);
    setChecked((prev) => {
      const next = new Set(prev);
      if (range && from >= 0 && to >= 0) {
        for (const x of visibleIds.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x);
      } else if (!next.delete(id)) next.add(id);
      return next;
    });
    anchorRef.current = id;
  };

  const onRowClick = (e: ReactMouseEvent, id: string) => {
    if (canSelect && (selecting || e.ctrlKey || e.metaKey || e.shiftKey)) {
      e.preventDefault();
      setSelecting(true);
      toggleChecked(id, e.shiftKey);
      return;
    }
    onSelect(id);
  };

  const runBulk = (action: "archive" | "unarchive" | "delete") => {
    const ids = checkedConversations.map((c) => c.id);
    if (ids.length === 0) return;
    if (action === "archive") onArchive?.(ids);
    else if (action === "unarchive") onUnarchive?.(ids);
    else onDeleteMany?.(ids);
    stopSelecting();
  };

  const renderRow = (conversation: Conversation) => {
    const last = lastTurn(conversation);
    const active = selectedId === conversation.id;
    const outcome = latestOutcome(conversation, reviewOutcomes);
    const isChecked = checked.has(conversation.id);
    const archived = archivedIds.has(conversation.id);
    return (
      <li key={conversation.id} className="group relative">
        {renamingId === conversation.id ? (
          <div className="flex items-start gap-2.5 rounded-lg bg-fg/[0.06] px-2.5 py-1.5">
            <RenameField
              compact
              value={conversationTitle(conversation)}
              hasCustom={Boolean(conversation.customTitle)}
              onSave={(name) => {
                setRenamingId(null);
                onRename(conversation.id, name);
              }}
              onCancel={() => setRenamingId(null)}
            />
          </div>
        ) : (
          <>
            <button
              onClick={(e) => onRowClick(e, conversation.id)}
              // Shift-click would otherwise select the text between the two rows
              onMouseDown={(e) => e.shiftKey && canSelect && e.preventDefault()}
              aria-current={active && !selecting ? "true" : undefined}
              aria-pressed={selecting ? isChecked : undefined}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                (selecting ? isChecked : active) ? "bg-fg/[0.08]" : "hover:bg-fg/[0.05]"
              } ${archived && !selecting ? "opacity-75" : ""}`}
            >
              {selecting ? (
                <span
                  aria-hidden
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                    isChecked ? "border-fg bg-fg text-canvas" : "border-line-strong"
                  }`}
                >
                  {isChecked && <Icon name="check" className="h-3 w-3" />}
                </span>
              ) : unreadIds.has(conversation.id) ? (
                <span role="img" title="New answer" aria-label="New answer" className="h-2 w-2 shrink-0 rounded-full bg-fg ring-2 ring-fg/20" />
              ) : last && (
                <span
                  title={STATUS_LABEL[last.status]}
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[last.status]}`}
                />
              )}
              <span className="min-w-0 flex-1">
                <span
                  key={conversationTitle(conversation)}
                  className={`animate-title-in block truncate text-[13px] ${(active && !selecting) || unreadIds.has(conversation.id) ? "font-semibold" : ""}`}
                >
                  {conversationTitle(conversation)}
                </span>
                {(conversation.turns.length > 1 || outcome) && (
                  <span className="flex items-center gap-1.5 text-[11px] leading-tight text-muted">
                    {branchCount(conversation) > 1 && <span>{branchCount(conversation)} messages</span>}
                    {outcome && <OutcomeBadge outcome={outcome} small />}
                  </span>
                )}
              </span>
            </button>
            {!selecting && (
              <RowMenu
                label={conversationTitle(conversation)}
                canRename={!conversation.notMine}
                hasCustom={Boolean(conversation.customTitle) && !conversation.notMine}
                pinned={pinnedIds.has(conversation.id)}
                groups={groupsStore.groups}
                groupId={groupsStore.members[conversation.id]}
                onAssignGroup={(gid) => groupsStore.assign(conversation.id, gid)}
                onNewGroup={(name) => groupsStore.create(name, conversation.id)}
                onTogglePin={() => onTogglePin(conversation.id)}
                onRename={() => setRenamingId(conversation.id)}
                onRestore={() => onRename(conversation.id, "")}
                onRemove={() => onRemove(conversation.id)}
                onBackup={canDelete(conversation) && onBackup ? () => onBackup(conversation.id) : undefined}
                onDelete={canDelete(conversation) && onDelete ? () => onDelete(conversation.id) : undefined}
                archived={archived}
                onArchive={
                  archived ? onUnarchive && (() => onUnarchive([conversation.id])) : onArchive && (() => onArchive([conversation.id]))
                }
                onStartSelect={
                  canSelect
                    ? () => {
                        setSelecting(true);
                        setChecked(new Set([conversation.id]));
                        anchorRef.current = conversation.id;
                      }
                    : undefined
                }
              />
            )}
          </>
        )}
      </li>
    );
  };

  return (
    <>
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <button
          onClick={onNew}
          title="Home"
          aria-label={`${PRODUCT} home`}
          className="group -ml-1.5 flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors hover:bg-fg/[0.07]"
        >
          <span className="relative flex h-[22px] w-[22px] items-center justify-center">
            <span className="transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">
              <BrandMark size={22} healthy={healthy} />
            </span>
            <Icon
              name="home"
              className="absolute h-[18px] w-[18px] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            />
          </span>
          <span className="font-display text-[15px] font-semibold tracking-[0.1em]">{PRODUCT}</span>
        </button>
        <div className="flex items-center gap-0.5">
          <button onClick={onOpenPalette} className="icon-btn" title="Search or jump to (Ctrl K)" aria-label="Search or jump to">
            <Icon name="search" />
          </button>
          {onPin && (
            <button onClick={onPin} className="icon-btn" title="Keep sidebar open" aria-label="Keep sidebar open">
              <Icon name="sidebar" />
            </button>
          )}
        </div>
      </div>

      <div className="px-3">
        <button onClick={onNew} className="btn btn-primary h-8 w-full">
          <Icon name="plus" />
          New conversation
        </button>
      </div>

      {(navItems.length > 0 || toolLinks.length > 0) && (
        <nav aria-label="Pages" className="mt-2 flex items-center gap-0.5 px-3">
          {navItems.map((item) => {
            const active = page === item.page;
            return (
              <button
                key={item.page}
                onClick={() => onOpenPage(item.page)}
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                title={`${item.label} — ${item.hint}`}
                className={`relative flex h-8 min-w-0 max-w-[3.5rem] flex-1 items-center justify-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors ${
                  active ? "bg-fg/[0.09] text-fg" : "text-muted hover:bg-fg/[0.05] hover:text-fg"
                }`}
              >
                <Icon name={item.icon} className="h-4 w-4 shrink-0" />
                {item.page === "feedback" && feedbackBadge > 0 && (
                  <span
                    aria-label={`${feedbackBadge} new`}
                    className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] font-semibold leading-none text-canvas"
                  >
                    {feedbackBadge > 9 ? "9+" : feedbackBadge}
                  </span>
                )}
              </button>
            );
          })}
          {toolLinks.map((link) => (
            <ToolLinkAnchor key={link.href} link={link} />
          ))}
        </nav>
      )}

      <div className="mt-2 flex items-center justify-between px-5 pt-1.5">
        <span className="flex items-center gap-2">
          <span className="eyebrow">Conversations</span>
          {canSelect && conversations.length > 0 && (
            <button
              type="button"
              onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
              aria-pressed={selecting}
              title={selecting ? "Stop selecting (Esc)" : "Select several to archive or delete (or Ctrl-click a row)"}
              className="rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-fg/[0.06] hover:text-fg"
            >
              {selecting ? "Done" : "Select"}
            </button>
          )}
        </span>
        {/* kept while a filter is typed, even if the list drops to a few: a hidden filter would still narrow it */}
        {(conversations.length > 6 || filter !== "") && (
          <span className="relative flex items-center">
            <input
              ref={filterRef}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && filter) {
                  e.preventDefault();
                  e.stopPropagation();
                  setFilter("");
                }
              }}
              placeholder="Filter"
              aria-label="Filter conversations"
              className={`h-6 rounded-md border bg-fg/[0.05] pl-2 text-xs outline-none transition-all placeholder:text-muted focus:w-32 focus:border-line-strong ${
                filter ? "w-32 border-line-strong pr-6" : "w-24 border-transparent pr-2"
              }`}
            />
            {filter && (
              <button
                type="button"
                onClick={() => {
                  setFilter("");
                  filterRef.current?.focus();
                }}
                title="Clear filter (Esc)"
                aria-label="Clear filter"
                className="absolute right-1 flex h-4 w-4 items-center justify-center rounded text-muted hover:bg-fg/[0.08] hover:text-fg"
              >
                <Icon name="close" className="h-3 w-3" />
              </button>
            )}
          </span>
        )}
      </div>

      <div
        className="mt-1.5 min-h-0 flex-1 overflow-y-auto px-3 pb-3"
        onKeyDown={(e) => {
          if (e.key === "Escape" && selecting) {
            e.preventDefault();
            e.stopPropagation();
            stopSelecting();
          }
        }}
      >
        {conversations.length === 0 && (
          <p className="px-2.5 py-6 text-center text-xs leading-relaxed text-muted">
            Your conversations will appear here.
          </p>
        )}
        {conversations.length > 0 && sections.length === 0 && archivedItems.length === 0 && (
          <div className="px-2.5 py-6 text-center text-xs text-muted">
            <p>No conversations match “{filter}”.</p>
            <button type="button" onClick={() => setFilter("")} className="btn btn-ghost btn-sm mt-2">
              Clear filter
            </button>
          </div>
        )}
        {sections.map((group) => (
          <section key={group.key} className="mb-1">
            {group.groupId && renamingGroupId === group.groupId ? (
              <GroupNameField
                value={group.label}
                onSave={(name) => {
                  setRenamingGroupId(null);
                  groupsStore.rename(group.groupId!, name);
                }}
                onCancel={() => setRenamingGroupId(null)}
              />
            ) : (
              <div className="group/head flex items-center justify-between pr-1">
                <h2 className="min-w-0 truncate px-2.5 pb-1 pt-1.5 text-[11px] font-medium text-muted">{group.label}</h2>
                {group.groupId && (
                  <span className="flex shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/head:opacity-100 [@media(hover:none)]:opacity-100">
                    <button
                      onClick={() => setRenamingGroupId(group.groupId!)}
                      title="Rename group"
                      aria-label={`Rename group ${group.label}`}
                      className="icon-btn h-6 w-6"
                    >
                      <Icon name="edit" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => groupsStore.remove(group.groupId!)}
                      title="Delete group (keeps its conversations)"
                      aria-label={`Delete group ${group.label}`}
                      className="icon-btn h-6 w-6"
                    >
                      <Icon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}
              </div>
            )}
            {group.groupId && group.items.length === 0 && (
              <p className="px-2.5 pb-1 text-[11px] text-muted/80">Empty — use a conversation's menu to add it here.</p>
            )}
            <ul className="space-y-0.5">{group.items.map(renderRow)}</ul>
          </section>
        ))}
        {archivedItems.length > 0 && (
          <section className="mb-1">
            <button
              type="button"
              onClick={() => setArchivedOpen((v) => !v)}
              aria-expanded={showArchived}
              className="flex w-full items-center gap-1 rounded-md px-2.5 pb-1 pt-1.5 text-left text-[11px] font-medium text-muted transition-colors hover:text-fg"
            >
              <Icon name={showArchived ? "chevronDown" : "chevronRight"} className="h-3 w-3 shrink-0" />
              Archived ({archivedItems.length})
            </button>
            {showArchived && <ul className="space-y-0.5">{archivedItems.map(renderRow)}</ul>}
          </section>
        )}
        {conversations.length > 0 && !selecting && (
          <button
            onClick={() => {
              if (confirmingClear) {
                setConfirmingClear(false);
                onClearAll();
              } else setConfirmingClear(true);
            }}
            className={`mt-1 w-full rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
              confirmingClear ? "bg-bad/10 font-medium text-bad" : "text-muted hover:bg-fg/[0.05] hover:text-fg"
            }`}
          >
            {confirmingClear ? "Click again to hide them all (nothing is deleted)" : "Hide all from this list"}
          </button>
        )}
        {onImport && (
          <button
            onClick={onImport}
            className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-muted transition-colors hover:bg-fg/[0.05] hover:text-fg"
          >
            <Icon name="paperclip" className="h-3.5 w-3.5 shrink-0" />
            Import conversation…
          </button>
        )}
      </div>

      {selecting && (
        <div role="toolbar" aria-label="Selected conversations" className="border-t border-line px-3 py-2">
          <div className="flex items-center justify-between px-1 text-xs">
            <span aria-live="polite" className="font-medium">
              {checked.size === 0 ? "Pick conversations" : `${checked.size} selected`}
            </span>
            <button
              type="button"
              onClick={() => setChecked(allVisibleChecked ? NO_IDS : new Set(visibleIds))}
              className="rounded px-1.5 py-0.5 text-muted transition-colors hover:bg-fg/[0.06] hover:text-fg"
            >
              {allVisibleChecked ? "Clear" : "Select all"}
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {(allArchived ? onUnarchive : onArchive) && (
              <button
                type="button"
                onClick={() => runBulk(allArchived ? "unarchive" : "archive")}
                disabled={checked.size === 0}
                className="btn btn-secondary btn-sm flex-1 disabled:opacity-50"
              >
                <Icon name={allArchived ? "undo" : "archive"} className="h-3.5 w-3.5" />
                {allArchived ? "Unarchive" : "Archive"}
              </button>
            )}
            {onDeleteMany && (
              <button
                type="button"
                onClick={() => runBulk("delete")}
                disabled={deletableCount === 0}
                title={
                  checked.size > 0 && deletableCount === 0
                    ? `Only your own conversations, once ${PRODUCT} has recorded them, can be deleted`
                    : undefined
                }
                className="btn btn-sm flex-1 border border-bad/40 text-bad hover:bg-bad/10 disabled:opacity-50"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
                Delete…
              </button>
            )}
            <button type="button" onClick={stopSelecting} className="icon-btn h-7 w-7" title="Stop selecting (Esc)" aria-label="Stop selecting">
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <AccountFooter onOpenSettings={onOpenSettings} />
    </>
  );
}

interface SidebarProps extends SharedProps {
  collapsed?: boolean;
  /** Persistently expands the sidebar (as opposed to the transient hover peek). */
  onExpand?: () => void;
}

export function Sidebar({ collapsed = false, onExpand, ...shared }: SidebarProps) {
  const { conversations, reviewOutcomes, selectedId, page, healthy, onSelect, onNew, onOpenSettings, onOpenPage, feedbackBadge, unreadIds } = shared;
  const navItems = useNavItems(shared.hasToken);
  const toolLinks = useToolLinks(shared.isAdmin, shared.hasToken, shared.canViewAdmin);

  // Resting the pointer on a rail item for PEEK_OPEN_DELAY_MS flies the full sidebar out over
  // the content without disturbing the collapsed layout. Moving away schedules a close a short
  // moment later (cancelled if the pointer lands back on the rail or the flyout in the meantime)
  // so briefly overshooting past the flyout's edge doesn't snap it shut.
  const [peeking, setPeeking] = useState(false);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (openTimerRef.current !== null) clearTimeout(openTimerRef.current);
      if (closeTimerRef.current !== null) clearTimeout(closeTimerRef.current);
    };
  }, []);

  // if the sidebar gets expanded (or something else collapses the peek) from outside, drop it
  if (!collapsed && peeking) setPeeking(false);

  const cancelOpenTimer = () => {
    if (openTimerRef.current !== null) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
  };

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const startPeekTimer = () => {
    if (!supportsHoverPeek() || peeking || openTimerRef.current !== null) return;
    cancelCloseTimer();
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setPeeking(true);
    }, PEEK_OPEN_DELAY_MS);
  };

  const scheduleClosePeek = () => {
    cancelOpenTimer();
    if (closeTimerRef.current !== null) return;
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setPeeking(false);
    }, PEEK_CLOSE_DELAY_MS);
  };

  const closePeekNow = () => {
    cancelOpenTimer();
    cancelCloseTimer();
    setPeeking(false);
  };

  const handleRailKeyDown = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? Math.min(current + 1, items.length - 1) : Math.max(current - 1, 0);
    items[next]?.focus();
  };

  if (collapsed) {
    return (
      <>
        <aside
          aria-label="Sidebar"
          className="flex h-full w-16 shrink-0 flex-col items-center border-r border-line bg-sunken py-4 text-fg"
        >
          <button
            onClick={onNew}
            title="Home"
            aria-label={`${PRODUCT} home`}
            className="group relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-fg/[0.07]"
          >
            <span className="transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0">
              <BrandMark size={24} healthy={healthy} />
            </span>
            <Icon
              name="home"
              className="absolute h-5 w-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            />
          </button>
          <button
            onClick={onNew}
            title="New conversation"
            aria-label="New conversation"
            className="btn btn-primary mt-4 h-9 w-9 rounded-lg px-0"
          >
            <Icon name="plus" />
          </button>
          {(navItems.length > 0 || toolLinks.length > 0) && (
            <nav aria-label="Pages" className="mt-3 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.page}
                  onClick={() => onOpenPage(item.page)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={page === item.page ? "page" : undefined}
                  className={`icon-btn relative h-9 w-9 ${page === item.page ? "bg-fg/[0.09] text-fg" : ""}`}
                >
                  <Icon name={item.icon} />
                  {item.page === "feedback" && feedbackBadge > 0 && (
                  <span
                    aria-label={`${feedbackBadge} new`}
                    className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-fg px-1 text-[10px] font-semibold leading-none text-canvas"
                  >
                    {feedbackBadge > 9 ? "9+" : feedbackBadge}
                  </span>
                )}
                </button>
              ))}
              {toolLinks.map((link) => (
                <ToolLinkAnchor key={link.href} link={link} rail />
              ))}
            </nav>
          )}
          <div className="my-3 h-px w-6 bg-line" />
          <ul
            onMouseEnter={startPeekTimer}
            onMouseLeave={cancelOpenTimer}
            onKeyDown={handleRailKeyDown}
            className="flex-1 space-y-1 overflow-y-auto"
          >
            {conversations.filter((c) => !shared.archivedIds?.has(c.id)).map((conversation) => {
              const last = lastTurn(conversation);
              const active = selectedId === conversation.id;
              const title = conversationTitle(conversation);
              const outcome = latestOutcome(conversation, reviewOutcomes);
              return (
                <li key={conversation.id}>
                  <button
                    onClick={() => onSelect(conversation.id)}
                    title={outcome ? `${title} — ${OUTCOME_LABELS[outcome]}` : title}
                    aria-label={title}
                    className={`relative flex h-9 w-9 items-center justify-center rounded-lg text-[10px] font-semibold uppercase transition-colors ${
                      active ? "bg-fg/[0.1]" : "text-muted hover:bg-fg/[0.06] hover:text-fg"
                    }`}
                  >
                    {title.replace(/^Ticket: /, "").slice(0, 2)}
                    {unreadIds.has(conversation.id) ? (
                      <span role="img" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-fg ring-2 ring-fg/20" aria-label="New answer" />
                    ) : (
                      last && <span className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${STATUS_DOT[last.status]}`} />
                    )}
                    {outcome && OUTCOME_DOT[outcome] && (
                      <span className={`absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full ${OUTCOME_DOT[outcome]}`} />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-2 flex flex-col items-center gap-2">
            <ThemeToggle />
            <AccountFooter onOpenSettings={onOpenSettings} collapsed />
            <SignOutButton />
          </div>
        </aside>

        {peeking &&
          createPortal(
            <div
              onMouseEnter={cancelCloseTimer}
              onMouseLeave={scheduleClosePeek}
              className="animate-slide-in-left fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-line bg-sunken text-fg shadow-pop"
            >
              <FullSidebarBody
                {...shared}
                onSelect={(id) => {
                  onSelect(id);
                  closePeekNow();
                }}
                onNew={() => {
                  onNew();
                  closePeekNow();
                }}
                onOpenPage={(p) => {
                  onOpenPage(p);
                  closePeekNow();
                }}
                onOpenSettings={() => {
                  onOpenSettings();
                  closePeekNow();
                }}
                onOpenPalette={() => {
                  shared.onOpenPalette();
                  closePeekNow();
                }}
                onPin={
                  onExpand &&
                  (() => {
                    closePeekNow();
                    onExpand();
                  })
                }
              />
            </div>,
            document.body,
          )}
      </>
    );
  }

  return (
    <aside aria-label="Sidebar" className="flex h-full w-72 shrink-0 flex-col border-r border-line bg-sunken text-fg">
      <FullSidebarBody {...shared} />
    </aside>
  );
}
