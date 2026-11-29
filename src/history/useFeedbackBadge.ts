// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import { listFeedback } from "../api/scotriClient";
import type { Capabilities, Me } from "../api/types";
import { hasUnseenReply, readSeen } from "../feedback";

const REFRESH_MS = 60000;

/**
 * The number on the Feedback link: replies you haven't opened, plus (for someone who handles
 * feedback) items still new. Quiet on any failure. Reloads on an interval and when you move between
 * pages, which is when opening an item may have cleared one.
 */
export function useFeedbackBadge(token: string, caps: Capabilities, me: Me | null, page: string | null): number {
  const [count, setCount] = useState(0);
  const enabled = Boolean(token.trim() && caps.feedback && me);

  useEffect(() => {
    if (!token.trim() || !caps.feedback || !me) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const mine = await listFeedback(token, { scope: "mine", limit: 100 });
        const seen = readSeen();
        let n = mine.items.filter((i) => hasUnseenReply(i, me.subject, seen)).length;
        if (caps.feedback_triage && caps.feedback_all) {
          const all = await listFeedback(token, { scope: "all", limit: 1 });
          n += all.summary.by_status.new ?? 0;
        }
        if (!cancelled) setCount(n);
      } catch {
        // leave the last number: a badge should never turn into an error
      }
      if (!cancelled) timer = setTimeout(load, REFRESH_MS);
    };
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, caps.feedback, caps.feedback_all, caps.feedback_triage, me, page]);

  return enabled ? count : 0;
}
