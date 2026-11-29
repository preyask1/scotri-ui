// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ContextUsage } from "../api/types";
import { ContextMeter, FreshSessionHint } from "./ContextMeter";

afterEach(cleanup);

const context = (over: Partial<ContextUsage> = {}): ContextUsage => ({
  tokens: 50_000,
  max_tokens: 200_000,
  percent: 25,
  categories: [
    { name: "System tools", tokens: 24_000, kind: "used" },
    { name: "Messages", tokens: 26_000, kind: "used" },
    { name: "Autocompact buffer", tokens: 33_000, kind: "buffer" },
    { name: "Free space", tokens: 117_000, kind: "free" },
  ],
  memory_files: [{ name: "CLAUDE.md", type: "Project", tokens: 1200 }],
  ...over,
});

describe("ContextMeter", () => {
  it("shows the percentage and size, with one segment per used category then the hatched buffer", () => {
    render(<ContextMeter context={context()} />);
    expect(screen.getByText("25% used · 50.0k / 200.0k")).toBeTruthy();
    const kinds = [...screen.getByTestId("context-bar").children].map((c) => c.getAttribute("data-kind"));
    expect(kinds).toEqual(["used", "used", "buffer"]); // free space is the empty remainder
  });

  it("lists each category with its tokens and share, and the memory files, once opened", () => {
    render(<ContextMeter context={context()} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button"));
    const dialog = screen.getByRole("dialog");
    const rows = [...dialog.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows).toEqual(["System tools24.0k12%", "Messages26.0k13%", "Autocompact buffer33.0k17%", "Free space117.0k59%", "CLAUDE.md1.2k"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("replaces its value when a new context arrives", () => {
    const { rerender } = render(<ContextMeter context={context()} />);
    rerender(<ContextMeter context={context({ tokens: 61_000, percent: 30.5 })} />);
    expect(screen.queryByText(/25% used/)).toBeNull();
    expect(screen.getByText("31% used · 61.0k / 200.0k")).toBeTruthy();
  });

  it("draws the bar alone, with nothing to open, when there are no categories", () => {
    render(<ContextMeter context={context({ categories: [], memory_files: undefined })} />);
    expect(screen.getByText("25% used · 50.0k / 200.0k")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("draws nothing without a context", () => {
    const { container } = render(<ContextMeter context={null} />);
    expect(container.innerHTML).toBe("");
  });

  it("goes amber from 70% and red from 85%", () => {
    const { container, rerender } = render(<ContextMeter context={context({ percent: 69 })} />);
    expect(container.querySelector(".text-warn, .text-bad")).toBeNull();
    rerender(<ContextMeter context={context({ percent: 70 })} />);
    expect(container.querySelector(".text-warn")).not.toBeNull();
    rerender(<ContextMeter context={context({ percent: 85 })} />);
    expect(container.querySelector(".text-bad")).not.toBeNull();
  });

  it("shows no file list when the data has none (a business user)", () => {
    render(<ContextMeter context={context({ memory_files: undefined })} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.queryByText("Memory files")).toBeNull();
  });
});

describe("FreshSessionHint", () => {
  it("appears from 150,000 tokens, and not below", () => {
    const { rerender } = render(<FreshSessionHint context={context({ tokens: 149_999 })} />);
    expect(screen.queryByTestId("fresh-session-hint")).toBeNull();
    rerender(<FreshSessionHint context={context({ tokens: 150_000 })} />);
    expect(screen.getByTestId("fresh-session-hint").textContent).toBe(
      "The next message starts a fresh session: earlier answers are kept, earlier tool results aren't.",
    );
    rerender(<FreshSessionHint context={null} />);
    expect(screen.queryByTestId("fresh-session-hint")).toBeNull();
  });
});

describe("ContextMeter beside the Details panel", () => {
  it("opens the panel's Context tab instead of its own popover", () => {
    const opened: number[] = [];
    render(<ContextMeter context={context()} onOpen={() => opened.push(1)} />);
    fireEvent.click(screen.getByRole("button", { name: /Context window: .* Show the breakdown/ }));
    expect(opened).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
