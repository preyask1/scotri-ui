// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthDiagnostics } from "./auth/AuthDiagnostics";
import { onUnauthorized } from "./auth/sessionExpiry";
import type { ApiFailure } from "./auth/signin-diagnostics";
import { cancelJob, checkHealth, deleteConversation as deleteConversationOnServer, getAdminMe, getChat, getConversation, getHistory, getMe, getReviews, importConversation as importBackup, renameByJob, renameConversation, startChat, startEngagement } from "./api/scotriClient";
import { isTerminalStatus, ScotriApiError } from "./api/types";
import { businessRefusal, refusalSuggestions } from "./businessProfile";
import type { Capabilities, ContinuedFrom, Effort, EngagementKind, HistoryEngagement, JiraApproval, Me, SweepRun } from "./api/types";
import { ALL_CAPABILITIES, CapabilitiesContext, NO_CAPABILITIES } from "./auth/capabilities";
import { pushPath, replacePath, syncFromHistory } from "./navHistory";
import { DetailsContext, useDetailsState } from "./detailsPanel";
import { useAuth } from "./auth/AuthContext";
import { TemplatesContext, useTemplatesStore } from "./templatesStore";
import type { TemplatesContextValue } from "./templatesStore";
import { Composer } from "./components/Composer";
import type { FeedbackTarget } from "./components/FeedbackDialog";
import { ConversationView } from "./components/ConversationView";
import { AmbientBackground } from "./components/AmbientBackground";
import { setBackgroundMotion, useBackgroundMotion, useBackgroundPalette } from "./components/backgroundPrefs";
import { Sidebar } from "./components/Sidebar";
import { conversationTitle } from "./history/conversationTitle";
import { TopBar } from "./components/TopBar";
import type { Command } from "./components/CommandPalette";

// Pages and dialogs load when first opened, so the first screen ships less code.
const AssignedView = lazy(() => import("./components/AssignedView").then((m) => ({ default: m.AssignedView })));
const UsageView = lazy(() => import("./components/UsageView").then((m) => ({ default: m.UsageView })));
const LearningsView = lazy(() => import("./components/LearningsView").then((m) => ({ default: m.LearningsView })));
const SweepsView = lazy(() => import("./components/SweepsView").then((m) => ({ default: m.SweepsView })));
const FeedbackView = lazy(() => import("./components/FeedbackView").then((m) => ({ default: m.FeedbackView })));
const FeedbackDialog = lazy(() => import("./components/FeedbackDialog").then((m) => ({ default: m.FeedbackDialog })));
const CommandPalette = lazy(() => import("./components/CommandPalette").then((m) => ({ default: m.CommandPalette })));
const SettingsModal = lazy(() => import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal })));
const SaveTemplateDialog = lazy(() => import("./components/TemplateDialogs").then((m) => ({ default: m.SaveTemplateDialog })));
const TemplatesDialog = lazy(() => import("./components/TemplateDialogs").then((m) => ({ default: m.TemplatesDialog })));
const ShortcutsDialog = lazy(() => import("./components/ShortcutsDialog").then((m) => ({ default: m.ShortcutsDialog })));
const DetailsPanel = lazy(() => import("./components/DetailsPanel").then((m) => ({ default: m.DetailsPanel })));
const DeleteConversationDialog = lazy(() => import("./components/DeleteConversationDialog").then((m) => ({ default: m.DeleteConversationDialog })));
import { EmptyState, ErrorBanner, NoticeBanner, SkeletonRows } from "./components/ui";
import { ReadOnlyBar } from "./components/ReadOnlyBar";
import { SweepOrigin } from "./components/SweepOrigin";
import { useTheme } from "./theme/useTheme";
import type { Attachment } from "./components/Composer";
import type { Turn } from "./history/useHistoryStore";
import type { Conversation } from "./history/useHistoryStore";
import { findConversation, newConversationId, useHistoryStore } from "./history/useHistoryStore";
import { usePendingPolls } from "./history/usePolling";
import { useConversationGroups } from "./history/useConversationGroups";
import { useIdSet } from "./history/useIdSet";
import { useHiddenIds } from "./history/useHiddenIds";
import { branchTurns, planTurn, serverTurn } from "./history/branches";
import { notifyAnswer } from "./notify";
import { cueForTransition, isGateRefusal, successCue } from "./audio/soundCues";
import { playCue, soundMode } from "./audio/scotriSound";
import { extractQuestions } from "./components/questions";
import { effortForTurn, effortToSend, newConversationEffort, saveEffort } from "./effort";
import { APPROVE_PROMPT, approvalErrorText, approvalFor } from "./jiraApproval";
import type { EffortChoice } from "./effort";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useStableCallback } from "./useStableCallback";
import { useFeedbackBadge } from "./history/useFeedbackBadge";
import type { FreshOptions } from "./startFresh";
import { hiddenIdsFor, idsToUnhide, serverTitlesFor, toMillis, useMergedConversations, useServerHistory } from "./history/useServerHistory";
import { PRODUCT } from "./brand";

// A conversation's URL is /c/<its id>. The id is generated in this browser; a job id in that slot
// (an older bookmark, or a link to a single job) is looked up on the server instead.
const CONVERSATION_PATH = /^\/c\/([A-Za-z0-9_-]+)\/?$/;
const idFromLocation = () => CONVERSATION_PATH.exec(window.location.pathname)?.[1] ?? null;
// In place of an answer the job store no longer has: the durable history keeps only the prompt and outcome.
const expiredResult = () => `_This answer has expired from ${PRODUCT}'s short-term job store. The prompt and outcome are kept; send the prompt again for a fresh answer._`;
const expiredDetail = () => `The details of this run have expired from ${PRODUCT}'s short-term job store.`;
const RETRY_WORDS = /^(retry|try again|resend|send again|re-?run)[.!]?$/i;
// Pages other than a conversation, each at its own path.
export type Page = "learnings" | "assigned" | "sweeps" | "usage" | "feedback";
const PAGE_PATHS: Record<Page, string> = { learnings: "/learnings", assigned: "/assigned", sweeps: "/sweeps", usage: "/usage", feedback: "/feedback" };
// The sweep run a conversation continues, as the history store keeps it.
const continuedFromOf = (c: ContinuedFrom) => ({ jobId: c.job_id, ticketKey: c.ticket_key, conversationId: c.conversation_id });
const pageFromLocation = (): Page | null =>
  (Object.keys(PAGE_PATHS) as Page[]).find((p) => window.location.pathname.replace(/\/$/, "") === PAGE_PATHS[p]) ?? null;

// Whether the desktop sidebar was last left expanded or collapsed to a rail. Mobile's off-canvas
// drawer has its own (unsaved) hidden-by-default state, so this is only ever read/written outside it.
const SIDEBAR_PREFERENCE_KEY = "scotri.sidebarExpanded";
const readSidebarPreference = (): boolean => {
  try {
    return localStorage.getItem(SIDEBAR_PREFERENCE_KEY) !== "0";
  } catch {
    return true;
  }
};

