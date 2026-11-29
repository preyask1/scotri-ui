// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteConversationDialog } from "./DeleteConversationDialog";

afterEach(cleanup);

const open = (over: Partial<Parameters<typeof DeleteConversationDialog>[0]> = {}) => {
  const props = {
    title: "PROJ-2118 duplicate store visits",
    running: false,
    onBackup: vi.fn(async () => {}),
    onDelete: vi.fn(async () => {}),
    onClose: vi.fn(),
    ...over,
  };
  render(<DeleteConversationDialog {...props} />);
  return props;
};

describe("DeleteConversationDialog", () => {
  it("asks twice before deleting", async () => {
    const props = open();
    expect(screen.getByText(/Usage and audit records are kept/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    expect(props.onDelete).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, delete for good" })));
    expect(props.onDelete).toHaveBeenCalledOnce();
    // a server without the option: no choice shown, and learnings go as before
    expect(props.onDelete).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("keeps learnings by default where the server can, and says so", async () => {
    const props = open({ canKeepLearnings: true });
    expect((screen.getByRole("radio", { name: /keep what Scotri learned/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/What Scotri learned from it stays/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, delete for good" })));
    expect(props.onDelete).toHaveBeenCalledWith(true);
  });

  it("deletes learnings too when chosen, and a change of choice asks again", async () => {
    const props = open({ canKeepLearnings: true });
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    // switching after the first click puts the confirmation back, so a quick double click can't pick the other
    fireEvent.click(screen.getByRole("radio", { name: /learnings too/ }));
    expect(screen.queryByRole("button", { name: "Yes, delete for good" })).toBeNull();
    expect(screen.getByText(/answers, files, learnings and Scotri's working notes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, delete for good" })));
    expect(props.onDelete).toHaveBeenCalledWith(false);
  });

  it("downloads a backup first and says so", async () => {
    const props = open();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Download backup first" })));
    expect(props.onBackup).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Backup downloaded ✓" })).toBeTruthy();
  });

  it("can't delete while a reply is running", () => {
    open({ running: true });
    expect(screen.getByText(/still being written/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Delete…" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows why a delete failed and offers it again", async () => {
    open({ onDelete: vi.fn(async () => Promise.reject(new Error("Couldn't reach Scotri. Nothing was changed; try again."))) });
    fireEvent.click(screen.getByRole("button", { name: "Delete…" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, delete for good" })));
    expect(screen.getByRole("alert").textContent).toContain("Couldn't reach Scotri");
    expect(screen.getByRole("button", { name: "Delete…" })).toBeTruthy();
  });
});
