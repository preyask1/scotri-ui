// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./ui";
import type { IconName } from "./ui";

interface DropdownItem {
  icon: IconName;
  label: string;
  /** A short line under the label saying what the choice does or who it is for. */
  hint?: string;
  /** Marks the current choice in a menu that picks one of several (read out as a radio item). */
  selected?: boolean;
  onSelect: () => void;
}

const ITEMS = '[role="menuitem"], [role="menuitemradio"]';

/** A button that opens a small menu: arrow keys move, Enter picks, Esc closes and returns focus. */
export function Dropdown({
  label,
  trigger,
  items,
  triggerClassName = "btn btn-ghost btn-sm",
  direction = "down",
}: {
  label: string;
  trigger: ReactNode;
  items: DropdownItem[];
  triggerClassName?: string;
  /** "up" opens above the button, for one sitting at the bottom of the page. */
  direction?: "down" | "up";
}) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  const close = (returnFocus = true) => {
    setPos(null);
    if (returnFocus) button.current?.focus();
  };

  useEffect(() => {
    if (!pos) return;
    (menu.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? menu.current?.querySelector<HTMLElement>(ITEMS))?.focus();
    const onDown = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setPos(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
    // only when the menu opens or closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos !== null]);

  const toggle = () => {
    if (pos) return close(false);
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const right = Math.max(8, window.innerWidth - r.right);
    setPos(direction === "up" ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right });
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const els = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ITEMS));
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      els[(i + 1) % els.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      els[(i - 1 + els.length) % els.length]?.focus();
    } else if (e.key === "Tab") close(false);
  };

  return (
    <>
      <button ref={button} onClick={toggle} aria-haspopup="menu" aria-expanded={pos !== null} aria-label={label} title={label} className={triggerClassName}>
        {trigger}
      </button>
      {pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
            className="animate-pop-in fixed z-[65] w-64 rounded-xl border border-line-strong bg-surface p-1 text-fg shadow-pop"
          >
            {items.map((it) => (
              <button
                key={it.label}
                role={it.selected === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={it.selected}
                onClick={() => {
                  close(false);
                  it.onSelect();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none transition-colors hover:bg-fg/[0.07] focus-visible:bg-fg/[0.08] ${it.hint ? "min-h-11 py-1.5" : "h-9"}`}
              >
                <Icon name={it.icon} className="h-4 w-4 shrink-0" />
                <span className="min-w-0">
                  {it.label}
                  {it.hint && <span className="block text-[11px] leading-snug text-muted">{it.hint}</span>}
                </span>
                {it.selected && <Icon name="check" className="ml-auto h-4 w-4 shrink-0" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
