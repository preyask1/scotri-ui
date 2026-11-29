// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { parsePlan, planSummary } from "../runPlan";
import { PlanChecklist } from "./PlanChecklist";

afterEach(cleanup);

const steps = parsePlan([
  { content: "Read the ticket", status: "completed" },
  { content: "Trace the gold table", status: "in_progress" },
  { content: "Run the test queries", status: "pending" },
]);

describe("PlanChecklist", () => {
  it("lists every step in order, marks the current one and counts what is done", () => {
    const { container } = render(<PlanChecklist steps={steps} />);
    expect(container.querySelector("[class*=animate-spin]")).not.toBeNull();
    const list = screen.getByRole("list", { name: "Plan, 1 of 3 done" });
    const items = list.querySelectorAll("li");
    expect([...items].map((li) => li.textContent)).toEqual([
      "Read the ticket (done)",
      "Trace the gold table (in progress)",
      "Run the test queries (to do)",
    ]);
    expect(items[1].getAttribute("aria-current")).toBe("step");
    expect(items[0].getAttribute("aria-current")).toBeNull();
  });

  it("on a finished run, says which steps weren't reached and doesn't spin", () => {
    const { container } = render(<PlanChecklist steps={steps} live={false} />);
    const items = screen.getByRole("list", { name: "Plan, 1 of 3 done" }).querySelectorAll("li");
    expect([...items].map((li) => li.textContent)).toEqual([
      "Read the ticket (done)",
      "Trace the gold table (not finished)",
      "Run the test queries (not reached)",
    ]);
    expect(items[1].getAttribute("aria-current")).toBeNull();
    expect(container.querySelector("[class*=animate-spin]")).toBeNull();
  });

  it("on a finished run, is open by default and folds with its heading", () => {
    render(<PlanChecklist steps={steps} live={false} />);
    const toggle = screen.getByRole("button", { name: /Plan · 1 of 3 done/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByRole("list")).toBeTruthy();
  });

  it("can't be folded while the run works", () => {
    render(<PlanChecklist steps={steps} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders nothing without a plan", () => {
    const { container } = render(<PlanChecklist steps={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("parsePlan", () => {
  it("is empty for anything that isn't a list", () => {
    expect(parsePlan(undefined)).toEqual([]);
    expect(parsePlan({ steps: [] })).toEqual([]);
    expect(planSummary(steps)).toBe("1 of 3 done");
  });
});
