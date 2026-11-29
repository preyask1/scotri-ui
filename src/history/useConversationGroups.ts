// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useState } from "react";
import { readStorage, writeStorage } from "../safeStorage";

const KEY = "scotri.groups";
export const GROUP_NAME_MAX = 40;
const MAX_GROUPS = 30;

export interface ConversationGroup {
  id: string;
  name: string;
}

/** The group list in the order shown, and which group each conversation is in (a conversation is in at most one). */
interface GroupsState {
  groups: ConversationGroup[];
  members: Record<string, string>;
}

const EMPTY: GroupsState = { groups: [], members: {} };

function load(): GroupsState {
  const raw = readStorage("local", KEY);
  if (!raw) return EMPTY;
  try {
    const parsed = JSON.parse(raw) as Partial<GroupsState> | null;
    const groups = (Array.isArray(parsed?.groups) ? parsed.groups : []).filter(
      (g): g is ConversationGroup => typeof g?.id === "string" && typeof g.name === "string",
    );
    const known = new Set(groups.map((g) => g.id));
    const members: Record<string, string> = {};
    if (parsed?.members && typeof parsed.members === "object") {
      for (const [id, gid] of Object.entries(parsed.members)) if (typeof gid === "string" && known.has(gid)) members[id] = gid;
    }
    return { groups, members };
  } catch {
    return EMPTY;
  }
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, GROUP_NAME_MAX);

/**
 * Sidebar groups the user made for their conversations. Names and conversation ids only, never content,
 * kept in this browser under one key (so sign-out wipes it with the rest).
 */
export function useConversationGroups() {
  const [state, setState] = useState<GroupsState>(load);

  useEffect(() => {
    writeStorage("local", KEY, JSON.stringify(state));
  }, [state]);

  /** Makes a group (reusing one with the same name) and returns its id, or null for an empty name. */
  const create = useCallback(
    (rawName: string, conversationId?: string): string | null => {
      const name = cleanName(rawName);
      if (!name) return null;
      const existing = state.groups.find((g) => g.name.toLowerCase() === name.toLowerCase());
      const id = existing?.id ?? crypto.randomUUID();
      if (!existing && state.groups.length >= MAX_GROUPS) return null;
      setState((prev) => {
        const found = prev.groups.find((g) => g.id === id);
        return {
          groups: found ? prev.groups : [...prev.groups, { id, name }],
          members: conversationId ? { ...prev.members, [conversationId]: id } : prev.members,
        };
      });
      return id;
    },
    [state.groups],
  );

  const rename = useCallback((groupId: string, rawName: string) => {
    const name = cleanName(rawName);
    if (!name) return;
    setState((prev) => ({ ...prev, groups: prev.groups.map((g) => (g.id === groupId ? { ...g, name } : g)) }));
  }, []);

  /** Deleting a group never deletes conversations: they go back to the date sections. */
  const remove = useCallback((groupId: string) => {
    setState((prev) => ({
      groups: prev.groups.filter((g) => g.id !== groupId),
      members: Object.fromEntries(Object.entries(prev.members).filter(([, gid]) => gid !== groupId)),
    }));
  }, []);

  /** Puts a conversation in a group, or takes it out with `null`. */
  const assign = useCallback((conversationId: string, groupId: string | null) => {
    setState((prev) => {
      if ((prev.members[conversationId] ?? null) === groupId) return prev;
      const members = { ...prev.members };
      if (groupId === null) delete members[conversationId];
      else if (prev.groups.some((g) => g.id === groupId)) members[conversationId] = groupId;
      else return prev;
      return { ...prev, members };
    });
  }, []);

  /** Forget conversations that were removed from history. */
  const forget = useCallback((conversationIds: Iterable<string>) => {
    setState((prev) => {
      const members = { ...prev.members };
      let any = false;
      for (const id of conversationIds) {
        if (id in members) {
          delete members[id];
          any = true;
        }
      }
      return any ? { ...prev, members } : prev;
    });
  }, []);

  return { groups: state.groups, members: state.members, create, rename, remove, assign, forget };
}

export type ConversationGroups = ReturnType<typeof useConversationGroups>;
