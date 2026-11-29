// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { EMPTY_ANSWER, extractQuestions, formatAnswers, isAnswered, parseQuestion } from "./questions";

const block = (json: unknown, fence = "```") => `${fence}scotri-question\n${typeof json === "string" ? json : JSON.stringify(json)}\n${fence}`;
const q = (question: string, options: unknown[] = ["A", "B"], extra: object = {}) => ({ question, options, ...extra });

describe("parseQuestion", () => {
  it("accepts string and object options, trimming and collapsing whitespace", () => {
    expect(parseQuestion(JSON.stringify(q("  Which\n  env? ", ["Prod", { label: "Dev  box", description: " the   sandbox " }])))).toEqual({
      question: "Which env?",
      options: [
        { label: "Prod", description: null },
        { label: "Dev box", description: "the sandbox" },
      ],
      other: true,
    });
  });

  it("honours other: false and ignores a non-boolean", () => {
    expect(parseQuestion(JSON.stringify(q("Q", ["A", "B"], { other: false })))?.other).toBe(false);
    expect(parseQuestion(JSON.stringify(q("Q", ["A", "B"], { other: "no" })))?.other).toBe(true);
  });

  it.each([
    ["invalid JSON", "{nope"],
    ["an array", "[]"],
    ["null", "null"],
    ["no question", JSON.stringify({ options: ["A", "B"] })],
    ["a blank question", JSON.stringify(q("   "))],
    ["a question over 300 chars", JSON.stringify(q("x".repeat(301)))],
    ["fewer than 2 options", JSON.stringify(q("Q", ["A"]))],
    ["more than 4 options", JSON.stringify(q("Q", ["A", "B", "C", "D", "E"]))],
    ["options that are not a list", JSON.stringify({ question: "Q", options: "AB" })],
    ["a duplicate label, ignoring case", JSON.stringify(q("Q", ["Yes", "yes"]))],
    ["a label over 80 chars", JSON.stringify(q("Q", ["A", "x".repeat(81)]))],
    ["an option that is not a string or object", JSON.stringify(q("Q", ["A", 3]))],
    ["an option with a blank label", JSON.stringify(q("Q", ["A", { label: " " }]))],
  ])("rejects %s", (_name, source) => {
    expect(parseQuestion(source)).toBeNull();
  });

  it("drops, rather than rejects, a description that is too long", () => {
    const parsed = parseQuestion(JSON.stringify(q("Q", ["A", { label: "B", description: "x".repeat(201) }])));
    expect(parsed?.options[1]).toEqual({ label: "B", description: null });
  });

  it("accepts the limits themselves", () => {
    expect(parseQuestion(JSON.stringify(q("x".repeat(300), ["x".repeat(80), "B", "C", "D"])))).not.toBeNull();
  });
});

describe("extractQuestions", () => {
  it("returns nothing for empty input", () => {
    expect(extractQuestions(null)).toEqual([]);
    expect(extractQuestions(undefined)).toEqual([]);
    expect(extractQuestions("plain answer")).toEqual([]);
  });

  it("finds each valid block in order and skips invalid ones", () => {
    const text = `Intro\n${block(q("First?"))}\ntext\n${block("{bad")}\n${block(q("Second?"))}\n`;
    expect(extractQuestions(text).map((x) => x.question)).toEqual(["First?", "Second?"]);
  });

  it("accepts tilde fences and longer fences, and an indent of up to 3 spaces", () => {
    expect(extractQuestions(block(q("T?"), "~~~"))).toHaveLength(1);
    expect(extractQuestions(block(q("L?"), "````"))).toHaveLength(1);
    expect(extractQuestions(`   ${block(q("I?"))}`.replace(/\n```/, "\n   ```"))).toHaveLength(1);
  });

  it("ignores other fence languages", () => {
    expect(extractQuestions("```json\n" + JSON.stringify(q("Q?")) + "\n```")).toEqual([]);
  });

  it("stops at 3 questions", () => {
    const text = Array.from({ length: 5 }, (_, i) => block(q(`Q${i}?`))).join("\n");
    expect(extractQuestions(text)).toHaveLength(3);
  });
});

describe("answers", () => {
  it("counts a choice, or non-blank Other text, as answered", () => {
    expect(isAnswered(undefined)).toBe(false);
    expect(isAnswered(EMPTY_ANSWER)).toBe(false);
    expect(isAnswered({ choice: "A", other: false, text: "" })).toBe(true);
    expect(isAnswered({ choice: null, other: true, text: "  " })).toBe(false);
    expect(isAnswered({ choice: "A", other: true, text: "" })).toBe(false);
    expect(isAnswered({ choice: null, other: true, text: "mine" })).toBe(true);
  });

  it("formats one `question: answer` line each, with Other marked and unanswered ones empty", () => {
    const questions = [parseQuestion(JSON.stringify(q("Env?")))!, parseQuestion(JSON.stringify(q("Scope?")))!, parseQuestion(JSON.stringify(q("Who?")))!];
    expect(
      formatAnswers(questions, {
        "Env?": { choice: "A", other: false, text: "" },
        "Scope?": { choice: null, other: true, text: "  all of it " },
      }),
    ).toBe("Env?: A\nScope?: Other — all of it\nWho?: ");
  });
});
