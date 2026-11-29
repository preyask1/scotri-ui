// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationResponse } from "../api/types";

vi.mock("../api/scotriClient", async (orig) => ({
  ...(await orig<typeof import("../api/scotriClient")>()),
  getConversation: vi.fn(),
  getFiles: vi.fn(),
  getSteps: vi.fn(),
}));
import { getConversation, getFiles, getSteps } from "../api/scotriClient";
import { SweepOrigin } from "./SweepOrigin";

const conversation = vi.mocked(getConversation);
const files = vi.mocked(getFiles);
const steps = vi.mocked(getSteps);

const sweepConversation = (): ConversationResponse =>
  ({
    conversation_id: "c-s1",
    owner: "service:scotri-sweep",
    turn_count: 1,
    sweep: true,
    turns: [{ job_id: "s1", conversation_id: "c-s1", prompt: "Investigate ACME-7164", status: "succeeded", result: "**Not a bug**: the mapping is maintained in SAP.", created_at: "2026-11-26T08:00:00Z" }],
  }) as unknown as ConversationResponse;

beforeEach(() => {
  conversation.mockResolvedValue(sweepConversation());
  files.mockResolvedValue({ job_id: "s1", count: 0, files: [] });
  steps.mockResolvedValue({ job_id: "s1", status: "succeeded", steps: [] } as never);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderIt = (conversationId: string | null = "c-s1", onOpenSweeps = vi.fn()) =>
  render(<SweepOrigin token="t" jobId="s1" conversationId={conversationId} ticketKey="ACME-7164" onOpenSweeps={onOpenSweeps} />);

describe("SweepOrigin", () => {
  it("shows the sweep's prompt and whole answer above the person's turns", async () => {
    renderIt();
    expect(await screen.findByText("Investigate ACME-7164")).toBeTruthy();
    expect(screen.getByText("Not a bug")).toBeTruthy();
    expect(conversation).toHaveBeenCalledWith("t", "c-s1");
  });

  it("collapses, and links back to the Jira sweeps page", async () => {
    const open = vi.fn();
    renderIt("c-s1", open);
    await screen.findByText("Investigate ACME-7164");
    fireEvent.click(screen.getByRole("button", { name: "Collapse" }));
    expect(screen.queryByText("Investigate ACME-7164")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Jira sweeps/ }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("loads the sweep run's files on request", async () => {
    renderIt();
    await screen.findByText("Investigate ACME-7164");
    fireEvent.click(screen.getByRole("button", { name: /Files/ }));
    await waitFor(() => expect(files).toHaveBeenCalledWith("t", "s1"));
    expect(await screen.findByText("The sweep's run published no files.")).toBeTruthy();
  });

  it("says so when there is no conversation to load, without a request", () => {
    renderIt(null);
    expect(screen.getByText("The sweep's answer is no longer available.")).toBeTruthy();
    expect(conversation).not.toHaveBeenCalled();
  });
});
