// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { SweepRun } from "./api/types";

/** "Today", "Yesterday" or the date: the list is grouped by the day the sweep ran. */
function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** Runs grouped by day, newest first. */
export function groupByDay(runs: SweepRun[], now = new Date()): { day: string; runs: SweepRun[] }[] {
  const groups: { day: string; runs: SweepRun[] }[] = [];
  const time = (r: SweepRun) => Date.parse(r.created_at) || 0;
  for (const run of [...runs].sort((a, b) => time(b) - time(a))) {
    const day = dayLabel(run.created_at, now);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.runs.push(run);
    else groups.push({ day, runs: [run] });
  }
  return groups;
}
