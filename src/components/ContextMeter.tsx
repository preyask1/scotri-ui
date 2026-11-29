// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useId, useRef, useState } from "react";
import type { ContextUsage, SubagentActivity, TurnUsage } from "../api/types";
import { contextTone, formatPercent, formatTokens, FRESH_SESSION_TOKENS, shareOf } from "../contextUsage";
import { SUBAGENTS, formatDuration, isActive, isSubagentName, statusWords, subagentTitle, totalTokens } from "../subagents";

// Each helper's accent swatch (index.css: --color-agent-*), spelled out so Tailwind sees the classes.
const AGENT_DOT: Record<string, string> = {
  "agent-scout": "bg-agent-scout",
  "agent-scribe": "bg-agent-scribe",
  "agent-rootcause": "bg-agent-rootcause",
};

// by position, not name: the CLI's category names can change
const SWATCHES = ["#2a6f66", "#b5650f", "#4a6fa5", "#8a5aa5", "#6f8a3a", "#a5566f", "#3f8a9c", "#8a7a3a"];
const TONE_FILL = { warn: "#b5650f", bad: "#b84a40" } as const;
const HATCH = "repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 5px)";

const PANEL_ROOM = 360; // px above the meter the panel needs: its own height (about 270) plus the top bar

type Tone = ReturnType<typeof contextTone>;

/** The colour of the n-th used category: its own swatch, or the warning tone (in fading shades) once the window runs full. */
function fill(tone: Tone, i: number, used: number) {
  if (tone === "ok") return { backgroundColor: SWATCHES[i % SWATCHES.length] };
  return { backgroundColor: TONE_FILL[tone], opacity: used <= 1 ? 1 : 1 - (i / used) * 0.55 };
}

/**
 * How full the run's context window is: a bar and `25% used · 61.0k / 200k`, and on click the breakdown by
 * category. Nothing without a `context` (not known yet, or a job recorded before it existed).
 */
