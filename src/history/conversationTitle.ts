// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { Conversation } from "./useHistoryStore";

/**
 * What to call a conversation: the owner's rename, else the name the agent gave it after the first
 * turn, else (while that turn runs, or if it gave none) the first prompt or the ticket key.
 */
export function conversationTitle(conversation: Conversation): string {
  if (conversation.customTitle) return conversation.customTitle;
  if (conversation.title) return conversation.title;
  const first = conversation.turns[0];
  if (!first) return "New conversation";
  return first.kind === "engagement" ? `Ticket: ${first.input}` : first.input;
}
