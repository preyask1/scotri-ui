// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "../safeStorage";

// The new-chat backdrop's state and rules: palette, the motion preference, which clicks count, and the
// geometry of the click wave. The backdrop itself is AmbientBackground.tsx; these stay pure so they test in node.

/** Curated palettes, in click order. Warm "ember" first: it is the look the app opened with before. */
const BACKGROUND_PALETTES = ["ember", "dusk", "amber", "slate"] as const;
export type BackgroundPalette = (typeof BACKGROUND_PALETTES)[number];

const PALETTE_KEY = "scotri.bgPalette";
const DISCOVERED_KEY = "scotri.bgDiscovered";

/** A stored value as a palette; anything unknown (or nothing) is the default. */
function parsePalette(v: string | null): BackgroundPalette {
  return (BACKGROUND_PALETTES as readonly string[]).includes(v ?? "") ? (v as BackgroundPalette) : "ember";
}

const nextPalette = (p: BackgroundPalette): BackgroundPalette =>
  BACKGROUND_PALETTES[(BACKGROUND_PALETTES.indexOf(p) + 1) % BACKGROUND_PALETTES.length];

/** A click on the canvas, in viewport coordinates; `n` tells one click from the next. */
export interface BackgroundClick {
  x: number;
  y: number;
  n: number;
}

/**
 * The palette for an hour of the day (0-23): warm amber at sunrise, ember through the day, dusk in
 * the evening and quiet slate overnight.
 */
function paletteForHour(hour: number): BackgroundPalette {
  if (hour >= 5 && hour < 10) return "amber";
  if (hour >= 10 && hour < 17) return "ember";
  if (hour >= 17 && hour < 21) return "dusk";
  return "slate";
}

/**
 * A true/false preference kept in storage and shared between whoever reads it (the backdrop) and
 * whoever writes it (Settings, the command palette): a tiny store, so a change shows at once.
 */
function boolPref(key: string, fallback: boolean) {
  const listeners = new Set<() => void>();
  const get = (): boolean => {
    const v = readStorage("local", key);
    return v === null ? fallback : v === "on";
  };
  const set = (on: boolean) => {
    writeStorage("local", key, on ? "on" : "off");
    listeners.forEach((l) => l());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    // another tab changing it
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", listener);
    };
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get, () => fallback) };
}

/** A preference that is one of a fixed set of choices, shared the same way as boolPref. Anything unknown reads as `fallback`. */
export function choicePref<T extends string>(key: string, choices: readonly T[], fallback: T) {
  const listeners = new Set<() => void>();
  const get = (): T => {
    const v = readStorage("local", key);
    return (choices as readonly string[]).includes(v ?? "") ? (v as T) : fallback;
  };
  const set = (choice: T) => {
    writeStorage("local", key, choice);
    listeners.forEach((l) => l());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener("storage", listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", listener);
    };
  };
  return { get, set, use: () => useSyncExternalStore(subscribe, get, () => fallback) };
}

/** Whether the backdrop may move. On unless turned off in Settings; the OS's reduced motion still wins in CSS. */
const motionPref = boolPref("scotri.bgMotion", true);
export const backgroundMotion = motionPref.get;
export const setBackgroundMotion = motionPref.set;
export const useBackgroundMotion = motionPref.use;

/** Whether the palette follows the time of day instead of the last one chosen. Off unless turned on in Settings. */
const timePref = boolPref("scotri.bgTimeOfDay", false);
const backgroundTimeOfDay = timePref.get;
export const setBackgroundTimeOfDay = timePref.set;
export const useBackgroundTimeOfDay = timePref.use;

/**
 * The chosen palette (kept across reloads), the last click that changed it, and the change itself.
 * `discovered` turns true, for good, the first time the palette is changed: until then the empty
 * state shows a one-line hint that the background can be clicked.
 *
 * With "match time of day" on, the palette follows the clock (checked on load, when the setting
 * changes and when the tab comes back) until it is clicked; a click is the person's choice, and is
 * kept like any other. Turning the setting off returns to the palette last chosen by hand.
 */
