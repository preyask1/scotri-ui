// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/**
 * The Details panel on the right of a conversation: one turn's Steps, Files and Context, collapsible.
 * On a wide screen it sits beside the chat and its open/collapsed choice is remembered; below WIDE_PX it
 * slides over the chat as a drawer that always starts closed (a drawer left open isn't a preference).
 */
export type DetailsTab = "steps" | "files" | "context";

const DETAILS_PREF_KEY = "scotri.detailsOpen";
/** From here up the panel sits beside the chat; below, it is a drawer over it. */
const WIDE_PX = 1024;
/** With no saved choice, the panel starts open only on a screen this wide (room for sidebar, chat and panel). */
const OPEN_BY_DEFAULT_PX = 1280;

function readDetailsPreference(width: number): boolean {
  try {
    const saved = localStorage.getItem(DETAILS_PREF_KEY);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // storage blocked: fall back to the width
  }
  return width >= OPEN_BY_DEFAULT_PX;
}

interface DetailsState {
  open: boolean;
  /** Beside the chat (true) or a drawer over it (false). */
  wide: boolean;
  tab: DetailsTab;
  /** The turn shown; null follows the latest turn of the branch on screen. */
  jobId: string | null;
  /** Opens the panel on a turn and tab (a turn's Steps / Files / context buttons). */
  show: (jobId: string | null, tab: DetailsTab) => void;
  setTab: (tab: DetailsTab) => void;
  /** Another turn, keeping the tab (the panel's own ‹ ›). */
  setJobId: (jobId: string | null) => void;
  toggle: () => void;
  close: () => void;
}

export const DetailsContext = createContext<DetailsState | null>(null);
export const useDetails = () => useContext(DetailsContext);

/** The panel's state for the app; `conversationKey` changing (another conversation) goes back to following the latest turn. */
export function useDetailsState(conversationKey: string | null): DetailsState {
  const [wide, setWide] = useState(() => window.innerWidth >= WIDE_PX);
  const [widePref, setWidePref] = useState(() => readDetailsPreference(window.innerWidth));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tab, setTab] = useState<DetailsTab>("steps");
  const [jobId, setJobId] = useState<string | null>(null);

  const [shownKey, setShownKey] = useState(conversationKey);
  if (shownKey !== conversationKey) {
    setShownKey(conversationKey);
    setJobId(null);
    setDrawerOpen(false);
  }

  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= WIDE_PX);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // only a choice made beside the chat is remembered
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    try {
      localStorage.setItem(DETAILS_PREF_KEY, widePref ? "1" : "0");
    } catch {
      // ignore (private mode, storage disabled)
    }
  }, [widePref]);

  const open = wide ? widePref : drawerOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (wide) setWidePref(next);
      else setDrawerOpen(next);
    },
    [wide],
  );

  const show = useCallback(
    (id: string | null, nextTab: DetailsTab) => {
      setJobId(id);
      setTab(nextTab);
      setOpen(true);
    },
    [setOpen],
  );
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);

  return useMemo(
    () => ({ open, wide, tab, jobId, show, setTab, setJobId, toggle, close }),
    [open, wide, tab, jobId, show, toggle, close],
  );
}
