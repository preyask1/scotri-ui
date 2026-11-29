// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/**
 * Jira keys in a message, the way Scotri's server finds them (services/domain/engagement_prefetch.py
 * extract_ticket_keys): a bare `PROJ-2085` or one inside a browse URL, first-seen order, at most three,
 * skipping key-shaped tokens that aren't tickets (UTF-8, SHA-256, ...). The server reads each from
 * Jira before the run starts; this only lets the composer say so. A deployment that limits Jira
 * projects (SCOTRI_JIRA_PROJECTS) may skip some keys shown here.
 */
const KEY = /\b([A-Z][A-Z0-9]{1,9})-(\d{1,7})\b/g;
const NOT_TICKETS = new Set([
  "UTF", "SHA", "ISO", "RFC", "TLS", "SSL", "HTTP", "AES", "RSA", "MD", "CVE", "COVID", "GPT",
  "X", "UTC", "GMT", "TCP", "UDP", "IPV", "PEP", "ECMA",
]);
export const MAX_TICKETS = 3;

/** `max` defaults to the server's cap; pass Infinity for every key in the text. */
export function ticketKeys(text: string, max = MAX_TICKETS): string[] {
  const keys: string[] = [];
  for (const m of text.matchAll(KEY)) {
    if (NOT_TICKETS.has(m[1])) continue;
    const key = `${m[1]}-${m[2]}`;
    if (!keys.includes(key)) keys.push(key);
    if (keys.length >= max) break;
  }
  return keys;
}
