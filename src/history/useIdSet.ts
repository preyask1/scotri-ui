// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useState } from "react";

/**
 * A set of ids kept in localStorage (pinned conversations, conversations with an unread answer). Ids only, never content.
 * With `max`, only the newest `max` ids are kept.
 */
export function useIdSet(key: string, max = Infinity) {
  const [ids, setIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? (parsed as string[]) : []);
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
    } catch {
      // storage unavailable: the set just won't survive a reload
    }
  }, [key, ids]);

  const addAll = useCallback(
    (added: Iterable<string>) =>
      setIds((prev) => {
        const fresh = [...added].filter((id) => !prev.has(id));
        if (fresh.length === 0) return prev;
        return new Set([...prev, ...fresh].slice(-max));
      }),
    [max],
  );
  const add = useCallback((id: string) => addAll([id]), [addAll]);
  const remove = useCallback(
    (id: string) =>
      setIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        return next;
      }),
    [],
  );
  const toggle = useCallback(
    (id: string) =>
      setIds((prev) => {
        const next = new Set(prev);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );

  return { ids, add, addAll, remove, toggle };
}
