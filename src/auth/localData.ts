// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// What this app keeps in the browser for the signed-in person: conversation history, pinned and unread
// ids, preferences and the API token. All of it sits under "scotri." keys, so a sign-out can wipe it and
// leave nothing for the next person on a shared browser. Scotri's admin panel is a separate page with its
// own storage and its own sign-out; this app neither writes nor clears its keys.

let wiped = false;

const ownKey = (key: string) => key.startsWith("scotri.");

function clearStore(store: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (key !== null && ownKey(key)) keys.push(key);
  }
  for (const key of keys) store.removeItem(key);
}

/** Removes every key this app owns from localStorage and sessionStorage, and stops later saves. */
export function wipeLocalData() {
  wiped = true;
  for (const area of ["local", "session"] as const) {
    try {
      // even reading localStorage throws where storage is blocked
      clearStore(area === "local" ? localStorage : sessionStorage);
    } catch {
      // storage unavailable: nothing was kept there either
    }
  }
}

/** True once this page has signed out: a pending save must not write the old account's data back. */
export function localDataWiped(): boolean {
  return wiped;
}
