// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../auth/AuthContext";
import { initials } from "../initials";
import { primaryRole, roleLabel } from "../auth/roles";
import { Icon } from "./ui";

function MenuItem({ icon, onClick, children }: { icon: "settings" | "logout" | "shield"; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors hover:bg-fg/[0.06]">
      <Icon name={icon} className="h-4 w-4 text-muted" />
      {children}
    </button>
  );
}

/**
 * The sidebar's account menu under local sign-in: who is signed in (name, role badge), Change password,
 * Sign out and Sign out everywhere. It opens above the button in a portal, so the sidebar rail doesn't clip it.
 * `children` is the button's own face (the avatar, with or without the name).
 */
export function AccountMenu({ onOpenSettings, className, children }: { onOpenSettings: () => void; className?: string; children: ReactNode }) {
  const { account, username, roles, signOut, signOutEverywhere } = useAuth();
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = pos !== null;
  const role = primaryRole(roles);

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        button.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menu.current?.contains(target) && !button.current?.contains(target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", close);
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const toggle = () => {
    if (open) return setPos(null);
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 232)), bottom: window.innerHeight - r.top + 6 });
  };
  const run = (action: () => void) => () => {
    setPos(null);
    action();
  };

  return (
    <>
      <button ref={button} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" className={className}>
        {children}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label="Account"
            style={{ left: pos.left, bottom: pos.bottom }}
            className="animate-pop-in fixed z-50 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-pop"
          >
            <div className="flex items-center gap-2.5 px-2.5 py-2">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg text-xs font-semibold text-canvas">{initials(account)}</span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium">{account}</div>
                {username && <div className="truncate text-[11px] text-muted">{username}</div>}
                {role && <span className="mt-0.5 inline-block rounded-full border border-line px-2 text-[10px] font-medium uppercase tracking-wide text-muted">{roleLabel(role)}</span>}
              </div>
            </div>
            <div className="my-1 border-t border-line" />
            <MenuItem icon="settings" onClick={run(onOpenSettings)}>
              Settings
            </MenuItem>
            <MenuItem icon="shield" onClick={run(onOpenSettings)}>
              Change password
            </MenuItem>
            <div className="my-1 border-t border-line" />
            <MenuItem icon="logout" onClick={run(signOut)}>
              Sign out
            </MenuItem>
            {signOutEverywhere && (
              <MenuItem icon="logout" onClick={run(signOutEverywhere)}>
                Sign out everywhere
              </MenuItem>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
