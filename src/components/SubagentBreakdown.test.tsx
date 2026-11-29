// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ContextUsage, SubagentActivity, TurnUsage } from "../api/types";
import { handedTo } from "../subagents";
import { ContextMeter } from "./ContextMeter";
import { AgentTag } from "./SubagentBadge";

afterEach(cleanup);

const context: ContextUsage = {
  tokens: 43_500,
  max_tokens: 200_000,
  percent: 22,
  categories: [{ name: "Messages", tokens: 16_400, kind: "used" }],
} as ContextUsage;

const call = (over: Partial<SubagentActivity>): SubagentActivity => ({
  call_id: "c1", agent: "scotri-scout", label: "Scout", status: "running", model: null, started_at: null,
  duration_ms: null, tool_uses: null, work: [], files: [], ...over,
});

const open = () => fireEvent.click(screen.getByRole("button", { name: /Context window/ }));

describe("the context window's subagent section", () => {
  it("lists each helper by name and says which are still working", () => {
    render(<ContextMeter context={context} subagents={[
      call({}),
      call({ call_id: "c2", agent: "scotri-rootcause", label: "Root Cause", status: "completed", model: "claude-opus-5-5", duration_ms: 95_000 }),
    ]} />);
    open();
    const list = screen.getByRole("list", { name: "Subagents" });
    expect(list.textContent).toContain("Scout (Haiku)");
    expect(list.textContent).toContain("working…");
    expect(list.textContent).toContain("Root Cause (Opus)");
    expect(list.textContent).toContain("done");
    expect(list.textContent).toContain("1m 35s"); // no usage: how long it worked
    expect(screen.getByText("1 working")).toBeTruthy();
  });

  it("shows each helper's own tokens when the admin usage carries them, and says when all have finished", () => {
    const usage = {
      cost_usd: 0.1, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, by_model: [],
      subagents: [{ agent: "scotri-scout", model: "claude-haiku-5-5", status: "completed", input_tokens: 2_000,
        output_tokens: 500, cache_read_tokens: 10_000, cache_creation_tokens: 0, cost_usd: 0.004 }],
    } as TurnUsage;
    render(<ContextMeter context={context} subagents={[call({ status: "completed" })]} usage={usage} />);
    open();
    expect(screen.getByRole("list", { name: "Subagents" }).textContent).toContain("12.5k");
    expect(screen.getByText("1 finished")).toBeTruthy();
  });

  it("has no subagent section when none ran", () => {
    render(<ContextMeter context={context} />);
    open();
    expect(screen.queryByRole("list", { name: "Subagents" })).toBeNull();
  });
});

describe("agent names on steps", () => {
  it("tags a helper's step with its name and main's hand-off with the helper it went to", () => {
    render(<><AgentTag agent="scotri-scribe" /><AgentTag agent="scotri-scout" handoff /></>);
    expect(screen.getByText("Scribe")).toBeTruthy();
    expect(screen.getByText("→ Scout")).toBeTruthy();
  });

  it("reads the helper a main-agent Agent call handed work to", () => {
    expect(handedTo("Agent", '{"subagent_type": "scotri-rootcause", "prompt": "Read scratch/x"}')).toBe("scotri-rootcause");
    expect(handedTo("Bash", '{"subagent_type": "x"}')).toBeNull();
    expect(handedTo("Agent", null)).toBeNull();
  });
});
