// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { PRODUCT } from "./brand";
// Saved prompt templates: a prompt someone sends every week, kept with
// `{placeholders}` to fill in. Version 1 lives in this browser only, under a `scotri.` key, so a sign-out
// wipes it with the rest (a prompt can name what someone is investigating); export and import move a
// set between browsers.

export const TEMPLATES_KEY = "scotri.templates";
export const MAX_TEMPLATES = 50;
export const TEMPLATE_NAME_MAX = 60;
export const TEMPLATE_TEXT_MAX = 8000;
/** An import file bigger than this is refused before it is read. */
export const IMPORT_MAX_BYTES = 256 * 1024;

export interface Template {
  id: string;
  name: string;
  text: string;
  /** ISO time it was saved or last changed. */
  updatedAt: string;
}

/**
 * `{region}`, `{ticket key}`, `{from-date}`: a letter, then up to 39 letters, digits, spaces, `_` or `-`.
 * JSON (`{"a": 1}`) and code (`{ x }`, `{0}`) don't match.
 */
const PLACEHOLDER = /\{([A-Za-z][\w -]{0,38}[\w-]|[A-Za-z])\}/g;

/** Each placeholder's name, once, in the order they first appear. */
export function placeholderNames(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(PLACEHOLDER), (m) => m[1]))];
}

/**
 * The [start, end) of the first placeholder at or after `from`, wrapping round to the first one in the
 * text; null when there is none left to fill.
 */
export function findPlaceholder(text: string, from = 0): [number, number] | null {
  const all = Array.from(text.matchAll(PLACEHOLDER), (m) => [m.index, m.index + m[0].length] as [number, number]);
  return all.find(([start]) => start >= from) ?? all[0] ?? null;
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, TEMPLATE_NAME_MAX);

/** A name to offer when saving: the prompt's first words. */
export function suggestName(text: string): string {
  const words = text.replace(/[#*_`>|]+/g, " ").trim().split(/\s+/).filter(Boolean);
  let name = "";
  for (const w of words) {
    if ((name + " " + w).trim().length > 40) break;
    name = (name + " " + w).trim();
  }
  return name || words.join(" ").slice(0, 40);
}

/** The template with its name and text tidied, or null when either is empty or the text is too long. */
export function makeTemplate(name: string, text: string, id: string, now: Date): Template | null {
  const n = cleanName(name);
  const t = text.trim();
  if (!n || !t || t.length > TEMPLATE_TEXT_MAX) return null;
  return { id, name: n, text: t, updatedAt: now.toISOString() };
}

function isTemplate(v: unknown): v is Template {
  if (typeof v !== "object" || v === null) return false;
  const t = v as Record<string, unknown>;
  return (
    typeof t.id === "string" && t.id.length > 0 && t.id.length <= 100 &&
    typeof t.name === "string" && cleanName(t.name).length > 0 &&
    typeof t.text === "string" && t.text.trim().length > 0 && t.text.length <= TEMPLATE_TEXT_MAX &&
    typeof t.updatedAt === "string"
  );
}

/** What is stored, keeping only well-formed templates (first copy of an id wins), at most MAX_TEMPLATES. */
export function parseTemplates(raw: string | null): Template[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { templates?: unknown } | null)?.templates;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: Template[] = [];
  for (const v of list) {
    if (!isTemplate(v) || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push({ id: v.id, name: cleanName(v.name), text: v.text.trim(), updatedAt: v.updatedAt });
    if (out.length >= MAX_TEMPLATES) break;
  }
  return out;
}

/** The export file's content: versioned, so a later format can still read it. */
export function exportTemplates(templates: Template[], now: Date): string {
  return JSON.stringify({ kind: "scotri-templates", version: 1, exported_at: now.toISOString(), templates }, null, 2);
}

export interface ImportResult {
  templates: Template[];
  added: number;
  replaced: number;
  /** Left out: malformed, or past MAX_TEMPLATES. */
  skipped: number;
  error?: string;
}

/**
 * Merges an export file into `existing`. A template with the same name (any case) is replaced in place,
 * keeping its position; new ones go at the end while there is room.
 */
export function importTemplates(raw: string, existing: Template[], newId: () => string): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { templates: existing, added: 0, replaced: 0, skipped: 0, error: `That file isn't a ${PRODUCT} templates export.` };
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { kind?: unknown; templates?: unknown } | null)?.templates;
  if (!Array.isArray(list)) {
    return { templates: existing, added: 0, replaced: 0, skipped: 0, error: `That file isn't a ${PRODUCT} templates export.` };
  }
  const out = [...existing];
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  for (const v of list) {
    if (!isTemplate(v)) {
      skipped++;
      continue;
    }
    const name = cleanName(v.name);
    const at = out.findIndex((t) => t.name.toLowerCase() === name.toLowerCase());
    const template = { id: at >= 0 ? out[at].id : newId(), name, text: v.text.trim(), updatedAt: v.updatedAt };
    if (at >= 0) {
      out[at] = template;
      replaced++;
    } else if (out.length < MAX_TEMPLATES) {
      out.push(template);
      added++;
    } else {
      skipped++;
    }
  }
  return { templates: out, added, replaced, skipped };
}

/** Templates for the `/` menu: name starts first, then name or text contains, each in saved order. */
export function matchTemplates(templates: Template[], query: string, limit = 6): Template[] {
  const q = query.trim().toLowerCase();
  if (!q) return templates.slice(0, limit);
  const starts = templates.filter((t) => t.name.toLowerCase().startsWith(q));
  const contains = templates.filter(
    (t) => !starts.includes(t) && (t.name.toLowerCase().includes(q) || t.text.toLowerCase().includes(q)),
  );
  return [...starts, ...contains].slice(0, limit);
}

/** The `/` menu's query when the whole draft is a slash and a few characters, else null. */
export function slashQuery(draft: string): string | null {
  const m = /^\/([^\n/]{0,40})$/.exec(draft);
  return m ? m[1] : null;
}