export default function App() {
  const { mode, token, hasToken, accountId } = useAuth();
  const {
    conversations,
    addTurn,
    setServerConversationId,
    updateTurn,
    setTitles,
    applyServerTitles,
    importConversation,
    mergeServer,
    setContinuedFrom,
    removeConversation,
    clearAll,
  } = useHistoryStore(accountId, () =>
    setToast(`Couldn't save your history in this browser (its storage is full or blocked). Recent conversations may be gone after a reload; ones ${PRODUCT} has finished still open from your history on the server.`),
  );
  // "/" is the new-conversation page, so a reload there stays on it rather than jumping to the latest conversation.
  const [selectedId, setSelectedId] = useState<string | null>(idFromLocation);
  const [page, setPage] = useState<Page | null>(pageFromLocation);
  // the sweep run to open when the Jira sweeps page is reached from a conversation that continues it
  const [sweepFocus, setSweepFocus] = useState<string | null>(null);
  const background = useBackgroundPalette();
  const shiftBackground = background.shift;
  const backgroundMotion = useBackgroundMotion();
  const [caps, setCaps] = useState<Capabilities>(NO_CAPABILITIES);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  // may open the admin panel: an admin, or view only
  const [canViewAdmin, setCanViewAdmin] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [feedbackTarget, setFeedbackTarget] = useState<FeedbackTarget | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(!hasToken);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    window.innerWidth >= 768 ? readSidebarPreference() : false,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Why /v1/me refused this sign-in: reason code, correlation id, matched username
  const [authFailure, setAuthFailure] = useState<ApiFailure | null>(null);
  // A business user's prompt the server turned away: its own plain-language reason,
  // shown as a friendly note rather than an error.
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  /** One-click rephrasings of a refused business prompt, shown with the notice. */
  const [noticeSuggestions, setNoticeSuggestions] = useState<string[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // A starter prompt picked on the empty state: the composer fills itself from this (nonce re-triggers it).
  const [prefill, setPrefill] = useState<{ text: string; kind: EngagementKind; nonce: number } | null>(null);
  const clearPrefill = useCallback(() => setPrefill(null), []);
  // saved prompt templates: the store, and which of its two dialogs is open
  const templateStore = useTemplatesStore();
  const [savingTemplate, setSavingTemplate] = useState<string | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const templatesContext = useMemo<TemplatesContextValue>(
    () => ({ ...templateStore, requestSave: setSavingTemplate, openManager: () => setTemplatesOpen(true) }),
    [templateStore],
  );
  const { toggleTheme } = useTheme();
  const importAttempted = useRef(new Set<string>());
  /** Conversations already brought up to date with the server's copy this page load. */
  const serverMerged = useRef(new Set<string>());
  /** Turns with a retry or edit being sent right now: a second send of the same turn is refused (no duplicate jobs). */
  const replacingInFlight = useRef(new Set<string>());
  /** The branch shown in each conversation, by its tip turn; unset shows the newest turn's branch. */
  const [tips, setTips] = useState<Record<string, string>>({});
  // How hard Scotri thinks on the next message. A conversation keeps its level between turns.
  const [effortChoice, setEffortChoice] = useState<EffortChoice>(newConversationEffort);
  // "Let Scotri post to Jira this turn": off by default, and off again after each message is sent.
  const [jiraStanding, setJiraStanding] = useState(false);
  // Asks the composer to offer the toggle (from a refusal's "let Scotri post" button): it still confirms first.
  const [standingRequest, setStandingRequest] = useState(0);
  /** Ids opened by link that the server won't show this caller (someone else's, or gone): a "not available" view. */
  const [unavailableIds, setUnavailableIds] = useState<Set<string>>(() => new Set());
  const showBranch = useCallback((conversationId: string, tipJobId: string) => {
    setTips((prev) => (prev[conversationId] === tipJobId ? prev : { ...prev, [conversationId]: tipJobId }));
  }, []);
  const meRef = useRef<Me | null>(null);
  const renamingRef = useRef(new Set<string>());
  const [pendingTitles, setPendingTitles] = useState<Record<string, string | null>>({});
  const [toast, setToast] = useState<string | null>(null);
  /** A short confirmation (deleted, imported): the toast's place, without its error colour. */
  const [notice, setNotice] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  /** The conversation the delete dialog is open for (its local id). */
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** The conversations a bulk delete (the sidebar's selection) is open for. */
  const [bulkDeleteIds, setBulkDeleteIds] = useState<string[] | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [renameRequest, setRenameRequest] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const pinned = useIdSet("scotri.pinned");
  const unread = useIdSet("scotri.unread");
  /** Archived in this browser: still kept and openable, listed under the sidebar's folded "Archived" section. */
  const archived = useIdSet("scotri.archived");
  const groups = useConversationGroups();
  // Conversations removed from the sidebar: the server's history must not bring them straight back as stubs.
  const hidden = useHiddenIds();

  // Below md, the sidebar is an off-canvas drawer that starts hidden; at/above it, an inline
  // panel that's expanded or collapsed to a rail. Crossing that breakpoint should always land on
  // the right default for its side (hidden vs. whatever the user last had on desktop) rather than
  // carrying over whichever of those two unrelated states happened to be set.
  const sidebarOpenRef = useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;
  const desktopSidebarPreference = useRef(readSidebarPreference());
  const isMobileRef = useRef(window.innerWidth < 768);

  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      if (mobile === isMobileRef.current) return;
      if (mobile) {
        desktopSidebarPreference.current = sidebarOpenRef.current;
        setSidebarOpen(false);
      } else {
        setSidebarOpen(desktopSidebarPreference.current);
      }
      isMobileRef.current = mobile;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Persist the desktop expanded/collapsed choice — but not the mobile drawer's forced-hidden
  // state, which isn't a preference the user set.
  useEffect(() => {
    if (isMobileRef.current) return;
    desktopSidebarPreference.current = sidebarOpen;
    try {
      localStorage.setItem(SIDEBAR_PREFERENCE_KEY, sidebarOpen ? "1" : "0");
    } catch {
      // ignore (private mode, storage disabled, etc.)
    }
  }, [sidebarOpen]);

  // Cmd/Ctrl+B toggles the sidebar and Cmd/Ctrl+K opens the command palette, matching Slack/VS Code/etc.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // the composer claims Ctrl+B (bold) and Ctrl+Shift+K (link) before they get here
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (key === ".") {
        e.preventDefault();
        toggleDetailsRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // "?" opens the shortcuts list, unless the person is typing somewhere
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      e.preventDefault();
      setShortcutsOpen(true);
    };
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  /** Selects a conversation and keeps the address bar in step with it (push = its own history entry). */
  const select = useCallback((id: string | null, mode: "push" | "replace" = "push") => {
    setPage(null);
    setSelectedId(id);
    const path = id ? `/c/${id}` : "/";
    if (window.location.pathname !== path) {
      if (mode === "push") pushPath(path);
      else replacePath(path);
    }
  }, []);

  const openPage = useCallback((next: Page) => {
    setPage(next);
    if (pageFromLocation() !== next) pushPath(PAGE_PATHS[next]);
  }, []);

  /** Puts a template in the message box; from a page, in a new conversation's. */
  const insertTemplate = useCallback(
    (text: string) => {
      if (page) select(null);
      setPrefill({ text, kind: "chat", nonce: Date.now() });
    },
    [page, select],
  );

  useEffect(() => {
    // canonicalize the URL for whatever was selected at load (e.g. "/c/x/" -> "/c/x")
    if (!pageFromLocation()) select(selectedId, "replace");
    const onPopState = () => {
      syncFromHistory();
      setPage(pageFromLocation());
      setSelectedId(idFromLocation());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await checkHealth();
        if (!cancelled) setHealthy(res.ok && res.redis);
      } catch {
        if (!cancelled) setHealthy(false);
      }
    };
    check();
    const id = setInterval(check, 15000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  // Local sign-in: a lost session is handled once, in api/scotriClient.ts (the re-login overlay, then the call
  // is retried). Dev mode has only the shared token: a 401 anywhere (poll, steps, submit, stop) means it is
  // missing or invalid, so prompt for a new one.
  useEffect(
    () =>
      onUnauthorized(() => {
        if (mode !== "dev") return;
        setSubmitError("Your token was rejected (401). Enter a valid token to continue.");
        setSettingsOpen(true);
      }),
    [mode],
  );

  // Show the admin links only to a caller who may open the panel: an ADMIN_ROLES role, or the view-only
  // admin_view privilege. Any failure (no token, an older server without /v1/admin/me, a
  // network blip) just leaves the links hidden.
  useEffect(() => {
    if (!hasToken) {
      setIsAdmin(false);
      setCanViewAdmin(false);
      return;
    }
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    // What this caller may do. A server older than roles has no /v1/me (404): every
    // feature as before, and the admin link from /v1/admin/me. Any other failure (a network blip, 503, 403)
    // must not hand out every capability: keep none, and ask again with backoff.
    const load = (attempt: number) =>
      getMe(token)
        .then((me) => {
          if (cancelled) return;
          setAuthFailure(null);
          setMe(me);
          meRef.current = me;
          // a server older than feedback sends no feedback flags: spread over the defaults so they stay false
          setCaps({ ...ALL_CAPABILITIES, ...me.capabilities });
          setIsAdmin(me.capabilities.admin);
          setCanViewAdmin(me.capabilities.admin || me.capabilities.admin_view === true);
        })
        .catch((err) => {
          if (cancelled) return;
          setMe(null);
          meRef.current = null;
          const auth = err instanceof ScotriApiError && err.auth ? err.auth : null;
          setAuthFailure(auth);
          if (err instanceof ScotriApiError && err.status === 404) {
            setCaps(ALL_CAPABILITIES);
            getAdminMe(token)
              .then((me) => {
                if (cancelled) return;
                setIsAdmin(me.is_admin);
                setCanViewAdmin(me.can_view ?? me.is_admin);
              })
              .catch(() => {
                if (cancelled) return;
                setIsAdmin(false);
                setCanViewAdmin(false);
              });
            return;
          }
          setCaps(NO_CAPABILITIES);
          setIsAdmin(false);
          setCanViewAdmin(false);
          if (err instanceof ScotriApiError && err.status === 401) return;
          retry = setTimeout(() => load(attempt + 1), Math.min(2000 * 2 ** attempt, 60_000));
        });
    void load(0);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [token, hasToken]);


  // A turn that ends while its conversation isn't in front (another conversation, another page, another
  // tab) leaves an unread marker, and a notification if the person asked for them.
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const viewedIdRef = useRef<string | null>(null);
  // Jobs already seen to end, updated at once: conversationsRef only catches up on the next render, so a
  // snapshot and a result in the same chunk would both look like the end and notify twice.
  const endedJobsRef = useRef(new Set<string>());
  // Same guard for the "started" cue: a snapshot and a status event can both carry queued -> running.
  const startedJobsRef = useRef(new Set<string>());
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const trackedUpdateTurn = useCallback(
    (conversationId: string, jobId: string, patch: Parameters<typeof updateTurn>[2]) => {
      const before = conversationsRef.current.find((c) => c.id === conversationId)?.turns.find((t) => t.jobId === jobId);
      updateTurn(conversationId, jobId, patch);
      if (!before || !patch.status) return;
      if (patch.status === "running" && before.status === "queued" && !startedJobsRef.current.has(jobId)) {
        startedJobsRef.current.add(jobId);
        playCue("runStarted");
      }
      if (!isTerminalStatus(patch.status)) return;
      if (isTerminalStatus(before.status) || endedJobsRef.current.has(jobId)) return;
      endedJobsRef.current.add(jobId);
      // The sound cue, in front or not: a finished answer is worth hearing from another tab.
      const cue = cueForTransition(before.status, patch.status, patch.cancelReason);
      if (cue === "success") {
        // the verdict lookup is a request: skip it when nothing would play
        if (soundMode() !== "off") {
          const hasQuestions = extractQuestions(patch.result).length > 0;
          void successCue(hasQuestions, () => getReviews(tokenRef.current, jobId).then((r) => r.verdict)).then((c) => playCue(c));
        }
      } else if (cue) playCue(cue);
      const inFront = viewedIdRef.current === conversationId && !document.hidden;
      if (inFront) return;
      unread.add(conversationId);
      notifyAnswer(patch.status === "succeeded", () => select(conversationId));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updateTurn, unread.add, select],
  );
  usePendingPolls(token, conversations, trackedUpdateTurn);

  const { engagements: serverHistory, refresh: refreshHistory } = useServerHistory(token);
  const feedbackBadge = useFeedbackBadge(token, caps, me, page);
  const mergedConversations = useMergedConversations(conversations, serverHistory, hidden.ids);

  // A conversation removed here comes back when the server lists a run of it created after the removal.
  const { map: hiddenAt, removeAll: unhide } = hidden;
  useEffect(() => {
    const revived = idsToUnhide(hiddenAt, serverHistory);
    if (revived.length > 0) unhide(revived);
  }, [hiddenAt, serverHistory, unhide]);

  // Names the server knows (the agent's, and a rename made here or on another device) for conversations
  // this browser already holds. A conversation whose rename is in flight is left for its own response to settle.
  useEffect(() => {
    const updates = serverTitlesFor(conversations, serverHistory);
    for (const id of renamingRef.current) if (updates[id]) delete updates[id].customTitle;
    applyServerTitles(updates);
  }, [conversations, serverHistory, applyServerTitles]);

  // A rename shows at once: until the API answers, the new name overrides what is stored.
  const sidebarConversations = useMemo(
    () => mergedConversations.map((c) => (c.id in pendingTitles ? { ...c, customTitle: pendingTitles[c.id] } : c)),
    [mergedConversations, pendingTitles],
  );
  const reviewOutcomes = useMemo(
    () => Object.fromEntries(serverHistory.filter((e) => e.reviewable).map((e) => [e.job_id, e.review_outcome])),
    [serverHistory],
  );

  // Opening a conversation (or coming back to the tab while it is open) reads its unread answer.
  const clearUnread = unread.remove;
  useEffect(() => {
    const id = !page && selectedId ? (findConversation(conversations, selectedId)?.id ?? selectedId) : null;
    viewedIdRef.current = id;
    if (id && !document.hidden) clearUnread(id);
    const onVisible = () => {
      if (!document.hidden && viewedIdRef.current) clearUnread(viewedIdRef.current);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [page, selectedId, conversations, clearUnread]);

  const selectedRaw = selectedId ? (findConversation(conversations, selectedId) ?? null) : null;
  // memoized: effects and memos below depend on it, and a fresh copy every render would re-run them each time
  const selected = useMemo(
    () => (selectedRaw && selectedRaw.id in pendingTitles ? { ...selectedRaw, customTitle: pendingTitles[selectedRaw.id] } : selectedRaw),
    [selectedRaw, pendingTitles],
  );
  // the Details panel (Steps, Files, Context) beside a conversation; another conversation follows its latest turn again
  const details = useDetailsState(page ? null : (selected?.id ?? null));
  const showsDetails = !page && Boolean(selected) && selected!.turns.length > 0;
  const detailsTurns = useMemo(() => (selected ? branchTurns(selected, tips[selected.id]) : []), [selected, tips]);
  const toggleDetailsRef = useRef<() => void>(() => {});
  toggleDetailsRef.current = showsDetails ? details.toggle : () => {};
  const deletingConversation = deletingId
    ? (sidebarConversations.find((c) => c.id === deletingId) ?? (selected?.id === deletingId ? selected : null))
    : null;
  // a bulk delete takes the selected conversations that are yours, recorded on the server and not mid-reply
  const bulkPicked = bulkDeleteIds ? sidebarConversations.filter((c) => bulkDeleteIds.includes(c.id)) : [];
  const bulkNotYours = bulkPicked.filter((c) => !c.serverConversationId || c.notMine);
  const bulkRunning = bulkPicked.filter((c) => !bulkNotYours.includes(c) && c.turns.some((t) => !isTerminalStatus(t.status)));
  const bulkDeletable = bulkPicked.filter((c) => !bulkNotYours.includes(c) && !bulkRunning.includes(c));

  // A link to a conversation this browser has no history for (another browser, cleared storage):
  // if the server still knows the job, show it as a one-turn conversation instead of a dead end.
  useEffect(() => {
    if (!selectedId) return;
    if (selected) {
      if (selected.id !== selectedId) select(selected.id, "replace"); // link used a later turn's job id
      return;
    }
    if (!token || importAttempted.current.has(selectedId)) return;
    importAttempted.current.add(selectedId);

    const importServerConversation = (conversationId: string) =>
      getConversation(token, conversationId).then((conv) => {
        if (conv.turns.length === 0) throw new ScotriApiError(404, "not_found", "empty conversation");
        importConversation({
          id: conv.conversation_id,
          serverConversationId: conv.conversation_id,
          title: conv.auto_title ?? null,
          customTitle: conv.renamed ? (conv.title ?? null) : null,
          // an admin reading someone else's conversation can't rename it
          notMine: Boolean(meRef.current && conv.owner && conv.owner !== meRef.current.subject),
          owner: { name: conv.owner_display_name || conv.owner, sweep: Boolean(conv.sweep) },
          continuedFrom: conv.continued_from ? continuedFromOf(conv.continued_from) : null,
          updatedAt: Date.now(),
          turns: conv.turns.map(serverTurn),
        });
        serverMerged.current.add(conv.conversation_id);
      });

    const importSingleJob = () =>
      getChat(token, selectedId).then((job) => {
        const startedAt = job.progress?.started_at ? toMillis(job.progress.started_at) : Date.now();
        importConversation({
          id: job.job_id,
          title: job.title ?? null,
          updatedAt: startedAt,
          turns: [
            {
              jobId: job.job_id,
              kind: "chat",
              input: job.prompt ?? "(prompt not available)",
              status: job.status,
              result: job.result,
              error: job.error,
              createdAt: startedAt,
            },
          ],
        });
      });

    // A finished run the job store has forgotten, with no server conversation to open it by: its prompt
    // and outcome from the durable history, and a note in place of the answer, rather than a dead end.
    const importExpiredRun = (run: HistoryEngagement) => {
      if (!isTerminalStatus(run.status)) throw new ScotriApiError(404, "not_found", "job expired");
      const createdAt = toMillis(run.created_at);
      importConversation({
        id: run.job_id,
        title: run.title ?? null,
        customTitle: run.conversation_title ?? null,
        updatedAt: createdAt,
        turns: [
          {
            jobId: run.job_id,
            kind: "chat",
            input: run.prompt,
            status: run.status,
            result: run.status === "succeeded" ? expiredResult() : null,
            error: run.status === "succeeded" ? null : expiredDetail(),
            createdAt,
          },
        ],
      });
    };

    // The job store forgets a run after about a day; the durable history still has it, and
    // its conversation id opens the whole thread (the copy this browser holds, when it has one).
    // Not found there either: the "not available" view.
    const importFromHistory = () =>
      getHistory(token, 200)
        .catch(() => ({ engagements: [] }))
        .then(({ engagements }) => {
          const run = engagements.find((e) => e.job_id === selectedId);
          if (!run) throw new ScotriApiError(404, "not_found", "job expired");
          const conversationId = run.conversation_id;
          if (!conversationId || conversationId === selectedId) return importExpiredRun(run);
          const local = findConversation(conversationsRef.current, conversationId);
          if (local) return select(local.id, "replace");
          return importServerConversation(conversationId).catch((err) => {
            if (err instanceof ScotriApiError && err.status === 404) return importExpiredRun(run);
            throw err;
          });
        });

    // the id may be a server conversation_id (a shared thread) or a single job id
    importServerConversation(selectedId)
      .catch((err) => {
        // 401/403 apply to the job too; anything else (404, ...) means it may be a plain job id
        if (err instanceof ScotriApiError && err.status === 401) throw err;
        return importSingleJob();
      })
      .catch((err) => {
        if (err instanceof ScotriApiError && err.status === 404) return importFromHistory();
        throw err;
      })
      .catch((err) => {
        if (err instanceof ScotriApiError && err.status === 401) {
          return;
        }
        // Someone else's job reads exactly like an unknown one (404): say it isn't
        // available, once, rather than raising an error or trying again.
        if (err instanceof ScotriApiError && (err.status === 404 || err.status === 403)) {
          setUnavailableIds((prev) => new Set(prev).add(selectedId));
          return;
        }
        setSubmitError(`Could not open ${selectedId}: ${err instanceof Error ? err.message : "unknown error"}`);
        select(null, "replace");
      });
  }, [selectedId, selected, token, select, importConversation]);

  // Follow the conversation on screen: a new one starts from the user's last pick, a reopened one from
  // its latest turn (null: it ran at the server's default). A pick made while one is open stays until
  // the turn is sent or another conversation is shown.
  const shownTip = selected ? tips[selected.id] : undefined;
  const latestShown = selected ? branchTurns(selected, shownTip).at(-1) : undefined;
  const latestShownJobId = latestShown?.jobId;
  const latestShownEffort = latestShown?.effort;
  useEffect(() => {
    setEffortChoice(latestShownJobId ? effortForTurn(latestShownEffort) : newConversationEffort());
    // follows which turn is latest, not changes to its fields after it was sent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, latestShownJobId]);

  // The standing permission is for one message in the conversation it was given in.
  useEffect(() => setJiraStanding(false), [selected?.id]);

  const chooseEffort = (level: Effort) => {
    setEffortChoice({ level, chosen: true });
    saveEffort(level);
  };

  // An open conversation learns its tree (and turns sent from another device) from the server once
  // per page load: conversations saved before the tree existed hold no parents for their turns.
  const selectedServerId = selected?.serverConversationId;
  const selectedLocalId = selected?.id;
  useEffect(() => {
    if (!token || !selectedServerId || !selectedLocalId || serverMerged.current.has(selectedLocalId)) return;
    serverMerged.current.add(selectedLocalId);
    getConversation(token, selectedServerId)
      .then((conv) => {
        mergeServer(selectedLocalId, conv.turns.map(serverTurn));
        if (conv.continued_from) setContinuedFrom(selectedLocalId, continuedFromOf(conv.continued_from));
      })
      .catch(() => {
        // the local copy still shows; it is only missing what another device added
      });
  }, [token, selectedServerId, selectedLocalId, mergeServer, setContinuedFrom]);

  /**
   * A follow-up to a ticket sweep run: a new conversation of this person's own, whose first
   * turn the server seeds with the sweep's answer. Resolves true once it is accepted and shown.
   */
  const continueSweep = async (run: SweepRun, input: string): Promise<boolean> => {
    setSubmitError(null);
    const effort = effortToSend(newConversationEffort());
    try {
      const res = await startChat(token, input, { continueSweepJobId: run.job_id, effort });
      const conversationId = newConversationId();
      addTurn(conversationId, {
        jobId: res.job_id,
        kind: "chat",
        input,
        status: "queued",
        result: null,
        error: null,
        parentJobId: null,
        editOfJobId: null,
        createdAt: Date.now(),
        effort: effort ?? null,
        queue: res.queued && res.queue_position
          ? { position: res.queue_position, waiting: res.queue_position, running: 0, max_running: 0 }
          : null,
      });
      if (res.queued) playCue("queued");
      if (res.conversation_id) setServerConversationId(conversationId, res.conversation_id);
      setContinuedFrom(conversationId, { jobId: run.job_id, ticketKey: run.ticket_key, conversationId: run.conversation_id });
      setTitles(conversationId, { title: run.ticket_key ? `${run.ticket_key} follow-up` : null });
      select(conversationId);
      return true;
    } catch (err) {
      if (err instanceof ScotriApiError && err.status === 401) return false;
      setToast(err instanceof ScotriApiError ? `${err.category}: ${err.message}` : err instanceof Error ? err.message : "Couldn't continue the investigation");
      return false;
    }
  };

  /** Resolves true once the job is accepted and recorded as a turn; false leaves nothing behind, so the caller keeps the draft. */
  const send = async (
    kind: EngagementKind,
    input: string,
    attachments: Attachment[] = [],
    isRetry = false,
    /** The turn this message replaces (an edit, or a retry): it continues from before that turn, as a new version of it. */
    replacing?: Turn,
    /** The user's Jira approval: passed only from a click (Approve, the composer toggle, a retry of an approved turn). */
    jiraApproval?: JiraApproval,
    /** Start fresh / Test run, from the new-conversation composer's own controls. */
    fresh?: FreshOptions,
  ): Promise<boolean> => {
    setSubmitError(null);
    setSubmitNotice(null);
    setNoticeSuggestions([]);
    if (!hasToken) {
      setSettingsOpen(true);
      return false;
    }

    // The branch being shown: a follow-up goes after its last turn, not after the conversation's newest.
    const tip = selected ? tips[selected.id] : undefined;
    const shown = selected ? branchTurns(selected, tip) : [];
    const previous = shown[shown.length - 1];

    // Typing "retry" after a failed turn means "send that message again" — the literal word would
    // start a fresh session with no idea what to retry, so resend the failed turn's own input.
    if (!isRetry && previous && RETRY_WORDS.test(input.trim()) && attachments.length === 0) {
      if (previous.status !== "succeeded" && previous.status !== "queued" && previous.status !== "running") {
        // typed, not clicked: it carries only what this send was given (the composer toggle), never the
        // approval the failed message was sent with
        return submit(previous.kind, previous.input, previous.attachments ?? [], true, previous, jiraApproval);
      }
    }

    const serverConversationId = kind === "chat" ? selected?.serverConversationId : undefined;
    const plan = planTurn(selected, kind, tip, replacing);
    let contextNotice: string | undefined;
    // a retry resends the failed message itself, so nothing is lost by resuming from before it
    if (kind === "chat" && !isRetry && !replacing && previous && previous.status !== "succeeded") {
      contextNotice = plan.resumesSession
        ? `The previous message didn't complete, so ${PRODUCT} doesn't have it in context. Continuing from the last completed reply.`
        : `The previous message didn't complete, so ${PRODUCT} is starting a fresh session without earlier context.`;
    }

    const effort = effortToSend(effortChoice);
    // A test run stays one for the whole conversation: a follow-up's learning would otherwise join recall.
    const evaluation = Boolean(fresh?.evaluation || replacing?.evaluation || shown.some((t) => t.evaluation)) || undefined;
    // Start fresh only means something on a first turn (a follow-up is seeded with the earlier turns):
    // a new message with no parent, or a retry or an edit of a first turn, which keeps what it was sent with.
    const firstTurn = !plan.parentJobId && !plan.resumesSession;
    const recallExclude = kind === "chat" && firstTurn ? (fresh?.recallExclude ?? replacing?.recallExclude) : undefined;
    try {
      const res =
        kind === "chat"
          ? await startChat(token, input, {
              effort,
              conversationId: serverConversationId,
              resumeJobId: plan.resumeJobId,
              editJobId: plan.editJobId,
              attachmentIds: attachments.map((a) => a.uploadId),
              jiraApproval,
              evaluation,
              recallExclude,
            })
          : await startEngagement(token, input, attachments.map((a) => a.uploadId), { effort });
      const { parentJobId, editOfJobId } = plan;
      if (plan.resumesSession && res.resumed === false) {
        // the server had no session for that turn (expired, or its record is gone) — it started fresh
        contextNotice =
          `${PRODUCT} couldn't restore the earlier session (it may have expired), so this reply starts without earlier context.`;
      }
      const turn: Turn = {
        jobId: res.job_id,
        kind,
        input,
        status: "queued",
        result: null,
        error: null,
        collisionNotice: res.collision_notice,
        contextNotice,
        attachments: attachments.length ? attachments : undefined,
        parentJobId,
        editOfJobId,
        createdAt: Date.now(),
        effort: effort ?? null,
        jiraApproval: kind === "chat" ? jiraApproval : undefined,
        evaluation: kind === "chat" ? evaluation : undefined,
        recallExclude: recallExclude?.length ? recallExclude : undefined,
        // Scotri was busy: the job waits in line for a free slot and starts on its own
        queue: res.queued && res.queue_position
          ? { position: res.queue_position, waiting: res.queue_position, running: 0, max_running: 0 }
          : null,
      };
      const conversationId = selected?.id ?? newConversationId();
      addTurn(conversationId, turn);
      if (res.queued) playCue("queued");
      showBranch(conversationId, turn.jobId);
      if (res.conversation_id) setServerConversationId(conversationId, res.conversation_id);
      select(conversationId);
      return true;
    } catch (err) {
      if (err instanceof ScotriApiError && isGateRefusal(err.status, Boolean(err.busy))) playCue("gate");
      if (err instanceof ScotriApiError && err.busy) {
        // Refused because Scotri was busy: nothing ran. Keep the message in the thread as a
        // cancelled turn with the reason, so it can be sent again with one click.
        const conversationId = selected?.id ?? newConversationId();
        addTurn(conversationId, {
          jobId: err.busy.job_id,
          kind,
          input,
          status: "cancelled",
          result: null,
          error: err.message,
          cancelReason: "busy",
          effort: effort ?? null,
          jiraApproval: kind === "chat" ? jiraApproval : undefined,
          evaluation: kind === "chat" ? evaluation : undefined,
          recallExclude: recallExclude?.length ? recallExclude : undefined,
          contextNotice,
          attachments: attachments.length ? attachments : undefined,
          parentJobId: plan.parentJobId,
          editOfJobId: plan.editOfJobId,
          createdAt: Date.now(),
        });
        showBranch(conversationId, err.busy.job_id);
        select(conversationId);
        return true;
      }
      const approvalText =
        jiraApproval && err instanceof ScotriApiError ? approvalErrorText(err.status, jiraApproval, err.message) : null;
      const refusal = businessRefusal(err, kind, caps);
      if (err instanceof ScotriApiError && err.status === 401) {
        // a lost session was the sign-in overlay's (api/scotriClient.ts); there is nothing more to say here
      } else if (refusal) {
        setSubmitNotice(refusal);
        setNoticeSuggestions(refusalSuggestions(err, kind, caps));
      } else if (approvalText) {
        setSubmitError(approvalText);
      } else if (err instanceof ScotriApiError && err.status === 422 && recallExclude?.length) {
        // a malformed Start fresh key: the server's own message says what a key looks like
        setSubmitError(`Start fresh: ${err.message}`);
      } else if (err instanceof ScotriApiError) {
        setSubmitError(`${err.category}: ${err.message}`);
      } else {
        setSubmitError(err instanceof Error ? err.message : "Failed to submit");
      }
      return false;
    }
  };

  const submit = async (...args: Parameters<typeof send>): Promise<boolean> => {
    const replacing = args[4];
    if (!replacing) return send(...args);
    if (replacingInFlight.current.has(replacing.jobId)) return false;
    replacingInFlight.current.add(replacing.jobId);
    try {
      return await send(...args);
    } finally {
      replacingInFlight.current.delete(replacing.jobId);
    }
  };

  const handleStop = async (turn: Turn) => {
    if (!selected) return;
    try {
      const job = await cancelJob(token, turn.kind, turn.jobId);
      // the response is the job's real state — normally "cancelled", but "succeeded" if it finished first
      updateTurn(selected.id, turn.jobId, {
        status: job.status,
        result: job.result,
        error: job.error,
        cancelReason: job.cancel_reason ?? null,
        queue: null,
      });
    } catch (err) {
      if (err instanceof ScotriApiError && err.status === 401) return;
      setSubmitError(err instanceof Error ? `Could not stop: ${err.message}` : "Could not stop the job");
    }
  };

  /** A backup, a delete or an import that failed, in plain words. */
  const serverActionText = (err: unknown, action: "backup" | "delete" | "import"): string => {
    if (err instanceof ScotriApiError) {
      if (err.status === 503) return `Backups aren't set up on this ${PRODUCT} server yet. Ask an admin.`;
      if (err.status === 413) return action === "import" ? "That file is too large to import." : "This conversation is too large to back up.";
      if (err.status === 403) return "Only the person who started this conversation can do that.";
      if (err.status === 404) return action === "delete" ? `${PRODUCT} has no record of this conversation; it may already be deleted.` : `${PRODUCT} hasn't recorded this conversation yet. Try again once its first reply has finished.`;
      if (err.status === 409) return "A reply is still being written. Stop it or wait for it to finish, then delete.";
      if (err.status === 422) return `That file can't be imported: ${err.message}`;
      if (err.status === 0 || err.status >= 500) return `Couldn't reach ${PRODUCT}. Nothing was changed; try again.`;
      return err.message;
    }
    return err instanceof Error ? err.message : String(err);
  };

  /** Throws a plain message (the delete dialog shows it); 401 asks for a new sign-in. */
  const downloadBackupOf = useStableCallback(async (serverConversationId: string) => {
    try {
      const { downloadBackup } = await import("./exporter");
      await downloadBackup(token, serverConversationId);
    } catch (err) {
      throw new Error(serverActionText(err, "backup"));
    }
  });

  /** Forgets a conversation in this browser: off the list, unpinned, out of its group, closed if open. */
  const forgetLocally = (id: string) => {
    const c = sidebarConversations.find((x) => x.id === id);
    if (c) hidden.addAll(hiddenIdsFor(c));
    pinned.remove(id);
    unread.remove(id);
    archived.remove(id);
    groups.forget([id]);
    removeConversation(id);
    if (selected?.id === id) select(null);
  };

  /** Deletes several conversations one after another; the ones that fail are named, the rest still go. */
  const deleteManyForGood = async (list: Conversation[], keepLearnings: boolean) => {
    let done = 0;
    let kept = false;
    let partial = false;
    const failed: string[] = [];
    for (const c of list) {
      if (!c.serverConversationId) continue;
      try {
        const res = await deleteConversationOnServer(token, c.serverConversationId, { keepLearnings });
        kept ||= res.learnings_kept === true;
        partial ||= res.problems.length > 0;
      } catch (err) {
        if (err instanceof ScotriApiError && err.status === 401) {
          throw new Error(serverActionText(err, "delete"));
        }
        // already gone on the server: just take it off the list here
        if (!(err instanceof ScotriApiError && err.status === 404)) {
          failed.push(`“${conversationTitle(c)}”: ${serverActionText(err, "delete")}`);
          continue;
        }
      }
      done++;
      forgetLocally(c.id);
    }
    if (done === 0 && failed.length > 0) throw new Error(failed.join(" "));
    setBulkDeleteIds(null);
    refreshHistory();
    if (failed.length > 0) setToast(`${done} deleted; ${failed.length} couldn't be. ${failed.join(" ")}`);
    else
      setNotice(
        [
          `${done} conversation${done === 1 ? "" : "s"} deleted${kept ? `; what ${PRODUCT} learned from them was kept` : ""}.`,
          partial ? "Some parts couldn't be removed; delete those again to retry them." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
  };

  const deleteForGood = async (conversation: Conversation, keepLearnings: boolean) => {
    if (!conversation.serverConversationId) return;
    let res;
    try {
      res = await deleteConversationOnServer(token, conversation.serverConversationId, { keepLearnings });
    } catch (err) {
      throw new Error(serverActionText(err, "delete"));
    }
    setDeletingId(null);
    forgetLocally(conversation.id);
    refreshHistory();
    const notes = [
      res.problems.length > 0 ? "Some parts couldn't be removed; delete it again to retry them." : "",
      res.kept_ticket_folders.length > 0 ? "Folders shared by its ticket were kept for the others working on it." : "",
    ].filter(Boolean);
    setNotice([res.learnings_kept ? `Conversation deleted; what ${PRODUCT} learned from it was kept.` : "Conversation deleted.", ...notes].join(" "));
  };

  const importBackupFile = async (file: File) => {
    setNotice("Importing the conversation…");
    try {
      const res = await importBackup(token, file);
      refreshHistory();
      select(res.conversation_id);
      setNotice(
        res.learnings_held > 0
          ? `Conversation imported. Its ${res.learnings_held === 1 ? "learning stays" : "learnings stay"} private to you until an admin releases ${res.learnings_held === 1 ? "it" : "them"}.`
          : "Conversation imported.",
      );
    } catch (err) {
      setNotice(null);
      if (err instanceof ScotriApiError && err.status === 401) return;
      setToast(serverActionText(err, "import"));
    }
  };

  /** What went wrong with a rename, in plain words. */
  const downloadConversationBundle = async (serverConversationId: string) => {
    try {
      const { downloadBundle } = await import("./exporter");
      await downloadBundle(token, serverConversationId);
    } catch (err) {
      if (err instanceof ScotriApiError && err.status === 401) return;
      setToast(
        err instanceof ScotriApiError && err.status === 404
          ? `${PRODUCT} hasn't recorded this conversation yet. Try again once its first reply has finished.`
          : `Couldn't download the conversation: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const renameErrorText = (err: unknown): string => {
    if (err instanceof ScotriApiError) {
      if (err.status === 403) return "Only the person who started this conversation can rename it.";
      if (err.status === 404) return `${PRODUCT} doesn't have this conversation saved yet, so it can't be renamed. Try again once its first answer is in.`;
      if (err.status === 422) return `That name can't be used: ${err.message}`;
      if (err.status === 0 || err.status >= 500) return `Couldn't reach ${PRODUCT}, so the name wasn't changed. The old name is back.`;
      return `Couldn't rename it: ${err.message}`;
    }
    return "Couldn't rename it. The old name is back.";
  };

  /** Renames a conversation: the new name shows at once, then the API is called; on an error the old name returns. */
  const renameTo = async (conversation: Conversation, raw: string) => {
    if (conversation.notMine) return;
    const name = raw.trim();
    const next = name === "" ? null : name;
    if (next === (conversation.customTitle ?? null)) return;
    renamingRef.current.add(conversation.id);
    setPendingTitles((p) => ({ ...p, [conversation.id]: next }));
    try {
      // The server records a conversation once its first turn ends, so until then renaming it by its
      // conversation id is a 404: rename it by that turn's job instead.
      const byJob = () => renameByJob(token, conversation.turns[0].jobId, name);
      const res = conversation.serverConversationId
        ? await renameConversation(token, conversation.serverConversationId, name).catch((err) => {
            if (err instanceof ScotriApiError && err.status === 404 && conversation.turns.length > 0) return byJob();
            throw err;
          })
        : await byJob();
      setTitles(conversation.id, { customTitle: res.renamed ? res.title : null, ...(res.auto_title ? { title: res.auto_title } : {}) });
    } catch (err) {
      setToast(renameErrorText(err));
    } finally {
      renamingRef.current.delete(conversation.id);
      setPendingTitles((p) => {
        const { [conversation.id]: _gone, ...rest } = p;
        return rest;
      });
      refreshHistory(); // stubs and other devices pick the new name up from the server
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);

  const closeDrawer = () => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      { id: "new", label: "New conversation", group: "Actions", icon: "plus", run: () => select(null) },
      { id: "theme", label: "Toggle light / dark theme", group: "Actions", icon: "sun", run: toggleTheme },
      { id: "shortcuts", label: "Keyboard shortcuts", group: "Actions", icon: "command", hint: "?", run: () => setShortcutsOpen(true) },
      { id: "sidebar", label: "Toggle sidebar", group: "Actions", icon: "sidebar", hint: "Ctrl B", run: () => setSidebarOpen((v) => !v) },
    ];
    // the backdrop only shows on a new conversation; from the keyboard its wave starts at the middle
    if (!page && !selectedId) {
      list.push({
        id: "bg-palette",
        label: "Change background colours",
        group: "Actions",
        icon: "spark",
        run: () => {
          const box = document.getElementById("main")?.getBoundingClientRect();
          shiftBackground(box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: 0, y: 0 });
        },
      });
    }
    list.push({
      id: "bg-motion",
      label: backgroundMotion ? "Turn off background animation" : "Turn on background animation",
      group: "Actions",
      icon: "eye",
      run: () => setBackgroundMotion(!backgroundMotion),
    });
    if (!page && selected && !selected.notMine) list.push({ id: "rename", label: "Rename this conversation", group: "Actions", icon: "edit", run: () => setRenameRequest((n) => n + 1) });
    if (!page && selected?.serverConversationId && !selected.notMine) {
      const serverId = selected.serverConversationId;
      list.push({ id: "backup", label: "Download a backup of this conversation", group: "Actions", icon: "download", run: () => void downloadBackupOf(serverId).catch((err: Error) => setToast(err.message)) });
      list.push({ id: "delete", label: "Delete this conversation…", group: "Actions", icon: "trash", run: () => setDeletingId(selected.id) });
    }
    if (hasToken) list.push({ id: "import", label: "Import conversation from a backup", group: "Actions", icon: "paperclip", run: () => importInput.current?.click() });
    if (hasToken && caps.learnings) list.push({ id: "p-learnings", label: "Learnings", group: "Pages", icon: "book", run: () => openPage("learnings") });
    if (hasToken && caps.assigned_reviews) list.push({ id: "p-assigned", label: "Assigned to me", group: "Pages", icon: "inbox", run: () => openPage("assigned") });
    if (hasToken && caps.sweeps) list.push({ id: "p-sweeps", label: "Jira sweeps", group: "Pages", icon: "ticket", run: () => openPage("sweeps") });
    if (hasToken && caps.usage) list.push({ id: "p-usage", label: "My usage", group: "Pages", icon: "chart", run: () => openPage("usage") });
    if (hasToken && caps.feedback) {
      list.push({ id: "p-feedback", label: "Feedback", group: "Pages", icon: "feedback", run: () => openPage("feedback") });
      list.push({ id: "send-feedback", label: "Send feedback", group: "Actions", icon: "feedback", run: () => setFeedbackTarget({ category: "other" }) });
    }
    list.push({ id: "templates", label: "Manage templates", group: "Actions", icon: "star", run: () => setTemplatesOpen(true) });
    for (const t of templateStore.templates) {
      list.push({ id: `t-${t.id}`, label: t.name, group: "Templates", icon: "star", content: () => t.text, run: () => insertTemplate(t.text) });
    }
    for (const c of sidebarConversations) {
      const local = conversations.find((x) => x.id === c.id);
      list.push({
        id: `c-${c.id}`,
        label: conversationTitle(c),
        group: "Conversations",
        icon: "spark",
        content: local ? () => local.turns.map((t) => `${t.input}\n${t.result ?? ""}`).join("\n") : undefined,
        run: () => select(c.id),
      });
    }
    return list;
  }, [sidebarConversations, conversations, caps, hasToken, page, selected, selectedId, select, openPage, toggleTheme, shiftBackground, backgroundMotion, templateStore.templates, insertTemplate, downloadBackupOf]);

  const PAGE_TITLES: Record<Page, string> = { learnings: "Learnings", assigned: "Assigned to me", sweeps: "Jira sweeps", usage: "My usage", feedback: "Feedback" };

  // An id with no conversation yet that isn't known to be unavailable is still being fetched from the server.
  const loadingSelected = !selected && !!selectedId && !unavailableIds.has(selectedId);
  const topTitle = page ? PAGE_TITLES[page] : selected ? conversationTitle(selected) : loadingSelected ? "Loading conversation…" : "New conversation";

  return (
    <CapabilitiesContext.Provider value={caps}>
    <TemplatesContext.Provider value={templatesContext}>
    <DetailsContext.Provider value={showsDetails ? details : null}>
    <div className="flex h-dvh overflow-hidden bg-canvas font-sans text-fg">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          // the message box when there is one, otherwise the page itself
          const target = document.querySelector<HTMLElement>("main textarea") ?? document.getElementById("main");
          target?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-fg focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-canvas"
      >
        Skip to message box
      </a>
      {sidebarOpen && (
        <div
          className="animate-backdrop-in fixed inset-0 z-30 bg-ink/40 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div
        className={`fixed inset-y-0 left-0 z-40 shrink-0 overflow-hidden transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,0.7,0.3,1)] md:static ${
          sidebarOpen ? "w-72 translate-x-0 shadow-pop md:shadow-none" : "w-72 -translate-x-full md:w-16 md:translate-x-0"
        }`}
      >
        <ErrorBoundary label="the sidebar">
        <Sidebar
          conversations={sidebarConversations}
          reviewOutcomes={reviewOutcomes}
          selectedId={page ? null : (selected?.id ?? null)}
          page={page}
          isAdmin={isAdmin}
          canViewAdmin={canViewAdmin}
          hasToken={hasToken}
          collapsed={!sidebarOpen}
          onExpand={() => setSidebarOpen(true)}
          onSelect={(id) => {
            select(id);
            closeDrawer();
          }}
          onNew={() => {
            select(null);
            closeDrawer();
          }}
          onOpenPage={(p) => {
            openPage(p);
            closeDrawer();
          }}
          onOpenPalette={() => setPaletteOpen(true)}
          feedbackBadge={feedbackBadge}
          pinnedIds={pinned.ids}
          unreadIds={unread.ids}
          onTogglePin={pinned.toggle}
          groups={groups}
          onRename={(id, title) => {
            const c = sidebarConversations.find((x) => x.id === id);
            if (c) void renameTo(c, title);
          }}
          onRemove={forgetLocally}
          onBackup={(id) => {
            const c = sidebarConversations.find((x) => x.id === id);
            if (c?.serverConversationId) void downloadBackupOf(c.serverConversationId).catch((err: Error) => setToast(err.message));
          }}
          onDelete={setDeletingId}
          archivedIds={archived.ids}
          onArchive={archived.addAll}
          onUnarchive={(ids) => ids.forEach(archived.remove)}
          onDeleteMany={(ids) => {
            const any = sidebarConversations.some(
              (c) => ids.includes(c.id) && c.serverConversationId && !c.notMine && c.turns.every((t) => isTerminalStatus(t.status)),
            );
            if (any) setBulkDeleteIds(ids);
            else setToast("None of those can be deleted right now: a reply is still being written, or they aren't yours.");
          }}
          onImport={hasToken ? () => importInput.current?.click() : undefined}
          onClearAll={() => {
            hidden.addAll(sidebarConversations.flatMap(hiddenIdsFor));
            for (const c of sidebarConversations) {
              pinned.remove(c.id);
              unread.remove(c.id);
            }
            groups.forget(sidebarConversations.map((c) => c.id));
            clearAll();
            select(null);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          healthy={healthy}
        />
        </ErrorBoundary>
      </div>
      <main id="main" tabIndex={-1} className="relative isolate flex min-w-0 flex-1 flex-col outline-none">
        {/* behind the whole chat column, so the composer sits on it too; it fades to the plain canvas on the first send */}
        <AmbientBackground
          active={!page && !selectedId}
          palette={background.palette}
          click={background.click}
          motion={backgroundMotion}
          healthy={healthy}
        />
        <TopBar
          healthy={healthy}
          title={topTitle}
          onExport={!page && selected && selected.turns.some((t) => t.status === "succeeded") ? (kind) => void import("./exporter").then((m) => m.exportConversation(kind, { ...selected, turns: branchTurns(selected, tips[selected.id]) }, topTitle, document.querySelector("main") ?? document)) : undefined}
          onBundle={
            !page && selected?.serverConversationId && selected.turns.some((t) => t.status === "succeeded")
              ? () => void downloadConversationBundle(selected.serverConversationId!)
              : undefined
          }
          onBackup={
            !page && selected?.serverConversationId && !selected.notMine
              ? () => void downloadBackupOf(selected.serverConversationId!).catch((err: Error) => setToast(err.message))
              : undefined
          }
          onDelete={!page && selected?.serverConversationId && !selected.notMine ? () => setDeletingId(selected.id) : undefined}
          renameRequest={renameRequest}
          rename={
            !page && selected && !selected.notMine
              ? { hasCustom: Boolean(selected.customTitle), onRename: (t) => void renameTo(selected, t) }
              : undefined
          }
          section={page ? PRODUCT : "Conversation"}
          shareLink={!page && selected ? window.location.href : undefined}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          details={showsDetails ? { open: details.open, onToggle: details.toggle } : undefined}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        {(!online || healthy === false) && (
          <div role="status" className="flex items-center justify-center gap-2 border-b border-warn/25 bg-warn/10 px-4 py-1.5 text-xs text-warn">
            <span className="h-1.5 w-1.5 animate-click rounded-full bg-warn" aria-hidden />
            {online ? `Can't reach ${PRODUCT} right now. Reconnecting…` : `You're offline. ${PRODUCT} will reconnect on its own.`}
          </div>
        )}
        <ErrorBoundary key={page ?? selectedId ?? "new"}>
        <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        {page === "learnings" ? (
          <LearningsView token={token} onOpenJob={(jobId) => select(jobId)} />
        ) : page === "assigned" ? (
          <AssignedView token={token} />
        ) : page === "sweeps" ? (
          <SweepsView
            token={token}
            focusJobId={sweepFocus}
            // by job id when this browser holds the conversation; otherwise by the server conversation
            onOpenConversation={(jobId, conversationId) => select(findConversation(conversations, jobId) ? jobId : conversationId)}
            onContinue={continueSweep}
          />
        ) : page === "usage" ? (
          <UsageView
            token={token}
            // by job id when this browser holds the job; otherwise by its conversation, which the server
            // can still open from durable history once the job store has forgotten the job
            onOpenJob={(jobId, conversationId) => select(!findConversation(conversations, jobId) && conversationId ? conversationId : jobId)}
          />
        ) : page === "feedback" ? (
          <FeedbackView
            token={token}
            me={me}
            onSend={() => setFeedbackTarget({ category: "other" })}
            onOpenConversation={(id) => select(id)}
            reloadKey={feedbackSent}
          />
        ) : (
        <>
        {!selected && selectedId && unavailableIds.has(selectedId) ? (
          <NotAvailable onNew={() => select(null)} />
        ) : loadingSelected ? (
          // not the new-conversation screen, which would read as the wrong conversation
          <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-8" aria-busy="true">
            <SkeletonRows rows={4} className="h-[72px]" />
          </div>
        ) : (
        <>
        <ConversationView
          conversation={selected}
          // the sweep run this conversation continues: its own turn, read-only, above the person's
          lead={
            selected?.continuedFrom ? (
              <SweepOrigin
                key={selected.continuedFrom.jobId}
                token={token}
                jobId={selected.continuedFrom.jobId}
                conversationId={selected.continuedFrom.conversationId ?? null}
                ticketKey={selected.continuedFrom.ticketKey}
                onOpenSweeps={() => {
                  setSweepFocus(selected.continuedFrom!.jobId);
                  openPage("sweeps");
                }}
              />
            ) : undefined
          }
          token={token}
          engagements={serverHistory}
          onReviewed={refreshHistory}
          onStop={handleStop}
          tipJobId={selected ? tips[selected.id] : undefined}
          onShowBranch={(tipJobId) => selected && showBranch(selected.id, tipJobId)}
          // a retry is a click on the same message, so it carries the approval that message was sent with
          onRetry={(turn) => submit(turn.kind, turn.input, turn.attachments ?? [], true, turn, approvalFor({ via: "retry", turn }))}
          // the same message sent again as an edit of itself: the new answer is the next version. It never
          // carries a Jira approval over, so a regenerated answer can't post a second time.
          onRegenerate={(turn) => submit(turn.kind, turn.input, turn.attachments ?? [], true, turn, approvalFor({ via: "edit", turn, keep: false }))}
          onEdit={(kind, input, attachments, replacing, keep = true) =>
            submit(kind, input, attachments ?? [], true, replacing, approvalFor({ via: "edit", turn: replacing, keep }))
          }
          // answers to Scotri's questions are never an approval
          onAnswer={(message) => submit("chat", message, [], false, undefined, approvalFor({ via: "automatic" }))}
          onApprove={() => submit("chat", APPROVE_PROMPT, [], false, undefined, approvalFor({ via: "approve" }))}
          onAllowStanding={() => setStandingRequest((n) => n + 1)}
          onPickStarter={(text, kind) => setPrefill({ text, kind, nonce: Date.now() })}
          onBackgroundClick={background.shift}
          backgroundHint={!background.discovered}
          onFeedback={(turn) =>
            setFeedbackTarget({ category: "answer", jobId: turn.jobId, conversationId: selected?.serverConversationId })
          }
          healthy={healthy}
        />
        </>
        )}
        {submitError && (
          <div className="mx-auto mb-2 w-full max-w-3xl animate-fade-in px-4">
            <ErrorBanner>{submitError}</ErrorBanner>
          </div>
        )}
        {authFailure && (
          <div className="mx-auto mb-2 w-full max-w-3xl animate-fade-in px-4">
            <AuthDiagnostics api={authFailure} />
          </div>
        )}
        {submitNotice && !submitError && (
          <div className="mx-auto mb-2 w-full max-w-3xl animate-fade-in px-4">
            <NoticeBanner>
              {submitNotice}
              {noticeSuggestions.length > 0 && (
                <span className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted">You could ask:</span>
                  {noticeSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      title="Put this question in the message box, to edit or send"
                      onClick={() => {
                        setPrefill({ text: suggestion, kind: "chat", nonce: Date.now() });
                        setSubmitNotice(null);
                        setNoticeSuggestions([]);
                      }}
                    >
                      {suggestion}
                    </button>
                  ))}
                </span>
              )}
            </NoticeBanner>
          </div>
        )}
        </>
        )}
        </Suspense>
        </ErrorBoundary>
        {/* outside the keyed boundary: an upload in flight survives switching conversations, and each
            conversation keeps its own draft (draftKey) instead of the box carrying one draft into the next */}
        {!page && selected?.notMine && (
          <ReadOnlyBar
            owner={selected.owner ?? null}
            onOpenSweeps={caps.sweeps ? () => openPage("sweeps") : undefined}
          />
        )}
        {!page && !selected?.notMine && (
          <Composer
            onSubmit={async (kind, input, attachments, fresh) => {
              const sent = await submit(kind, input, attachments, false, undefined, approvalFor({ via: "composer", standing: jiraStanding }), fresh);
              if (sent) setJiraStanding(false);
              return sent;
            }}
            jiraStanding={jiraStanding}
            // a business run never writes to Jira, so there is nothing to allow
            onJiraStandingChange={caps.business_profile ? undefined : setJiraStanding}
            standingRequest={standingRequest}
            disabled={!hasToken}
            effort={effortChoice.level}
            onEffortChange={chooseEffort}
            token={token}
            prefill={prefill}
            onPrefillApplied={clearPrefill}
            draftKey={selected?.id ?? selectedId ?? "new"}
            // Start fresh and Test run apply to a new conversation's first message; a business run records no learning
            freshControls={!selected && !caps.business_profile}
            testRunConversation={Boolean(selected?.turns.some((t) => t.evaluation))}
          />
        )}
      </main>
      {showsDetails && (
        <ErrorBoundary label="the details panel">
          <Suspense fallback={null}>
            <DetailsPanel
              token={token}
              turns={detailsTurns}
              conversationLabel={(selected!.serverConversationId ?? selected!.id).slice(0, 8)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {notice && !toast && (
        <div role="status" className="animate-pop-in fixed bottom-4 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg shadow-pop">
          <span className="min-w-0 flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} className="icon-btn -my-1 -me-2 h-7 w-7" aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
      {toast && (
        <div role="alert" className="animate-pop-in fixed bottom-4 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-bad/30 bg-surface px-4 py-3 text-sm text-bad shadow-pop">
          <span className="min-w-0 flex-1">{toast}</span>
          <button onClick={() => setToast(null)} className="icon-btn -my-1 -me-2 h-7 w-7" aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
      <Suspense fallback={null}>
      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
      {deletingConversation?.serverConversationId && (
        <DeleteConversationDialog
          title={conversationTitle(deletingConversation)}
          running={deletingConversation.turns.some((t) => !isTerminalStatus(t.status))}
          onBackup={() => downloadBackupOf(deletingConversation.serverConversationId!)}
          canKeepLearnings={caps.delete_keep_learnings === true}
          onDelete={(keep) => deleteForGood(deletingConversation, keep)}
          onClose={() => setDeletingId(null)}
        />
      )}
      {bulkDeleteIds && bulkDeletable.length > 0 && (
        <DeleteConversationDialog
          title={
            bulkDeletable
              .slice(0, 3)
              .map((c) => `“${conversationTitle(c)}”`)
              .join(", ") + (bulkDeletable.length > 3 ? ` and ${bulkDeletable.length - 3} more` : "")
          }
          count={bulkDeletable.length}
          running={false}
          note={
            [
              bulkNotYours.length > 0
                ? `${bulkNotYours.length} selected ${bulkNotYours.length === 1 ? "conversation isn't" : "conversations aren't"} yours or not recorded by ${PRODUCT} yet, so ${bulkNotYours.length === 1 ? "it stays" : "they stay"}.`
                : "",
              bulkRunning.length > 0
                ? `${bulkRunning.length} still ${bulkRunning.length === 1 ? "has a reply" : "have replies"} being written and ${bulkRunning.length === 1 ? "is" : "are"} skipped.`
                : "",
            ]
              .filter(Boolean)
              .join(" ") || undefined
          }
          canKeepLearnings={caps.delete_keep_learnings === true}
          onDelete={(keep) => deleteManyForGood(bulkDeletable, keep)}
          onClose={() => setBulkDeleteIds(null)}
        />
      )}
      <input
        ref={importInput}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same file can be picked again
          if (file) void importBackupFile(file);
        }}
      />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {feedbackTarget && (
        <FeedbackDialog
          token={token}
          target={feedbackTarget}
          onClose={() => setFeedbackTarget(null)}
          onOpenFeedback={() => openPage("feedback")}
          onSent={() => setFeedbackSent((n) => n + 1)}
        />
      )}
      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      {savingTemplate !== null && <SaveTemplateDialog text={savingTemplate} onClose={() => setSavingTemplate(null)} />}
      {templatesOpen && <TemplatesDialog onClose={() => setTemplatesOpen(false)} onUse={insertTemplate} />}
      </Suspense>
    </div>
    </DetailsContext.Provider>
    </TemplatesContext.Provider>
    </CapabilitiesContext.Provider>
  );
}

/** A link to a conversation or job the server won't show this caller: someone else's, or one it no longer has. */
function NotAvailable({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-8">
      <div className="flex w-full max-w-md flex-col items-center gap-4">
        <EmptyState icon="shield" title="This conversation isn't available">
          It belongs to someone else, or it has expired and {PRODUCT} no longer has it. Only the person who started a conversation can open it.
        </EmptyState>
        <button type="button" onClick={onNew} className="btn btn-secondary btn-sm">
          Start a new conversation
        </button>
      </div>
    </div>
  );
}
