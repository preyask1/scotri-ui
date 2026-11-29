// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { playRipple } from "../audio/scotriSound";
import { matchFragments, pointerTilt, rippleBand, scatterOffset, waveDiameter, wobble } from "./backgroundPrefs";
import type { BackgroundPalette, BackgroundClick } from "./backgroundPrefs";

/*
 * The new-chat backdrop, a slowly drifting mesh of soft light with a faint
 * cloud of SQL, KPI and Power BI terms breathing over it. Clicking the blank canvas morphs it to the next
 * palette. It only lives on the empty state: once a conversation is open it fades out to the plain
 * canvas and unmounts, so nothing animates behind real messages.
 *
 * A click sends a soft wave of the new palette out from where it landed and nudges the nearby
 * fragments away; both run through the Web Animations API, so a click re-renders nothing. With a
 * mouse, the light and the cloud lean a few pixels away from the pointer, the cloud more, for depth;
 * that runs on its own animation frames and settles to rest when the pointer leaves. While the
 * composer has focus or text, the backdrop quiets down (pure CSS, see `.cbg` in index.css), and
 * the fragments that start like the word being typed light up. When Scotri can't be reached the
 * colours fade to grey; when the tab is hidden everything pauses.
 *
 * Everything moves on transform and opacity only; the palette colours are registered custom
 * properties (index.css) so they cross-fade instead of jumping.
 */

const FADE_MS = 700;

// Generic KPIs, data-quality and reporting terms and a sprinkling of SQL, interleaved in threes so that the
// half kept on a phone (every second one) still mixes all the categories. Industry-neutral on purpose.
const FRAGMENTS = [
  "Revenue", "Gross Margin %", "SELECT",
  "Conversion Rate", "Average Order Value", "Retention",
  "Churn %", "GROUP BY", "Year over Year",
  "Fill Rate", "Lead Time", "Stock-outs",
  "Forecast Accuracy", "JOIN", "Inventory Turns",
  "On-Time Delivery", "Basket Size", "Return Rate",
  "Customer Lifetime Value", "WHERE", "Active Users",
  "Cost per Unit", "Throughput", "Backlog",
  "Utilization %", "HAVING", "Cycle Time",
  "Net Promoter Score", "Open Tickets", "Resolution Time",
  "Budget vs Actual", "ORDER BY", "Variance %",
  "Rolling 12 Months", "Month to Date", "Quarter to Date",
  "Data Freshness", "COUNT(*)", "Row Count",
  "Null Rate", "Duplicate Keys", "Schema Drift",
  "Late Arrivals", "DISTINCT", "Refresh Status",
  "Pipeline Runtime", "Failed Runs", "Retry Count",
  "Top 10 Products", "UNION", "Category Mix",
  "Regional Split", "Segment Share", "Cohort Analysis",
  "Funnel Drop-off", "LEFT JOIN", "Weekly Active",
  "Margin Bridge", "Price Index", "Discount Depth",
  "Days Sales Outstanding", "OVER()", "Collections",
  "Operating Cost", "Headcount", "Overtime Hours",
  "Capacity Plan", "PARTITION BY", "Service Level",
  "Order Volume", "Shipment Count", "Carrier Mix",
  "Warehouse Utilization", "CASE WHEN", "Pick Accuracy",
  "Supplier Lead Time", "Purchase Orders", "Spend Analysis",
  "Sales Pipeline", "WITH", "Win Rate",
  "Quota Attainment", "Territory Mix", "Account Coverage",
  "Dashboard Usage", "COALESCE", "Report Views",
  "Data Lineage", "Model Refresh", "Measure Definitions",
  "Row-Level Security", "DATEADD", "Calendar Table",
  "Moving Average", "Median", "Percentile 90",
  "Anomaly Flag", "Trend Line", "Seasonality",
];

/** A small seeded PRNG, so the cloud lands in the same places every time it renders. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Glyph {
  text: string;
  /** where it sits; the click scatter moves this box */
  place: React.CSSProperties;
  /** its own drift and fade */
  drift: React.CSSProperties;
}

function makeGlyphs(): Glyph[] {
  const rand = mulberry32(0x5c07a1);
  return FRAGMENTS.map((text) => {
    const duration = 16 + rand() * 16;
    return {
      text,
      place: {
        left: `${4 + rand() * 88}%`,
        top: `${4 + rand() * 88}%`,
        fontSize: `${11 + Math.round(rand() * 5)}px`,
      },
      drift: {
        animationDuration: `${duration.toFixed(1)}s`,
        animationDelay: `${(-rand() * duration).toFixed(1)}s`,
        "--gx": `${Math.round((rand() - 0.5) * 60)}px`,
        "--gy": `${Math.round(-12 - rand() * 36)}px`,
        "--go": (0.28 + rand() * 0.4).toFixed(2),
      } as React.CSSProperties,
    };
  });
}

