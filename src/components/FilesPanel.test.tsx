// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SharedFile } from "../api/types";

vi.mock("../api/scotriClient", async (orig) => ({
  ...(await orig<typeof import("../api/scotriClient")>()),
  getFileBlob: vi.fn(),
}));
import { getFileBlob } from "../api/scotriClient";
import { FilesPanel } from "./FilesPanel";

const fetchBlob = vi.mocked(getFileBlob);
const file = (name: string): SharedFile => ({
  job_id: "abcdef1234567890",
  path: `scratch/${name}`,
  name,
  size: 10,
  content_type: "text/markdown",
  created_at: "2026-11-17T09:00:00Z",
  url: `/v1/engagements/abcdef1234567890/files/scratch/${name}`,
});

let saved: { name: string; blob: Blob }[] = [];
beforeEach(() => {
  saved = [];
  fetchBlob.mockReset();
  let lastBlob: Blob | null = null;
  // jsdom has no object URLs: record the blob instead
  Object.assign(URL, { createObjectURL: (b: Blob) => ((lastBlob = b), "blob:x"), revokeObjectURL: () => {} });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: lastBlob! });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const downloadAll = async () => {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Download all/ })));
  // fetching, then loading the zip writer, take a few ticks: done once the button is back
  await waitFor(() => expect(screen.getByRole("button", { name: /Download all/ })).toBeTruthy());
};

describe("FilesPanel: Download all", () => {
  it("isn't offered for a single file", () => {
    render(<FilesPanel token="t" files={[file("a.md")]} />);
    expect(screen.queryByRole("button", { name: /Download all/ })).toBeNull();
  });

  it("saves every file in one zip named after the run", async () => {
    fetchBlob.mockImplementation(async (_t, url) => new Blob([`body of ${url.split("/").pop()}`]));
    render(<FilesPanel token="t" files={[file("ACME-1-handoff.md"), file("plan.md")]} />);
    expect(screen.getByRole("button", { name: "Download all (2) as .zip" })).toBeTruthy();
    await downloadAll();
    expect(fetchBlob).toHaveBeenCalledTimes(2);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe("scotri-files-abcdef12.zip");
    const bytes = new Uint8Array(await saved[0].blob.arrayBuffer());
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("ACME-1-handoff.md");
    expect(text).toContain("body of plan.md");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves out a file it couldn't fetch, and names it", async () => {
    fetchBlob.mockImplementation(async (_t, url) => {
      if (url.endsWith("plan.md")) throw new Error("gone");
      return new Blob(["ok"]);
    });
    render(<FilesPanel token="t" files={[file("a.md"), file("plan.md")]} />);
    await downloadAll();
    expect(saved).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toContain("couldn't include plan.md");
  });

  it("saves nothing, and says so, when no file could be fetched", async () => {
    fetchBlob.mockRejectedValue(new Error("offline"));
    render(<FilesPanel token="t" files={[file("a.md"), file("b.md")]} />);
    await downloadAll();
    expect(saved).toHaveLength(0);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't download any of the files");
    expect((screen.getByRole("button", { name: /Download all/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});
