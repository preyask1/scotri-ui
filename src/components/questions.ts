// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { createContext } from "react";
import type { ResultQuestion } from "../api/types";

/**
 * Clarifying questions the agent writes as ```scotri-question fences (Scotri docs/api.md, "Questions
 * in a result"). Parsed here with the server's own rules (services/domain/questions.py), so the
 * cards drawn in place match the `questions` field exactly, including for turns loaded from history.
 */
const MAX_QUESTIONS = 3;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 4;
const MAX_QUESTION_CHARS = 300;
const MAX_LABEL_CHARS = 80;
const MAX_DESCRIPTION_CHARS = 200;

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*scotri-question\b[^\n]*\n([\s\S]*?)^ {0,3}\1[`~]*[ \t]*$/gm;

function clean(value: unknown, limit: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.split(/\s+/).filter(Boolean).join(" ");
  return text.length > 0 && text.length <= limit ? text : null;
}

/** One block's JSON as a question, or null when it isn't a valid one. */
export function parseQuestion(source: string): ResultQuestion | null {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const raw = data as Record<string, unknown>;
  const question = clean(raw.question, MAX_QUESTION_CHARS);
  const rawOptions = raw.options;
  if (!question || !Array.isArray(rawOptions) || rawOptions.length < MIN_OPTIONS || rawOptions.length > MAX_OPTIONS) {
    return null;
  }
  const options: ResultQuestion["options"] = [];
  const seen = new Set<string>();
  for (const item of rawOptions) {
    const option = typeof item === "string" ? { label: item } : item;
    if (!option || typeof option !== "object" || Array.isArray(option)) return null;
    const { label: rawLabel, description: rawDescription } = option as Record<string, unknown>;
    const label = clean(rawLabel, MAX_LABEL_CHARS);
    if (!label || seen.has(label.toLowerCase())) return null;
    seen.add(label.toLowerCase());
    options.push({ label, description: rawDescription ? clean(rawDescription, MAX_DESCRIPTION_CHARS) : null });
  }
  return { question, options, other: typeof raw.other === "boolean" ? raw.other : true };
}

/** Every valid question in a result, in order. */
export function extractQuestions(text: string | null | undefined): ResultQuestion[] {
  if (!text) return [];
  const out: ResultQuestion[] = [];
  for (const match of text.matchAll(FENCE)) {
    const parsed = parseQuestion(match[2]);
    if (parsed) out.push(parsed);
    if (out.length >= MAX_QUESTIONS) break;
  }
  return out;
}

/** What the user picked for one question: an option's label, or Other with their text. */
export interface Answer {
  choice: string | null;
  other: boolean;
  text: string;
}

export const EMPTY_ANSWER: Answer = { choice: null, other: false, text: "" };

/**
 * Answers for the questions of one reply, owned by its TurnView. Only the latest completed chat
 * reply is answerable; older cards show what was asked, read-only.
 */
interface QuestionsContextValue {
  answerable: boolean;
  answers: Record<string, Answer>;
  setAnswer: (question: string, answer: Answer) => void;
}

export const QuestionsContext = createContext<QuestionsContextValue | null>(null);

export function isAnswered(answer: Answer | undefined): boolean {
  return Boolean(answer && (answer.other ? answer.text.trim() : answer.choice));
}

/** The follow-up message: one `<question>: <answer>` line per question (docs/api.md). */
export function formatAnswers(questions: ResultQuestion[], answers: Record<string, Answer>): string {
  return questions
    .map((q) => {
      const a = answers[q.question];
      const value = a?.other ? `Other — ${a.text.trim()}` : (a?.choice ?? "");
      return `${q.question}: ${value}`;
    })
    .join("\n");
}
