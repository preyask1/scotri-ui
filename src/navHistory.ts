// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useSyncExternalStore } from "react";

/**
 * In-app Back and Forward: which conversation or page was open before. The browser's own history does the
 * moving (so its Back button, Alt+←/→ and the in-app buttons agree); this only numbers Scotri's entries in
 * `history.state`, so the buttons know whether there is somewhere inside Scotri to go back or forward to.
 * The furthest entry is kept per tab (sessionStorage), so a reload keeps Forward.
 */
const MAX_KEY = "scotri.navMax";

interface NavState {
  index: number;
  max: number;
}

function navIndexOf(state: unknown): number {
  const n = state && typeof state === "object" ? (state as { scotriNav?: unknown }).scotriNav : undefined;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : 0;
}

function readMax(): number {
  try {
    const n = Number(sessionStorage.getItem(MAX_KEY));
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

function saveMax(max: number) {
  try {
    sessionStorage.setItem(MAX_KEY, String(max));
  } catch {
    // storage blocked: Forward is then only known until a reload
  }
}

let current: NavState | null = null;
const listeners = new Set<() => void>();

function state(): NavState {
  if (!current) {
    const index = navIndexOf(window.history.state);
    current = { index, max: Math.max(index, readMax()) };
  }
  return current;
}

function set(next: NavState) {
  current = next;
  saveMax(next.max);
  listeners.forEach((l) => l());
}

/** A new entry after the current one; anything that was forward of it is gone, as in the browser. */
export function pushPath(path: string) {
  const index = state().index + 1;
  window.history.pushState({ scotriNav: index }, "", path);
  set({ index, max: index });
}

/** The current entry, at a new address (canonicalizing it): no new step back. */
export function replacePath(path: string) {
  window.history.replaceState({ scotriNav: state().index }, "", path);
}

/** After the browser moved (popstate): where it moved to. */
export function syncFromHistory() {
  const index = navIndexOf(window.history.state);
  const { max } = state();
  set({ index, max: Math.max(max, index) });
}

export const goBack = () => window.history.back();
export const goForward = () => window.history.forward();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether there is a Scotri entry to go back or forward to. */
export function useNavHistory(): { canBack: boolean; canForward: boolean } {
  const index = useSyncExternalStore(subscribe, () => state().index);
  const max = useSyncExternalStore(subscribe, () => state().max);
  return { canBack: index > 0, canForward: index < max };
}
