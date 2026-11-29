// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { LOGO_URL, PRODUCT } from "./brand";
/** Browser notifications for "your answer is ready". Opt-in, and only while the tab isn't in front. */
const KEY = "scotri.notify";

export const notificationsSupported = () => typeof Notification !== "undefined";

export function notificationsEnabled(): boolean {
  try {
    return notificationsSupported() && localStorage.getItem(KEY) === "1" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

/** Turns notifications on (asking the browser's permission the first time) or off. Resolves to the resulting state. */
export async function setNotificationsEnabled(on: boolean): Promise<{ enabled: boolean; denied: boolean }> {
  if (!notificationsSupported()) return { enabled: false, denied: false };
  if (!on) {
    try {
      localStorage.setItem(KEY, "0");
    } catch {
      // ignore
    }
    return { enabled: false, denied: false };
  }
  const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  const enabled = permission === "granted";
  try {
    localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
  return { enabled, denied: permission === "denied" };
}

// Generic on purpose: a lock screen must not show a title derived from the user's prompt.
export function notifyAnswer(succeeded: boolean, onClick: () => void): void {
  if (!notificationsEnabled()) return;
  try {
    const title = succeeded ? `Your ${PRODUCT} answer is ready` : `${PRODUCT} couldn't finish that`;
    const n = new Notification(title, { body: `Open ${PRODUCT} to see it`, tag: "scotri-answer", icon: LOGO_URL ?? "/favicon.svg" });
    n.onclick = () => {
      window.focus();
      onClick();
      n.close();
    };
  } catch {
    // some browsers only allow notifications from a service worker: nothing to do
  }
}
