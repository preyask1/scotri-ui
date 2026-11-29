// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import { BrandMark } from "./BrandMark";
import { notificationsEnabled, notificationsSupported, setNotificationsEnabled } from "../notify";
import { setBackgroundMotion, setBackgroundTimeOfDay, useBackgroundMotion, useBackgroundTimeOfDay } from "./backgroundPrefs";
import { Icon } from "./ui";
import { initials } from "../initials";
import { ChangePasswordForm } from "../auth/ChangePasswordForm";
import { roleLabel } from "../auth/roles";
import { PRODUCT } from "../brand";

/** A labelled on/off switch row, as Settings shows each preference. */
function SwitchRow({
  label,
  description,
  on,
  onToggle,
}: {
  label: string;
  description: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4 rounded-xl border border-line bg-canvas p-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={onToggle}
        className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full border transition-colors ${on ? "border-fg bg-fg" : "border-line-strong bg-fg/10"}`}
      >
        <span className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-canvas shadow-card transition-all ${on ? "left-[18px]" : "left-0.5 bg-surface"}`} style={{ width: 18, height: 18 }} />
      </button>
    </div>
  );
}

/** One switch: tell me (with a browser notification) when an answer finishes while I am elsewhere. */
function NotifyToggle() {
  const [on, setOn] = useState(notificationsEnabled);
  const [denied, setDenied] = useState(false);
  if (!notificationsSupported()) return null;
  return (
    <SwitchRow
      label="Tell me when an answer is ready"
      description={
        denied
          ? "Your browser has blocked notifications for this site. Allow them in the browser's site settings, then try again."
          : "A notification appears when an answer finishes while you are in another tab or conversation."
      }
      on={on}
      onToggle={async () => {
        const r = await setNotificationsEnabled(!on);
        setOn(r.enabled);
        setDenied(r.denied);
      }}
    />
  );
}

/** Whether the new-chat backdrop's colours follow the time of day. */
function TimeOfDayToggle() {
  const on = useBackgroundTimeOfDay();
  return (
    <SwitchRow
      label="Match background to time of day"
      description="Warm amber at sunrise, ember through the day, dusk in the evening, slate overnight. Clicking the background still changes it."
      on={on}
      onToggle={() => setBackgroundTimeOfDay(!on)}
    />
  );
}

/** Whether the new-chat backdrop moves; off holds it still, the same as the OS's reduced-motion setting. */
function MotionToggle() {
  const on = useBackgroundMotion();
  return (
    <SwitchRow
      label="Animated background"
      description="The new-chat screen's light drifts and its fragments float. Turn this off to hold it still."
      on={on}
      onToggle={() => setBackgroundMotion(!on)}
    />
  );
}

/** Shared modal frame: backdrop, focus trap, Esc to close, return focus on unmount. */
export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** true: a little wider than a form; "full": room for two columns side by side. */
  wide?: boolean | "full";
}) {
  const ref = useRef<HTMLDivElement>(null);
  // the parent passes a fresh closure each render; the effect below must run once, not re-steal focus
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    node?.querySelector<HTMLElement>("input:not([disabled]), button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !node) return;
      const focusable = node.querySelectorAll<HTMLElement>("button, input:not([disabled]), a[href], select, textarea");
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus?.();
    };
  }, []);

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-ink/45 px-4 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`animate-pop-in max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-2xl border border-line-strong bg-surface p-6 text-fg shadow-pop ${wide === "full" ? "max-w-6xl" : wide ? "max-w-lg" : "max-w-md"}`}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas">
              <BrandMark size={18} />
            </span>
            <h2 className="font-display text-base font-semibold">{title}</h2>
          </div>
          <button onClick={onClose} className="icon-btn" aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const { mode, token, setToken, account, username, roles, signOut, signOutEverywhere, changePassword } = useAuth();
  const [draft, setDraft] = useState(token);
  const apiBase = import.meta.env.VITE_API_BASE_URL || `This page's own address (proxied to ${PRODUCT})`;

  if (mode === "local") {
    return (
      <Modal title="Account" onClose={onClose}>
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-line bg-canvas p-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-fg text-sm font-semibold text-canvas">
            {initials(account)}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{account}</div>
            <div className="truncate text-xs text-muted">{[username, roles?.map(roleLabel).join(", ")].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        {changePassword && (
          <section aria-labelledby="change-password-heading" className="mb-5 rounded-xl border border-line bg-canvas p-3">
            <h3 id="change-password-heading" className="mb-3 text-sm font-medium">
              Change password
            </h3>
            <ChangePasswordForm onChange={changePassword} idPrefix="settings" />
            <p className="mt-3 text-xs text-muted">Changing it signs you out everywhere else.</p>
          </section>
        )}
        <NotifyToggle />
        <MotionToggle />
        <TimeOfDayToggle />
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onClose} className="btn btn-ghost me-auto">
            Close
          </button>
          {signOutEverywhere && (
            <button onClick={signOutEverywhere} className="btn btn-ghost">
              Sign out everywhere
            </button>
          )}
          <button onClick={signOut} className="btn btn-primary">
            <Icon name="logout" />
            Sign out
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Connection settings" onClose={onClose}>
      <p className="mb-5 text-[13px] leading-relaxed text-muted">
        Dev-only auth: a shared static Bearer token, as described in this repo's README ("Auth") and the engine's <code className="font-mono">docs/api.md</code>. Not for
        production; pairs with an API server started with <code className="font-mono">SCOTRI_AUTH_MODE=dev</code>.
      </p>

      <label htmlFor="api-base" className="eyebrow mb-1.5 block">
        API base URL
      </label>
      <input id="api-base" disabled value={apiBase} className="field mb-1.5 font-mono text-[13px] opacity-70" />
      <p className="mb-4 text-xs text-muted">Set via VITE_API_BASE_URL in .env.local; restart the dev server after changing it (a production build needs a rebuild).</p>

      <label htmlFor="dev-token" className="eyebrow mb-1.5 block">
        SCOTRI_DEV_AUTH_TOKEN
      </label>
      <input
        id="dev-token"
        type="password"
        autoComplete="off"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            setToken(draft.trim());
            onClose();
          }
        }}
        placeholder="Paste the shared dev token"
        className="field mb-6 font-mono text-[13px]"
      />

      <NotifyToggle />
      <MotionToggle />
      <TimeOfDayToggle />
      <div className="flex justify-end gap-2">
        {token && (
          <button onClick={signOut} className="btn btn-ghost me-auto">
            <Icon name="logout" />
            Sign out
          </button>
        )}
        <button onClick={onClose} className="btn btn-ghost">
          Cancel
        </button>
        <button
          onClick={() => {
            setToken(draft.trim());
            onClose();
          }}
          className="btn btn-primary"
        >
          Save
        </button>
      </div>
    </Modal>
  );
}
