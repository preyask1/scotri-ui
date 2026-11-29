// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Sign-in and sign-out in one tab reach every other tab of this app (plan §6, multi-tab).

type AuthMessage = "signed-in" | "signed-out";
const CHANNEL = "scotri-auth";

function open(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
}

/** Tells the other tabs. The sender does not hear itself (a BroadcastChannel never delivers to its own object). */
export function announceAuth(message: AuthMessage): void {
  const ch = open();
  if (!ch) return;
  ch.postMessage(message);
  ch.close();
}

/** Listens for the other tabs; returns the unsubscribe. */
export function listenAuth(onMessage: (message: AuthMessage) => void): () => void {
  const ch = open();
  if (!ch) return () => {};
  ch.onmessage = (e: MessageEvent) => {
    if (e.data === "signed-in" || e.data === "signed-out") onMessage(e.data);
  };
  return () => ch.close();
}
