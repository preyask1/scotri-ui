// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Capabilities } from "../api/types";
import { ALL_CAPABILITIES, CapabilitiesContext } from "../auth/capabilities";
import { LearningsView } from "./LearningsView";

const learning = {
  job_id: "job1",
  ticket_key: "ACME-7128",
  title: "Doubled totals",
  verdict: "confirmed_bug",
  symptom: "…",
  checked: [],
  root_cause_category: null,
  root_cause: "…",
  confidence: "high",
  takeaways: [],
  entities: [],
  investigated_by: "Alice",
  created_at: "2026-11-10T10:00:00Z",
  review_outcome: "unreviewed",
  held: false,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A small server: `mine` holds one learning, `scope=team` is refused, and hold/release flip it. */
function server(state: { held: boolean }) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/v1/admin/learnings/held")) {
      return json(200, state.held ? { count: 1, learnings: [{ ...learning, held: true }] } : { count: 0, learnings: [] });
    }
    if (url.endsWith("/v1/admin/learnings/job1/hold") && init?.method === "POST") {
      state.held = true;
      return json(200, { job_id: "job1", held: true });
    }
    if (url.endsWith("/v1/admin/learnings/job1/release") && init?.method === "POST") {
      state.held = false;
      return json(200, { job_id: "job1", held: false });
    }
    if (url.includes("scope=team")) return json(403, { detail: "needs a role" });
    return json(200, { scope: "mine", count: 1, learnings: [{ ...learning, held: state.held }] });
  });
}

function show(caps: Partial<Capabilities>) {
  return render(
    <CapabilitiesContext.Provider value={{ ...ALL_CAPABILITIES, ...caps }}>
      <LearningsView token="tok" onOpenJob={() => {}} />
    </CapabilitiesContext.Provider>,
  );
}

let fetchMock: ReturnType<typeof server>;
const state = { held: false };

beforeEach(() => {
  state.held = false;
  fetchMock = server(state);
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url]) => String(url));

/** The Held marker on a card (the admin's scope tab has the same word). */
const heldChip = () => screen.queryAllByText("Held").some((el) => el.classList.contains("chip"));

describe("held learnings", () => {
  it("lets an admin hold a learning, shows the marker, and releases it from the Held list", async () => {
    show({ admin: true });
    fireEvent.click(await screen.findByText("Doubled totals"));
    expect(heldChip()).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Hold" }));
    await screen.findByRole("button", { name: "Release" });
    expect(posts()).toEqual(["/v1/admin/learnings/job1/hold"]);
    // the marker on the card, beside the Held scope
    expect(heldChip()).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: "Held" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/v1/admin/learnings/held"))).toBe(true));
    // the card keeps its key across lists, so it is still open
    fireEvent.click(await screen.findByRole("button", { name: "Release" }));
    await waitFor(() => expect(screen.queryByText("Doubled totals")).toBeNull()); // released: it leaves the Held list
    expect(posts()).toEqual(["/v1/admin/learnings/job1/hold", "/v1/admin/learnings/job1/release"]);
  });

  it("shows the owner the marker but no Hold, Release or Held list without the admin role", async () => {
    state.held = true;
    show({ admin: false });
    fireEvent.click(await screen.findByText("Doubled totals"));
    expect(heldChip()).toBe(true);
    expect(screen.queryByRole("button", { name: "Release" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hold" })).toBeNull();
    expect(screen.queryByRole("radio", { name: "Held" })).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/v1/admin/"))).toBe(false);
  });
});
