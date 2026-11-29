// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ContextCategory, ContextUsage } from "./api/types";

const KINDS: ReadonlySet<string> = new Set(["used", "buffer", "free"]);

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

/**
 * A `context` event's data, a job's `context` or a snapshot's, read defensively: null when it isn't one
 * (null until the first model response, older servers). A malformed category is dropped, not fatal.
 */
export function parseContext(raw: unknown): ContextUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.tokens !== "number" || typeof r.max_tokens !== "number" || r.max_tokens <= 0) return null;
  const categories: ContextCategory[] = [];
  if (Array.isArray(r.categories)) {
    for (const item of r.categories) {
      if (!item || typeof item !== "object") continue;
      const { name, tokens, kind } = item as Record<string, unknown>;
      if (typeof name !== "string" || !name) continue;
      categories.push({ name, tokens: count(tokens), kind: typeof kind === "string" && KINDS.has(kind) ? (kind as ContextCategory["kind"]) : "used" });
    }
  }
  const memory_files = Array.isArray(r.memory_files)
    ? r.memory_files.flatMap((f) => {
        if (!f || typeof f !== "object") return [];
        const { name, type, tokens } = f as Record<string, unknown>;
        return typeof name === "string" && name ? [{ name, type: typeof type === "string" ? type : "", tokens: count(tokens) }] : [];
      })
    : undefined;
  return {
    tokens: r.tokens,
    max_tokens: r.max_tokens,
    percent: typeof r.percent === "number" && Number.isFinite(r.percent) ? r.percent : (r.tokens / r.max_tokens) * 100,
    categories,
    ...(memory_files?.length ? { memory_files } : {}),
  };
}

/** 950 → "950", 61_000 → "61.0k", 1_200_000 → "1.2M". */
export function formatTokens(n: number): string {
  if (n >= 999_950) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** "25%", "2.4%": one decimal under 10%, none above. */
export function formatPercent(p: number): string {
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

/** A category's share of the whole window, in percent. */
export const shareOf = (tokens: number, max: number): number => (max > 0 ? (tokens / max) * 100 : 0);

/** The bar turns amber from 70% and red from 85%. */
export function contextTone(percent: number): "ok" | "warn" | "bad" {
  return percent >= 85 ? "bad" : percent >= 70 ? "warn" : "ok";
}

/** From here the next message starts a fresh session on the server. */
export const FRESH_SESSION_TOKENS = 150_000;
