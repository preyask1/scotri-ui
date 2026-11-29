// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadOnlyBar } from "./ReadOnlyBar";

afterEach(cleanup);

describe("ReadOnlyBar", () => {
  it("names the person and says the read was audited", () => {
    render(<ReadOnlyBar owner={{ name: "Asha Rao", sweep: false }} />);
    const bar = screen.getByRole("status");
    expect(bar.textContent).toContain("Asha Rao's conversation, read-only");
    expect(bar.textContent).toContain("audit log");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sends the sweep's run to the Jira sweeps page, with no audit note", () => {
    const open = vi.fn();
    render(<ReadOnlyBar owner={{ name: "service:scotri-sweep", sweep: true }} onOpenSweeps={open} />);
    expect(screen.getByRole("status").textContent).toContain("the ticket sweep's conversation");
    expect(screen.getByRole("status").textContent).not.toContain("audit log");
    fireEvent.click(screen.getByRole("button", { name: "Continue it from Jira sweeps" }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("has no continue button without the sweeps feature", () => {
    render(<ReadOnlyBar owner={{ name: "service:scotri-sweep", sweep: true }} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
