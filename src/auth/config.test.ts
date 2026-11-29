// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The file is read once per page load, so each test loads a fresh copy of the module.
let loadRuntimeConfig: typeof import("./config").loadRuntimeConfig;
const fetchMock = vi.fn();
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

const reload = async () => {
  vi.resetModules();
  ({ loadRuntimeConfig } = await import("./config"));
};

beforeEach(async () => {
  fetchMock.mockReset();
  await reload();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("auth mode", () => {

  it("takes the mode /config.json names", async () => {
    fetchMock.mockResolvedValue(json({ authMode: "local" }));
    vi.stubEnv("VITE_AUTH_MODE", "dev");
    await expect(loadRuntimeConfig()).resolves.toMatchObject({ mode: "local" });
  });

  it("falls back to the build's mode without /config.json", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    vi.stubEnv("VITE_AUTH_MODE", "dev");
    await expect(loadRuntimeConfig()).resolves.toEqual({ mode: "dev", appName: "Scotri", logoUrl: null });
  });
});

describe("branding in /config.json", () => {
  it("takes the display name and logo the deployment sets", async () => {
    fetchMock.mockResolvedValue(json({ authMode: "local", appName: "Contoso Data Desk", logoUrl: "/brand/logo" }));
    await expect(loadRuntimeConfig()).resolves.toEqual({ mode: "local", appName: "Contoso Data Desk", logoUrl: "/brand/logo" });
  });

  it("is Scotri with its own mark when the file names neither, or names them empty", async () => {
    fetchMock.mockResolvedValue(json({ authMode: "local", appName: "", logoUrl: "" }));
    await expect(loadRuntimeConfig()).resolves.toMatchObject({ appName: "Scotri", logoUrl: null });
  });

  it("reads the file once for every caller", async () => {
    fetchMock.mockResolvedValue(json({ authMode: "local" }));
    await Promise.all([loadRuntimeConfig(), loadRuntimeConfig()]);
    expect(fetchMock.mock.calls.filter(([url]) => url === "/config.json")).toHaveLength(1);
  });
});

describe("branding from the API", () => {
  /** /config.json answers `file`; the API's public sign-in config answers `api` (or fails when it is an Error). */
  const serve = (file: unknown, api: unknown) =>
    fetchMock.mockImplementation((url: string) =>
      url === "/config.json" ? Promise.resolve(json(file))
        : api instanceof Error ? Promise.reject(api)
        : Promise.resolve(json(api)));

  it("shows the profile's display name and logo when the UI sets neither", async () => {
    serve({ authMode: "local" }, { display_name: "Contoso Data Desk", logo_url: "/brand/logo" });
    await expect(loadRuntimeConfig()).resolves.toEqual({ mode: "local", appName: "Contoso Data Desk", logoUrl: "/brand/logo" });
    expect(fetchMock).toHaveBeenCalledWith("/v1/auth/config", expect.anything());
  });

  it("lets the UI's own settings win, and asks the API only for what is left unset", async () => {
    serve({ appName: "Field Desk" }, { display_name: "Contoso Data Desk", logo_url: "/brand/logo" });
    await expect(loadRuntimeConfig()).resolves.toMatchObject({ appName: "Field Desk", logoUrl: "/brand/logo" });
    await reload();
    fetchMock.mockReset();
    serve({ appName: "Field Desk", logoUrl: "/brand/logo" }, { display_name: "ignored" });
    await loadRuntimeConfig();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/config.json"]);
  });

  it("is Scotri with its own mark when the API is down or has no logo", async () => {
    serve({ authMode: "local" }, new Error("offline"));
    await expect(loadRuntimeConfig()).resolves.toMatchObject({ appName: "Scotri", logoUrl: null });
    await reload();
    serve({}, { display_name: "Contoso Data Desk", logo_url: null });
    await expect(loadRuntimeConfig()).resolves.toMatchObject({ appName: "Contoso Data Desk", logoUrl: null });
  });

  it("does not hold up the first render for a slow API", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((url: string, init?: RequestInit) =>
        url === "/config.json" ? Promise.resolve(json({}))
          : new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
      const config = loadRuntimeConfig();
      await vi.advanceTimersByTimeAsync(1500);
      await expect(config).resolves.toMatchObject({ appName: "Scotri", logoUrl: null });
    } finally {
      vi.useRealTimers();
    }
  });
});