const GLYPHS = makeGlyphs();

/** Whether the tab is showing. */
const subscribeVisible = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const usePageVisible = () =>
  useSyncExternalStore(subscribeVisible, () => document.visibilityState !== "hidden", () => true);

const EASE = "cubic-bezier(0.22, 0.7, 0.3, 1)";
const WAVE_MS = 4000;
/**
 * The wave's keyframes. Its speed decays steadily as it widens, the way a ripple on water loses
 * energy: radius ∝ 1 − e^(−kt), so it covers about a quarter of the way in the first tenth of the
 * run, half by a quarter, and creeps over the last stretch. It thins out as it slows.
 */
const WAVE_FRAMES: Keyframe[] = (() => {
  const k = 2.6;
  const steps = 20;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const r = (1 - Math.exp(-k * t)) / (1 - Math.exp(-k));
    return { offset: t, transform: `scale(${Math.max(0.02, r).toFixed(4)})`, opacity: (1 - t ** 1.6).toFixed(3) };
  });
})();
/** How far each layer leans at the edge of the box, in px: the cloud is "nearer", so it moves more. */
/** The most fragments typing lights at once. */
const MAX_LIT = 8;
const LEAN_FAR = 10;
const LEAN_NEAR = 22;
const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function AmbientBackground({
  active,
  palette,
  click,
  motion,
  healthy,
}: {
  active: boolean;
  palette: BackgroundPalette;
  /** The click that last changed the palette; each new one plays the wave from it. */
  click: BackgroundClick | null;
  /** False holds everything still (the Settings switch). */
  motion: boolean;
  /** Backend reachability: false greys the colours, as the sidebar logo does. */
  healthy?: boolean | null;
}) {
  const visible = usePageVisible();
  // Stays mounted through the fade-out, then leaves so nothing keeps animating behind a conversation.
  const [mounted, setMounted] = useState(active);
  if (active && !mounted) setMounted(true);
  useEffect(() => {
    if (active) return;
    const t = window.setTimeout(() => setMounted(false), FADE_MS + 50);
    return () => window.clearTimeout(t);
  }, [active]);

  const rootRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const leadRef = useRef<SVGPathElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const meshRef = useRef<HTMLDivElement>(null);
  const cloudRef = useRef<HTMLDivElement>(null);
  const glyphRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const played = useRef(click?.n ?? 0);

  useEffect(() => {
    if (!click || click.n === played.current) return;
    played.current = click.n;
    const root = rootRef.current;
    const wave = waveRef.current;
    if (!root || !wave || typeof wave.animate !== "function" || !motion || prefersReducedMotion()) return;

    const box = root.getBoundingClientRect();
    const x = click.x - box.left;
    const y = click.y - box.top;
    const d = waveDiameter(box.width, box.height, x, y);
    Object.assign(wave.style, { left: `${x - d / 2}px`, top: `${y - d / 2}px`, width: `${d}px`, height: `${d}px` });
    // A fresh shape each click. The two bands share most of their bend, so they travel together
    // without crossing, but each adds its own and thins in its own places: never concentric.
    const shared = wobble(Math.random, 0.07);
    const leadOwn = wobble(Math.random, 0.025);
    const trailOwn = wobble(Math.random, 0.03);
    leadRef.current?.setAttribute("d", rippleBand(0.9, 0.08, (t) => shared(t) + leadOwn(t), wobble(Math.random, 0.65)));
    trailRef.current?.setAttribute("d", rippleBand(0.78, 0.05, (t) => 0.85 * shared(t) + trailOwn(t), wobble(Math.random, 0.8)));
    wave.animate(WAVE_FRAMES, { duration: WAVE_MS, easing: "linear" });
    playRipple();

    for (const el of glyphRefs.current) {
      if (!el) continue;
      const g = el.getBoundingClientRect();
      // left out of the cloud on a narrow screen
      if (g.width === 0) continue;
      const push = scatterOffset(g.left + g.width / 2 - click.x, g.top + g.height / 2 - click.y);
      if (!push) continue;
      el.animate(
        [
          { transform: "translate(0, 0)" },
          { transform: `translate(${push.x.toFixed(1)}px, ${push.y.toFixed(1)}px)`, offset: 0.25 },
          { transform: "translate(0, 0)" },
        ],
        { duration: 3400, easing: EASE },
      );
    }
  }, [click, motion]);

  // Typing lights up the fragments that start like the last word: found on the composer's own input
  // events, so typing re-renders nothing here.
  useEffect(() => {
    if (!mounted) return;
    const lightFor = (typed: string) => {
      const glyphs = rootRef.current?.querySelectorAll(".cbg-glyph");
      if (!glyphs) return;
      let hits = matchFragments(typed, FRAGMENTS, Infinity);
      if (hits.length > MAX_LIT) {
        // the greeting and starters cover the middle: light the matches out at the edges, where they show
        const box = rootRef.current!.getBoundingClientRect();
        const away = (i: number) => {
          const r = glyphs[i].getBoundingClientRect();
          return Math.hypot((r.left + r.width / 2 - box.left) / box.width - 0.5, (r.top + r.height / 2 - box.top) / box.height - 0.5);
        };
        hits = hits.sort((x, y) => away(y) - away(x)).slice(0, MAX_LIT);
      }
      const lit = new Set(hits);
      glyphs.forEach((g, i) => g.classList.toggle("cbg-lit", lit.has(i)));
    };
    const onInput = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLTextAreaElement && t.hasAttribute("data-composer")) lightFor(t.value);
    };
    // sent or cleared without typing (a send, a starter card): nothing left to match
    const onFocusOut = (e: FocusEvent) => {
      const t = e.target;
      if (t instanceof HTMLTextAreaElement && t.hasAttribute("data-composer")) lightFor(t.value);
    };
    document.addEventListener("input", onInput);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("input", onInput);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [mounted]);

  // Parallax: eases toward the pointer's lean each frame, and stops asking for frames once it arrives.
  useEffect(() => {
    if (!mounted || !motion || prefersReducedMotion() || !window.matchMedia?.("(pointer: fine)").matches) return;
    const root = rootRef.current;
    const far = meshRef.current;
    const near = cloudRef.current;
    if (!root || !far || !near) return;

    let box: DOMRect | null = null;
    let target = [0, 0];
    let lean = [0, 0];
    let frame = 0;
    const tick = () => {
      lean = [lean[0] + (target[0] - lean[0]) * 0.08, lean[1] + (target[1] - lean[1]) * 0.08];
      far.style.transform = `translate3d(${(-lean[0] * LEAN_FAR).toFixed(2)}px, ${(-lean[1] * LEAN_FAR).toFixed(2)}px, 0)`;
      near.style.transform = `translate3d(${(-lean[0] * LEAN_NEAR).toFixed(2)}px, ${(-lean[1] * LEAN_NEAR).toFixed(2)}px, 0)`;
      const settled = Math.abs(target[0] - lean[0]) + Math.abs(target[1] - lean[1]) < 0.002;
      frame = settled ? 0 : requestAnimationFrame(tick);
    };
    const follow = (next: number[]) => {
      target = next;
      if (!frame) frame = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      box ??= root.getBoundingClientRect();
      follow(pointerTilt(e.clientX, e.clientY, box));
    };
    const onLeave = () => follow([0, 0]);
    const onResize = () => {
      box = null;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("resize", onResize);
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("resize", onResize);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
      far.style.transform = "";
      near.style.transform = "";
    };
  }, [mounted, motion]);

  if (!mounted) return null;
  return (
    <div
      ref={rootRef}
      aria-hidden
      data-palette={palette}
      data-motion={motion ? undefined : "off"}
      data-offline={healthy === false ? "" : undefined}
      data-paused={visible ? undefined : ""}
      className="cbg pointer-events-none absolute inset-0 -z-10 overflow-hidden transition-opacity duration-700 ease-in-out"
      style={{ opacity: active ? 1 : 0 }}
    >
      <div ref={meshRef} className="cbg-mesh">
        <div className="cbg-blob cbg-blob-1" />
        <div className="cbg-blob cbg-blob-2" />
        <div className="cbg-blob cbg-blob-3" />
        <div className="cbg-blob cbg-blob-4" />
      </div>
      {/* its own palette, not the cross-fading one, so the wave carries the new colours out */}
      <div ref={waveRef} data-palette={palette} className="cbg-wave">
        {/* the ring itself, redrawn off true on every click; the div's own background is the soft glow inside it */}
        <svg viewBox="-1 -1 2 2" aria-hidden>
          <path ref={trailRef} className="cbg-wave-trail" fillRule="evenodd" />
          <path ref={leadRef} className="cbg-wave-lead" fillRule="evenodd" />
        </svg>
      </div>
      <div ref={cloudRef} className="cbg-lean">
        <div className="cbg-cloud">
          {GLYPHS.map((g, i) => (
            <span
              key={g.text}
              ref={(el) => {
                glyphRefs.current[i] = el;
              }}
              className="cbg-glyph-place"
              style={g.place}
            >
              <span className="cbg-glyph" style={g.drift}>
                {g.text}
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="cbg-grain" />
    </div>
  );
}
