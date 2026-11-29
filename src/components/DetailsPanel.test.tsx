// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedFile } from "../api/types";

vi.mock("../api/scotriClient", async (orig) => ({
  ...(await orig<typeof import("../api/scotriClient")>()),
  getFiles: vi.fn(),
  getSteps: vi.fn(),
}));
import { getFiles, getSteps } from "../api/scotriClient";
import { ALL_CAPABILITIES, CapabilitiesContext } from "../auth/capabilities";
import { DetailsContext, type DetailsTab, useDetailsState } from "../detailsPanel";

type DetailsState = ReturnType<typeof useDetailsState>;
import type { Turn } from "../history/useHistoryStore";
import { DetailsPanel } from "./DetailsPanel";

const files = vi.mocked(getFiles);
const steps = vi.mocked(getSteps);

const turn = (n: number, over: Partial<Turn> = {}): Turn => ({
  jobId: `job${n}`,
  kind: "chat",
  input: `Question ${n}`,
  status: "succeeded",
  result: "answer",
  error: null,
  createdAt: n,
  ...over,
});
const file = (job: string, name: string): SharedFile => ({
  job_id: job,
  path: `scratch/${name}`,
  name,
  size: 10,
  content_type: "text/markdown",
  created_at: "2026-11-17T09:00:00Z",
  url: `/v1/engagements/${job}/files/scratch/${name}`,
});

beforeEach(() => {
  files.mockReset();
  steps.mockReset();
  files.mockImplementation(async (_t, job) => {
    const list = job === "job1" ? [file("job1", "a.md"), file("job1", "b.md")] : job === "job3" ? [file("job3", "c.md")] : [];
    return { job_id: job, count: list.length, files: list };
  });
  steps.mockResolvedValue({ job_id: "x", status: "succeeded", steps: [] } as never);
});
afterEach(cleanup);

/** The panel with a real-enough state: the test drives tab and turn through the same callbacks the app passes. */
function setup(turns: Turn[], initial: Partial<DetailsState> = {}, caps = ALL_CAPABILITIES) {
  let state: DetailsState;
  const close = vi.fn();
  const renderWith = (patch: Partial<DetailsState>) => {
    state = { ...state, ...patch };
    view.rerender(tree());
  };
  state = {
    open: true,
    wide: true,
    tab: "steps" as DetailsTab,
    jobId: null,
    show: (jobId, tab) => renderWith({ jobId, tab, open: true }),
    setTab: (tab) => renderWith({ tab }),
    setJobId: (jobId) => renderWith({ jobId }),
    toggle: () => {},
    close,
    ...initial,
  };
  const tree = () => (
    <CapabilitiesContext.Provider value={caps}>
      <DetailsContext.Provider value={state}>
        <DetailsPanel token="t" turns={turns} conversationLabel="conv1234" />
      </DetailsContext.Provider>
    </CapabilitiesContext.Provider>
  );
  const view = render(tree());
  return { close, current: () => state };
}

describe("DetailsPanel", () => {
  it("follows the latest turn and steps back through earlier ones", () => {
    const { current } = setup([turn(1), turn(2), turn(3)]);
    expect(screen.getByText("Turn 3 of 3")).toBeTruthy();
    expect(screen.getByText(/· latest/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Earlier turn" }));
    expect(current().jobId).toBe("job2");
    expect(screen.getByText("Turn 2 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Later turn" }));
    // back on the latest: following it again, so a new turn shows when it arrives
    expect(current().jobId).toBeNull();
    expect((screen.getByRole("button", { name: "Later turn" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("falls back to the latest turn when the picked one isn't on the branch shown", () => {
    setup([turn(1), turn(2)], { jobId: "gone" });
    expect(screen.getByText("Turn 2 of 2")).toBeTruthy();
  });

  it("shows nothing while closed", () => {
    setup([turn(1)], { open: false });
    expect(screen.queryByRole("complementary", { name: "Details" })).toBeNull();
  });

  it("switches tabs by click and with the arrow keys", () => {
    const { current } = setup([turn(1)]);
    fireEvent.click(screen.getByRole("tab", { name: "Files" }));
    expect(current().tab).toBe("files");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Files" }), { key: "ArrowRight" });
    expect(current().tab).toBe("context");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Context" }), { key: "ArrowRight" });
    expect(current().tab).toBe("steps");
  });

  it("has no Steps tab for someone without the step trace", () => {
    setup([turn(1)], { tab: "steps" }, { ...ALL_CAPABILITIES, steps: false });
    expect(screen.queryByRole("tab", { name: "Steps" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Files" }).getAttribute("aria-selected")).toBe("true");
  });

  it("says a ticket engagement has no step trace", () => {
    setup([turn(1, { kind: "engagement", input: "ACME-1" })]);
    expect(screen.getByText(/no step trace here/)).toBeTruthy();
    expect(steps).not.toHaveBeenCalled();
  });

  it("lists this turn's files, or says it wrote none", async () => {
    setup([turn(1), turn(2)], { tab: "files", jobId: "job1" });
    await waitFor(() => expect(screen.getByText("a.md")).toBeTruthy());
    expect(screen.getByRole("button", { name: /Download all \(2\)/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Later turn" }));
    await waitFor(() => expect(screen.getByText("This turn wrote no files.")).toBeTruthy());
  });

  it("waits for a running turn's files", () => {
    setup([turn(1, { status: "running", result: null })], { tab: "files" });
    expect(screen.getByText(/once this turn finishes/)).toBeTruthy();
  });

  it("lists the whole conversation's files by turn, with one Download all, and a turn heading opens that turn", async () => {
    const { current } = setup([turn(1), turn(2), turn(3), turn(4, { status: "running", result: null })], { tab: "files" });
    fireEvent.click(screen.getByRole("radio", { name: "Whole conversation" }));
    await waitFor(() => expect(screen.getByText("3 files from 2 turns")).toBeTruthy());
    // the running turn isn't asked for files yet
    expect(files.mock.calls.map((c) => c[1]).sort()).toEqual(["job1", "job2", "job3"]);
    expect(screen.getByRole("region", { name: "Turn 1 files" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Turn 3 files" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Turn 2 files" })).toBeNull();
    // one Download all for the conversation, none per turn
    expect(screen.getAllByRole("button", { name: /Download all/ })).toHaveLength(1);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Turn 3 ·/ })));
    expect(current().jobId).toBe("job3");
    expect(screen.getByRole("radio", { name: "This turn" }).getAttribute("aria-checked")).toBe("true");
  });

  it("shows the context breakdown in full, or why there is none", () => {
    const context = {
      tokens: 61_000,
      max_tokens: 200_000,
      percent: 30.5,
      categories: [
        { name: "Messages", tokens: 50_000, kind: "used" as const },
        { name: "Free space", tokens: 139_000, kind: "free" as const },
      ],
    };
    setup([turn(1), turn(2, { context })], { tab: "context" });
    expect(screen.getByText("Messages")).toBeTruthy();
    expect(screen.getAllByText(/% used · 61(\.0)?k/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Earlier turn" }));
    expect(screen.getByText("No context figures were recorded for this turn.")).toBeTruthy();
  });

  it("as a drawer, closes on Esc and from its backdrop, but not while a file viewer is open", () => {
    const { close } = setup([turn(1)], { wide: false });
    const modal = document.createElement("div");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).not.toHaveBeenCalled();
    modal.remove();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });
});
