// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { ticketKeys } from "./ticketKeys";
import { PRODUCT } from "./brand";

/**
 * "Start fresh" and "Test run" on a new conversation (POST /v1/chat `recall_exclude` and `evaluation`).
 * Start fresh names tickets whose earlier learnings and past engagements the run
 * must not read; a test run's own learning is kept but held out of the team list and everyone's recall.
 */

/** The server's cap on `recall_exclude` (services/domain/engagement.py MAX_RECALL_EXCLUDE). */
const MAX_RECALL_EXCLUDE = 10;

/** What the composer sends for a new conversation; both are omitted from the body when unset. */
export interface FreshOptions {
  evaluation?: boolean;
  recallExclude?: string[];
}

export const TEST_RUN_NOTICE =
  "Test run: the learning from this run is kept for you, but stays out of the team-wide list and everyone's recall.";

export const startFreshNotice = (): string =>
  `${PRODUCT} won't read earlier learnings or past runs on these tickets. First message only: a follow-up already has the earlier turns.`;

/** The ticket keys in a prompt, to pre-fill Start fresh with: every key the text names, up to the server's cap. */
export function keysFromPrompt(prompt: string): string[] {
  return ticketKeys(prompt, MAX_RECALL_EXCLUDE);
}

/**
 * The Start fresh keys the message itself doesn't name. Start fresh only leaves history out; the agent
 * works on what the message says, so a key named only in the field is never investigated.
 */
export function keysMissingFromPrompt(keys: string[], prompt: string): string[] {
  // "proj-7128" in the message still names the ticket for the agent
  const named = new Set(ticketKeys(prompt.toUpperCase(), Infinity));
  return keys.filter((k) => !named.has(k.toUpperCase()));
}

/**
 * The keys typed into the Start fresh field: split on commas and whitespace, upper-cased, duplicates
 * dropped. Nothing else is checked here: the server checks each key and answers a malformed one with a
 * 422, whose message the page shows as it is.
 */
export function parseRecallKeys(text: string): string[] {
  const keys: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const key = part.trim().toUpperCase();
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}
