// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { createContext, useCallback, useEffect, useState } from "react";
import { readStorage, writeStorage } from "./safeStorage";
import { localDataWiped } from "./auth/localData";
import { MAX_TEMPLATES, TEMPLATES_KEY, importTemplates, makeTemplate, parseTemplates } from "./templates";
import type { ImportResult, Template } from "./templates";

/** The saved templates and what can be done with them. Kept in this browser (see templates.ts). */
export function useTemplatesStore() {
  const [templates, setTemplates] = useState<Template[]>(() => parseTemplates(readStorage("local", TEMPLATES_KEY)));

  useEffect(() => {
    // after a sign-out, a late save must not put the old account's templates back
    if (!localDataWiped()) writeStorage("local", TEMPLATES_KEY, JSON.stringify(templates));
  }, [templates]);

  /**
   * Saves a new template, or replaces the one with the same name (any case). Returns an error to show,
   * or null once saved.
   */
  const save = useCallback(
    (name: string, text: string): string | null => {
      const existing = templates.find((t) => t.name.toLowerCase() === name.trim().replace(/\s+/g, " ").toLowerCase());
      const template = makeTemplate(name, text, existing?.id ?? crypto.randomUUID(), new Date());
      if (!template) return "Give the template a name and some text (up to 8,000 characters).";
      if (!existing && templates.length >= MAX_TEMPLATES) return `You can keep up to ${MAX_TEMPLATES} templates. Delete one first.`;
      setTemplates((prev) => (existing ? prev.map((t) => (t.id === existing.id ? template : t)) : [...prev, template]));
      return null;
    },
    [templates],
  );

  /** Changes a template's name and text; an error to show, or null. */
  const update = useCallback(
    (id: string, name: string, text: string): string | null => {
      const template = makeTemplate(name, text, id, new Date());
      if (!template) return "Give the template a name and some text (up to 8,000 characters).";
      const clash = templates.find((t) => t.id !== id && t.name.toLowerCase() === template.name.toLowerCase());
      if (clash) return `Another template is already called "${clash.name}".`;
      setTemplates((prev) => prev.map((t) => (t.id === id ? template : t)));
      return null;
    },
    [templates],
  );

  const remove = useCallback((id: string) => setTemplates((prev) => prev.filter((t) => t.id !== id)), []);

  const importFile = useCallback(
    (raw: string): ImportResult => {
      const result = importTemplates(raw, templates, () => crypto.randomUUID());
      if (!result.error) setTemplates(result.templates);
      return result;
    },
    [templates],
  );

  return { templates, save, update, remove, importFile };
}

type TemplatesStore = ReturnType<typeof useTemplatesStore>;

export interface TemplatesContextValue extends TemplatesStore {
  /** Opens the save dialog with this text (a sent message, or the draft). */
  requestSave: (text: string) => void;
  /** Opens the dialog that lists, edits, exports and imports templates. */
  openManager: () => void;
}

export const TemplatesContext = createContext<TemplatesContextValue | null>(null);
