// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Icon } from "./ui";
import { PRODUCT } from "../brand";

const NAME_MAX = 80;

/**
 * Inline rename: Enter saves, Esc cancels, an empty name goes back to the name Scotri gave it.
 * Leaving the field without saving cancels. Used in the sidebar row and in the top bar.
 */
export function RenameField({
  value,
  hasCustom,
  onSave,
  onCancel,
  compact = false,
  floating = false,
}: {
  /** The name on screen right now. */
  value: string;
  /** True when that name is the person's own, so "Restore Scotri's name" makes sense. */
  hasCustom: boolean;
  /** Called with the new name; "" means restore Scotri's own name. */
  onSave: (name: string) => void;
  onCancel: () => void;
  compact?: boolean;
  /** Show the hints and any error in a card below the field, for a bar too short to hold them (the top bar). */
  floating?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const length = draft.trim().length;

  const save = () => {
    if (length > NAME_MAX) {
      setError(`Use ${NAME_MAX} characters or fewer (it's ${length}).`);
      return;
    }
    onSave(draft.trim());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      save();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  return (
    <div
      ref={box}
      className={`min-w-0 flex-1 ${floating ? "relative" : ""}`}
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) onCancel();
      }}
    >
      <div className="flex items-center gap-1.5">
        <input
          autoFocus
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onKeyDown={onKeyDown}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Conversation name"
          aria-invalid={error !== null || length > NAME_MAX}
          placeholder="Name this conversation"
          autoComplete="off"
          className={`min-w-0 flex-1 rounded-md border bg-surface px-2 text-fg outline-none placeholder:text-muted focus:border-fg/50 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-fg)_10%,transparent)] ${
            error || length > NAME_MAX ? "border-bad" : "border-line-strong"
          } ${compact ? "h-7 text-[13px]" : "h-8 text-sm font-medium"}`}
        />
        {length > NAME_MAX - 15 && (
          <span className={`shrink-0 text-[11px] tabular-nums ${length > NAME_MAX ? "text-bad" : "text-muted"}`} aria-live="polite">
            {length}/{NAME_MAX}
          </span>
        )}
      </div>
      <div
        className={
          floating
            ? "absolute left-0 top-full z-30 mt-1.5 w-max max-w-[min(22rem,80vw)] rounded-xl border border-line-strong bg-surface p-2.5 shadow-pop"
            : ""
        }
      >
      {error && (
          <p role="alert" className="mt-1 text-[11px] text-bad">
            {error}
          </p>
        )}
        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
          {!compact && (
            <span>
              <span className="kbd">↵</span> save · <span className="kbd">Esc</span> cancel
            </span>
          )}
          {hasCustom && (
            <button
              type="button"
              onClick={() => onSave("")}
              className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-fg/[0.07] hover:text-fg"
            >
              <Icon name="undo" className="h-3 w-3" />
              Restore {PRODUCT}'s name
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