export function useBackgroundPalette() {
  const timeOfDay = useBackgroundTimeOfDay();
  const chosen = () => parsePalette(readStorage("local", PALETTE_KEY));
  const [palette, setPalette] = useState<BackgroundPalette>(() =>
    backgroundTimeOfDay() ? paletteForHour(new Date().getHours()) : chosen(),
  );
  const [click, setClick] = useState<BackgroundClick | null>(null);
  const [discovered, setDiscovered] = useState(() => readStorage("local", DISCOVERED_KEY) === "1");
  // a click since the setting last changed: the clock stops overriding it
  const clicked = useRef(false);

  useEffect(() => {
    clicked.current = false;
    const sync = () => {
      if (!timeOfDay) setPalette(chosen());
      else if (!clicked.current) setPalette(paletteForHour(new Date().getHours()));
    };
    sync();
    const onVisible = () => document.visibilityState === "visible" && timeOfDay && sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [timeOfDay]);

  const shift = useCallback((at: { x: number; y: number }) => {
    clicked.current = true;
    setPalette((p) => {
      const next = nextPalette(p);
      writeStorage("local", PALETTE_KEY, next);
      return next;
    });
    setClick((p) => ({ ...at, n: (p?.n ?? 0) + 1 }));
    setDiscovered(true);
    writeStorage("local", DISCOVERED_KEY, "1");
  }, []);
  return { palette, click, shift, discovered };
}

const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Which fragments to light up for what is being typed: those with a word that starts like the last
 * word typed (so "sale" finds Retail Sales and Wholesale Sales). Needs three letters, and
 * lights at most `max`, in list order.
 */
export function matchFragments(typed: string, fragments: readonly string[], max = 10): number[] {
  const token = wordsOf(typed).pop();
  if (!token || token.length < 3) return [];
  const hits: number[] = [];
  for (let i = 0; i < fragments.length && hits.length < max; i++) {
    if (wordsOf(fragments[i]).some((w) => w.startsWith(token))) hits.push(i);
  }
  return hits;
}
/** Clicks on these are the content's own, never a palette change. */
const INTERACTIVE = "button, a, input, textarea, select, label, summary, [role='button'], [contenteditable='true']";

/** True for a click on the blank canvas: not a control, and not the end of a text selection. */
export function isBackgroundClick(
  target: EventTarget | null,
  selection: string = window.getSelection()?.toString() ?? "",
): boolean {
  const el = target as Element | null;
  if (typeof el?.closest !== "function" || el.closest(INTERACTIVE)) return false;
  return !selection;
}

/** A wave from (x, y) that just reaches the farthest corner of a `width` x `height` box. */
export function waveDiameter(width: number, height: number, x: number, y: number): number {
  return 2 * Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
}

/** A smooth random wobble around a circle: a few low harmonics, `amp` at most in all, as a function of angle. */
export function wobble(rand: () => number, amp: number): (theta: number) => number {
  const terms = [2, 3, 4, 5, 7].map((k) => ({ k, a: rand() / k, phase: rand() * 2 * Math.PI }));
  const total = terms.reduce((s, t) => s + t.a, 0) || 1;
  return (theta) => (amp / total) * terms.reduce((s, t) => s + t.a * Math.sin(t.k * theta + t.phase), 0);
}

const RING_POINTS = 48;

/** A closed Catmull-Rom curve through `pts`, as SVG path data. */
function smoothLoop(pts: [number, number][]): string {
  const n = pts.length;
  const f = (v: number) => v.toFixed(4);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return `${d}Z`;
}

/**
 * One band of a ripple in a unit circle (-1..1), as even-odd path data: an outer edge at about
 * `radius` bent by `bend` (as a fraction of the radius), and an inner edge `width` in from it that
 * thickens and thins by up to `thin` of that width. No two angles sit the same distance out.
 */
export function rippleBand(
  radius: number,
  width: number,
  bend: (theta: number) => number,
  thin: (theta: number) => number,
): string {
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i < RING_POINTS; i++) {
    const th = (i / RING_POINTS) * 2 * Math.PI;
    const ro = radius * (1 + bend(th));
    const ri = Math.max(0, ro - width * (1 + thin(th)));
    outer.push([ro * Math.cos(th), ro * Math.sin(th)]);
    inner.push([ri * Math.cos(th), ri * Math.sin(th)]);
  }
  return `${smoothLoop(outer)}${smoothLoop(inner)}`;
}

const SCATTER_RADIUS = 260;
const SCATTER_PUSH = 28;

/** How far a fragment `(dx, dy)` from the click is pushed away: hardest up close, nothing past the radius. */
export function scatterOffset(dx: number, dy: number): { x: number; y: number } | null {
  const d = Math.hypot(dx, dy);
  if (d >= SCATTER_RADIUS) return null;
  const push = SCATTER_PUSH * (1 - d / SCATTER_RADIUS);
  // right on top of it: straight up
  if (d === 0) return { x: 0, y: -push };
  return { x: (dx / d) * push, y: (dy / d) * push };
}

/** Where the pointer sits across a box, from -1 (left/top edge) to 1 (right/bottom), clamped outside it. */
export function pointerTilt(
  x: number,
  y: number,
  box: { left: number; top: number; width: number; height: number },
): [number, number] {
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  if (box.width <= 0 || box.height <= 0) return [0, 0];
  return [clamp((x - box.left) / (box.width / 2) - 1), clamp((y - box.top) / (box.height / 2) - 1)];
}