export function ContextMeter({
  context,
  subagents = [],
  usage,
  onOpen,
}: {
  context: ContextUsage | null | undefined;
  /** Shows the breakdown elsewhere (the Details panel's Context tab) instead of in a popover. */
  onOpen?: () => void;
  /** The turn's helpers: listed by name, working or finished, under the breakdown. */
  subagents?: SubagentActivity[];
  /** The finished turn's priced usage (admins only): each helper's own tokens, when known. */
  usage?: TurnUsage | null;
}) {
  const [open, setOpen] = useState(false);
  // opens above the meter, unless the page above it is too short to hold the panel
  const [below, setBelow] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!context) return null;
  const { max_tokens: max, categories } = context;
  const tone = contextTone(context.percent);
  const used = categories.filter((c) => c.kind === "used");
  const textTone = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "";
  const summary = `${formatPercent(context.percent)} used · ${formatTokens(context.tokens)} / ${formatTokens(max)}`;
  const hasBreakdown = categories.length > 0 || subagents.length > 0;

  const bar = (
    <span
      aria-hidden
      className="flex h-1.5 w-24 shrink-0 overflow-hidden rounded-full border border-line bg-fg/[0.05]"
      data-testid="context-bar"
    >
      {hasBreakdown ? (
        categories.map((c, i) => {
          if (c.kind === "free") return null;
          const width = `${shareOf(c.tokens, max)}%`;
          return c.kind === "buffer" ? (
            <span key={`${i}-${c.name}`} data-kind="buffer" className="h-full text-muted/60" style={{ width, backgroundImage: HATCH }} />
          ) : (
            <span key={`${i}-${c.name}`} data-kind="used" className="h-full" style={{ width, ...fill(tone, used.indexOf(c), used.length) }} />
          );
        })
      ) : (
        <span data-kind="used" className="h-full" style={{ width: `${Math.min(100, context.percent)}%`, ...fill(tone, 0, 1) }} />
      )}
    </span>
  );

  const label = (
    <>
      {bar}
      <span className={`tabular-nums ${textTone}`}>{summary}</span>
    </>
  );

  if (onOpen) {
    return (
      <span className="relative inline-flex" data-no-copy>
        <button
          type="button"
          aria-label={`Context window: ${summary}. Show the breakdown`}
          onClick={onOpen}
          className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-fg/[0.07] hover:text-fg pointer-coarse:py-2.5"
        >
          {label}
        </button>
      </span>
    );
  }

  return (
    <span ref={root} className="relative inline-flex" data-no-copy>
      {hasBreakdown ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-label={`Context window: ${summary}. Show the breakdown`}
          onClick={(e) => {
            setBelow(e.currentTarget.getBoundingClientRect().top < PANEL_ROOM);
            setOpen((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-fg/[0.07] hover:text-fg pointer-coarse:py-2.5"
        >
          {label}
        </button>
      ) : (
        <span role="img" aria-label={`Context window: ${summary}`} className="inline-flex items-center gap-1.5 px-1.5 py-1">
          {label}
        </span>
      )}
      {open && hasBreakdown && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Context window breakdown"
          className={`absolute left-0 z-30 w-72 ${below ? "top-full mt-1.5" : "bottom-full mb-1.5"} max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-3 text-xs text-fg shadow-pop`}
        >
          <ContextBreakdown context={context} subagents={subagents} usage={usage} />
        </div>
      )}
    </span>
  );
}

/**
 * The window by category, the turn's helpers and its memory files: in the meter's popover, and in full in
 * the Details panel's Context tab.
 */
export function ContextBreakdown({
  context,
  subagents = [],
  usage,
}: {
  context: ContextUsage;
  subagents?: SubagentActivity[];
  usage?: TurnUsage | null;
}) {
  const { max_tokens: max, categories } = context;
  const tone = contextTone(context.percent);
  const used = categories.filter((c) => c.kind === "used");
  const textTone = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "";
  const summary = `${formatPercent(context.percent)} used · ${formatTokens(context.tokens)} / ${formatTokens(max)}`;
  return (
    <>
      <p className="mb-2 flex items-baseline justify-between gap-2 font-medium">
        <span>Context window</span>
        <span className={`tabular-nums ${textTone || "text-muted"}`}>{summary}</span>
      </p>
      <ul className="flex flex-col gap-1.5">
        {categories.map((c, i) => (
          <li key={`${i}-${c.name}`} className="flex items-center gap-2">
            <span
              aria-hidden
              className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${c.kind === "free" ? "border border-line-strong" : ""} ${c.kind === "buffer" ? "text-muted/70" : ""}`}
              style={
                c.kind === "used"
                  ? fill(tone, used.indexOf(c), used.length)
                  : c.kind === "buffer"
                    ? { backgroundImage: HATCH }
                    : undefined
              }
            />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <span className="tabular-nums text-muted">{formatTokens(c.tokens)}</span>
            <span className="w-11 text-right tabular-nums text-muted">{formatPercent(shareOf(c.tokens, max))}</span>
          </li>
        ))}
      </ul>
      {subagents.length > 0 && (
        <SubagentSection subagents={subagents} usage={usage} />
      )}
      {context.memory_files && context.memory_files.length > 0 && (
        <>
          <p className="mb-1 mt-3 text-[11px] font-medium uppercase tracking-wide text-muted">Memory files</p>
          <ul className="flex flex-col gap-1">
            {context.memory_files.map((f, i) => (
              <li key={`${i}-${f.name}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono text-[11px]" title={f.name}>
                  {f.name}
                </span>
                <span className="tabular-nums text-muted">{formatTokens(f.tokens)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/**
 * Each helper this turn called: its name on its model, and whether it is working or how it finished. A
 * helper runs in a context window of its own, so it isn't part of the bar above; its own tokens show when
 * the finished turn's usage carries them (admins), else how long it worked.
 */
function SubagentSection({ subagents, usage }: { subagents: SubagentActivity[]; usage?: TurnUsage | null }) {
  const working = subagents.filter((s) => isActive(s.status)).length;
  return (
    <>
      <p className="mb-1 mt-3 flex items-baseline justify-between gap-2 text-[11px] font-medium uppercase tracking-wide text-muted">
        <span>Subagents</span>
        <span className="normal-case tracking-normal">
          {working ? `${working} working` : `${subagents.length} finished`}
        </span>
      </p>
      <ul className="flex flex-col gap-1" aria-label="Subagents">
        {subagents.map((s, i) => {
          // the usage lists the calls in the same order; only trust a row naming the same helper
          const own = usage?.subagents[i]?.agent === s.agent ? usage.subagents[i] : undefined;
          const accent = isSubagentName(s.agent) ? AGENT_DOT[SUBAGENTS[s.agent].accent] : "bg-muted";
          const active = isActive(s.status);
          const detail = own ? formatTokens(totalTokens(own)) : formatDuration(s.duration_ms);
          return (
            <li key={s.call_id ?? `${s.agent}-${i}`} className="flex items-center gap-2" data-status={s.status}>
              <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${accent} ${active ? "animate-breathe" : ""}`} />
              <span className="min-w-0 flex-1 truncate">{subagentTitle(s)}</span>
              <span className={`shrink-0 ${active ? "text-fg" : s.status === "completed" ? "text-ok" : "text-warn"}`}>
                {active ? "working…" : statusWords(s.status).toLowerCase()}
              </span>
              {detail && <span className="w-11 shrink-0 text-right tabular-nums text-muted">{detail}</span>}
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[11px] text-muted">Each runs in its own context window, not counted in the bar above.</p>
    </>
  );
}

/** Under the meter on the latest finished turn: the next message will not load this whole window. */
export function FreshSessionHint({ context }: { context: ContextUsage | null | undefined }) {
  if (!context || context.tokens < FRESH_SESSION_TOKENS) return null;
  return (
    <p className="basis-full px-1.5 pb-0.5 text-[11px] text-muted" data-testid="fresh-session-hint">
      The next message starts a fresh session: earlier answers are kept, earlier tool results aren&apos;t.
    </p>
  );
}
