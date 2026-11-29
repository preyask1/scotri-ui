// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useMemo, useState } from "react";

const KEY = "scotri.hiddenAt";
const MAX_HIDDEN = 1000;

/** id → when (ms, browser clock) the user removed it. */
type HiddenAt = Readonly<Record<string, number>>;

function load(): HiddenAt {
  const out: Record<string, number> = {};
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [id, at] of Object.entries(parsed)) if (typeof at === "number") out[id] = at;
    }
  } catch {
    // storage blocked or unreadable: start empty
  }
  return out;
}

/** The newest `max` entries by removal time. */
function newest(map: HiddenAt, max: number): HiddenAt {
  const entries = Object.entries(map);
  if (entries.length <= max) return map;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, max));
}

/**
 * Conversations the user removed from the sidebar, each with the time it was removed, so a
 * run the server reports as newer than the removal can bring the conversation back. Ids and times only.
 */
export function useHiddenIds(max = MAX_HIDDEN) {
  const [map, setMap] = useState<HiddenAt>(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(map));
    } catch {
      // storage unavailable: the set just won't survive a reload
    }
  }, [map]);

  const ids = useMemo<ReadonlySet<string>>(() => new Set(Object.keys(map)), [map]);

  const addAll = useCallback(
    (added: Iterable<string>) =>
      setMap((prev) => {
        const now = Date.now();
        const next: Record<string, number> = { ...prev };
        let any = false;
        for (const id of added) {
          if (next[id] === now) continue;
          next[id] = now;
          any = true;
        }
        return any ? newest(next, max) : prev;
      }),
    [max],
  );

  const removeAll = useCallback(
    (removed: Iterable<string>) =>
      setMap((prev) => {
        const next = { ...prev };
        let any = false;
        for (const id of removed) {
          if (id in next) {
            delete next[id];
            any = true;
          }
        }
        return any ? next : prev;
      }),
    [],
  );

  return { ids, map, addAll, removeAll };
}
