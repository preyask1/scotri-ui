// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/scotriClient", async (orig) => ({
  ...(await orig<typeof import("../api/scotriClient")>()),
  getSteps: vi.fn(),
}));
import { getSteps } from "../api/scotriClient";
import { StepsPanel } from "./StepsPanel";

afterEach(cleanup);

const note = "## What differs\n\nThe repo copy has a **regional filter**.\n\n| Side | Filter |\n| --- | --- |\n| Repo | `RegionList` |";

describe("StepsPanel: Scotri's notes", () => {
  it.each([
    ["with timing (grouped waterfall)", { duration_ms: 1200, timestamp: "2026-11-17T09:00:00Z" }],
    ["without timing (plain list)", {}],
  ])("formats the agent's Markdown %s", async (_label, timing) => {
    vi.mocked(getSteps).mockResolvedValue({
      job_id: "j",
      status: "succeeded",
      steps: [
        { kind: "tool_call", tool: "Read", ...timing },
        { kind: "message", text: note, timestamp: "2026-11-17T09:00:02Z" },
      ],
    } as never);
    render(<StepsPanel token="t" jobId="j" status="succeeded" embedded />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "What differs" })).toBeTruthy());
    expect(screen.getByText("regional filter").tagName).toBe("STRONG");
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.queryByText(/## What differs/)).toBeNull();
  });
});
