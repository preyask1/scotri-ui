// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Browser storage that can't crash the app. Where storage is blocked (some private modes,
// strict cookie settings, sandboxed frames) even reading `localStorage` throws a SecurityError,
// and a full quota makes `setItem` throw. These helpers turn both into "nothing stored".

type StorageArea = "local" | "session";

const storeFor = (area: StorageArea): Storage => (area === "local" ? localStorage : sessionStorage);

/** The stored value, or null when there is none or storage is unavailable. */
export function readStorage(area: StorageArea, key: string): string | null {
  try {
    return storeFor(area).getItem(key);
  } catch {
    return null;
  }
}

/** False when the value couldn't be stored (storage blocked or full). */
export function writeStorage(area: StorageArea, key: string, value: string): boolean {
  try {
    storeFor(area).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(area: StorageArea, key: string): void {
  try {
    storeFor(area).removeItem(key);
  } catch {
    // storage unavailable: nothing was kept there either
  }
}
