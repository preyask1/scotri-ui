// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SubagentActivity, TurnUsage } from "../api/types";
import { SubagentActivityList, SubagentBadge, TurnUsagePill } from "./SubagentBadge";

afterEach(cleanup);

const call = (over: Partial<SubagentActivity>): SubagentActivity => ({
  call_id: "c1",
  agent: "scotri-scout",
  label: "Scout",
  status: "running",
  model: null,
  started_at: null,
  duration_ms: null,
  tool_uses: null,
  work: [],
  files: [],
  ...over,
});

describe("SubagentBadge", () => {
  it.each([
    ["scotri-scout", null, "Scout (Haiku)", "agent-scout"],
    ["scotri-scribe", null, "Scribe (Haiku)", "agent-scribe"],
    ["scotri-rootcause", null, "Root Cause (Opus)", "agent-rootcause"],
    ["scotri-rootcause", "claude-sonnet-5-5", "Root Cause (Sonnet)", "agent-rootcause"],
  ])("shows %s on its model in its own accent", (agent, model, label, accent) => {
    const { container } = render(<SubagentBadge activity={call({ agent, model })} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(container.innerHTML).toContain(`border-${accent}/35`);
  });

  it("says where the call is for a screen reader", () => {
    render(<SubagentBadge activity={call({ status: "timed_out" })} />);
    expect(screen.getByText("Timed out")).toBeTruthy();
    cleanup();
    const { container } = render(<SubagentBadge activity={call({ status: "running" })} />);
    expect(container.querySelector(".animate-ping")).not.toBeNull(); // a live ping only while it works
  });
});

describe("SubagentActivityList", () => {
  const helpers = [
    call({ status: "running", work: [{ name: "mirror-grep", count: 3 }] }),
    call({ call_id: "c2", agent: "scotri-scribe", label: "Scribe", status: "completed", model: "claude-haiku-5-5",
      duration_ms: 9000, tool_uses: 2, work: [{ name: "Write", count: 1 }], files: ["ACME-1-handoff.md"] }),
  ];

  it("while live, counts the helpers still working and opens their rows", () => {
    render(<SubagentActivityList subagents={helpers} live />);
    expect(screen.getByText("1 helper working")).toBeTruthy();
    expect(screen.getByText("performed 3 mirror searches…")).toBeTruthy();
    const rows = screen.getByRole("list", { name: "Subagents" }).querySelectorAll("details");
    expect([...rows].map((d) => d.open)).toEqual([true, false]);
  });

  it("once finished, lists what each did with its detail closed", () => {
    render(<SubagentActivityList subagents={helpers.map((h) => ({ ...h, status: "completed" as const }))} />);
    expect(screen.getByText("2 helpers called")).toBeTruthy();
    expect(screen.getByText("assembled ACME-1-handoff.md")).toBeTruthy();
    expect(screen.getByText("9s")).toBeTruthy();
    const rows = screen.getByRole("list", { name: "Subagents" }).querySelectorAll("details");
    expect([...rows].every((d) => !d.open)).toBe(true);
  });

  it("renders nothing when no helper ran", () => {
    const { container } = render(<SubagentActivityList subagents={[]} live />);
    expect(container.innerHTML).toBe("");
  });
});

describe("TurnUsagePill", () => {
  const usage: TurnUsage = {
    cost_usd: 0.42, input_tokens: 1000, output_tokens: 2000, cache_read_tokens: 50_000, cache_creation_tokens: 4000,
    by_model: [{ model: "claude-sonnet-5-5", input_tokens: 1000, output_tokens: 2000, cache_read_tokens: 50_000,
      cache_creation_tokens: 4000, cost_usd: 0.4 }],
    subagents: [{ agent: "scotri-scout", model: "claude-haiku-5-5", status: "completed", input_tokens: 10, output_tokens: 10,
      cache_read_tokens: 0, cache_creation_tokens: 0, cost_usd: 0.02 }],
  };

  it("shows the turn's cost and tokens, and the split by model and helper on click", () => {
    render(<TurnUsagePill usage={usage} />);
    const pill = screen.getByRole("button", { name: /\$0\.42 · 57\.0k tokens/ });
    fireEvent.click(pill);
    const panel = screen.getByRole("dialog", { name: "Turn usage" });
    expect(panel.textContent).toContain("Sonnet");
    expect(panel.textContent).toContain("Scout (Haiku)");
    expect(panel.textContent).toContain("$0.02");
  });

  it("draws nothing without usage: the server sends it to admins only", () => {
    const { container } = render(<TurnUsagePill usage={null} />);
    expect(container.innerHTML).toBe("");
  });
});
