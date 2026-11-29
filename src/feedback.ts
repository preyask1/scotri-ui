// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Feedback, FeedbackCategory, FeedbackStatus } from "./api/types";

export const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  answer: "About an answer",
  bug: "Something is broken",
  idea: "An idea",
  access: "Access",
  other: "Something else",
};

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as FeedbackCategory[];

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: "New",
  acknowledged: "Acknowledged",
  in_progress: "In progress",
  resolved: "Resolved",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

/** Statuses a handler may set. Withdrawn belongs to the sender alone. */
export const HANDLER_STATUSES: FeedbackStatus[] = ["new", "acknowledged", "in_progress", "resolved", "declined"];

export const STATUSES = Object.keys(STATUS_LABELS) as FeedbackStatus[];

/** New and in-progress items need attention, resolved is done, declined and withdrawn are muted. */
export function statusTone(status: FeedbackStatus): "attention" | "done" | "muted" {
  if (status === "resolved") return "done";
  if (status === "declined" || status === "withdrawn") return "muted";
  return "attention";
}

export const TITLE_MAX = 120;
export const BODY_MAX = 4000;
export const RESPONSE_MAX = 2000;
export const NOTE_MAX = 500;

/* ---- "seen": the last updated_at of each item this person opened, per browser ---- */
// Only ids and timestamps live here, never any feedback text.
const SEEN_KEY = "scotri.feedbackSeen";

export function readSeen(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markSeen(item: Pick<Feedback, "feedback_id" | "updated_at">): void {
  try {
    const seen = readSeen();
    seen[item.feedback_id] = item.updated_at;
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // storage unavailable: the marker just stays on
  }
}

/** A reply the sender hasn't opened since it last changed. Only ever for the sender's own item. */
export function hasUnseenReply(item: Feedback, mySubject: string | undefined, seen: Record<string, string>): boolean {
  return Boolean(mySubject) && item.subject === mySubject && item.response.trim() !== "" && seen[item.feedback_id] !== item.updated_at;
}

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
