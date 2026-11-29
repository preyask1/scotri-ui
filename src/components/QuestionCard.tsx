// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useContext } from "react";
import type { ResultQuestion } from "../api/types";
import { EMPTY_ANSWER, QuestionsContext, type Answer } from "./questions";

const choiceClass = (active: boolean) =>
  `w-full rounded-md border px-3 py-2 text-left transition-colors disabled:cursor-default ${
    active
      ? "border-fg/60 bg-fg/[0.08] text-fg"
      : "border-line-strong enabled:hover:bg-fg/[0.06]"
  }`;

/** One ```scotri-question block: the question, a choice per option, and Other with a text box. */
export function QuestionCard({ question }: { question: ResultQuestion }) {
  const ctx = useContext(QuestionsContext);
  const answerable = Boolean(ctx?.answerable);
  const answer = ctx?.answers[question.question] ?? EMPTY_ANSWER;
  const set = (next: Answer) => ctx?.setAnswer(question.question, next);

  return (
    <fieldset
      className="not-prose my-4 rounded-xl border border-line bg-canvas/50 p-4 text-sm"
      disabled={!answerable}
    >
      <legend className="px-1 font-medium text-fg">{question.question}</legend>
      <div role="radiogroup" aria-label={question.question} className="mt-1 space-y-1.5">
        {question.options.map((option) => {
          const active = !answer.other && answer.choice === option.label;
          return (
            <button
              key={option.label}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ choice: option.label, other: false, text: answer.text })}
              className={choiceClass(active)}
            >
              <span className="block">{option.label}</span>
              {option.description && (
                <span className="block text-xs text-muted">{option.description}</span>
              )}
            </button>
          );
        })}
        {question.other && (
          <div className={choiceClass(answer.other)}>
            <button
              type="button"
              role="radio"
              aria-checked={answer.other}
              onClick={() => set({ choice: null, other: true, text: answer.text })}
              className="block w-full text-left disabled:cursor-default"
            >
              Other
            </button>
            {answer.other && (
              <input
                type="text"
                value={answer.text}
                onChange={(e) => set({ choice: null, other: true, text: e.target.value })}
                placeholder="Type your answer"
                maxLength={500}
                autoFocus
                className="field mt-2"
              />
            )}
          </div>
        )}
      </div>
    </fieldset>
  );
}
