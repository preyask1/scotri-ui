// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./ui";
import type { IconName } from "./ui";

export interface Command {
  id: string;
  label: string;
  group: string;
  icon: IconName;
  hint?: string;
  /** Everything said in a conversation, fetched only when someone searches, so its text can match too. */
  content?: () => string;
  run: () => void;
}

/** A short excerpt around the first match of `q` in `text`, with the match marked for highlighting. */
function snippet(text: string, q: string): { before: string; hit: string; after: string } | null {
  const at = text.toLowerCase().indexOf(q);
  if (at < 0) return null;
  // show the words, not the Markdown around them
  const flat = (s: string) => s.replace(/[*_`#>|]+|-{3,}/g, " ").replace(/\s+/g, " ").trim();
  const start = Math.max(0, at - 36);
  return {
    before: (start > 0 ? "…" : "") + flat(text.slice(start, at)),
    hit: flat(text.slice(at, at + q.length)),
    after: flat(text.slice(at + q.length, at + q.length + 60)) + (at + q.length + 60 < text.length ? "…" : ""),
  };
}

/** Ctrl/Cmd+K: jump to any conversation or page, start a new one, or flip the theme, from the keyboard. */
export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const q = query.trim().toLowerCase();
  // titles and page names first, then conversations whose text mentions it (with an excerpt)
  const results = useMemo(() => {
    if (!q) return commands.slice(0, 40).map((c) => ({ c, excerpt: null as ReturnType<typeof snippet> }));
    const byName = commands.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(q)).map((c) => ({ c, excerpt: null as ReturnType<typeof snippet> }));
    const byText = q.length < 3 ? [] : commands
      .filter((c) => c.content && !`${c.label} ${c.group}`.toLowerCase().includes(q))
      .map((c) => ({ c, excerpt: snippet(c.content!(), q) }))
      .filter((r) => r.excerpt !== null);
    return [...byName, ...byText].slice(0, 40);
  }, [commands, q]);

  const [activeFor, setActiveFor] = useState(query);
  if (query !== activeFor) {
    setActiveFor(query);
    setActive(0);
  }

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      // (not while an input method is still composing the search text)
      e.preventDefault();
      choose(results[active]?.c);
    }
  };

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[60] flex items-start justify-center bg-ink/40 px-4 pt-[14vh] backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={onKeyDown}
        className="animate-pop-in w-full max-w-xl overflow-hidden rounded-2xl border border-line-strong bg-surface text-fg shadow-pop"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" className="h-4 w-4 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversations, pages and actions…"
            aria-label="Search"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-results"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
          <span className="kbd">Esc</span>
        </div>
        <ul id="palette-results" role="listbox" ref={listRef} className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{query}”.</li>}
          {results.map(({ c, excerpt }, i) => {
            const header = i === 0 || results[i - 1].c.group !== c.group ? c.group : null;
            return (
              <li key={c.id} role="presentation">
                {header && <div className="eyebrow px-3 pb-1 pt-3">{header}</div>}
                <button
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(c)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    i === active ? "bg-fg/[0.08]" : ""
                  }`}
                >
                  <Icon name={c.icon} className="h-4 w-4 shrink-0 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{c.label}</span>
                    {excerpt && (
                      <span className="block truncate text-xs text-muted">
                        {excerpt.before}
                        <mark className="rounded bg-fg/15 px-0.5 text-fg">{excerpt.hit}</mark>
                        {excerpt.after}
                      </span>
                    )}
                  </span>
                  {c.hint && <span className="kbd">{c.hint}</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
          <span className="flex items-center gap-1"><span className="kbd">↑</span><span className="kbd">↓</span> navigate</span>
          <span className="flex items-center gap-1"><span className="kbd">↵</span> select</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
