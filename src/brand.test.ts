// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it } from "vitest";
import { applyBrand, parseAppName, parseLogoUrl } from "./brand";
import * as brand from "./brand";

afterEach(() => {
  applyBrand({});
  document.head.innerHTML = "";
});

describe("parseAppName", () => {
  it("keeps a name as given, on one line", () => {
    expect(parseAppName("Contoso Data Desk")).toBe("Contoso Data Desk");
    expect(parseAppName("  Contoso \n Data   Desk ")).toBe("Contoso Data Desk");
  });

  it("falls back to Scotri for nothing usable", () => {
    for (const v of [undefined, null, "", "   ", 7, {}]) expect(parseAppName(v)).toBe("Scotri");
  });

  it("clips an absurdly long name", () => {
    expect(parseAppName("x".repeat(500)).length).toBe(60);
  });
});

describe("parseLogoUrl", () => {
  it("accepts a path on this origin and an http(s) address", () => {
    expect(parseLogoUrl("/brand/logo")).toBe("/brand/logo");
    expect(parseLogoUrl(" https://cdn.example.com/logo.svg ")).toBe("https://cdn.example.com/logo.svg");
  });

  it("refuses anything else", () => {
    for (const v of ["", "logo.svg", "//evil.example/logo.svg", "/\\evil.example", "javascript:alert(1)", "data:image/svg+xml,<svg/>", null, 3]) {
      expect(parseLogoUrl(v)).toBeNull();
    }
  });
});

describe("applyBrand", () => {
  it("sets the name and logo, and the title, application name and tab icon with them", () => {
    document.head.innerHTML = '<link rel="icon" type="image/svg+xml" href="/favicon.svg" />';
    applyBrand({ appName: "Contoso Data Desk", logoUrl: "/brand/logo" });
    expect(brand.PRODUCT).toBe("Contoso Data Desk");
    expect(brand.LOGO_URL).toBe("/brand/logo");
    expect(document.title).toBe("Contoso Data Desk");
    expect(document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.content).toBe("Contoso Data Desk");
    expect(document.querySelector("link[rel=icon]")?.getAttribute("href")).toBe("/brand/logo");
  });

  it("puts the Scotri favicon back when no logo is set", () => {
    document.head.innerHTML = '<link rel="icon" href="/brand/logo" />';
    applyBrand({});
    expect(brand.PRODUCT).toBe("Scotri");
    expect(brand.LOGO_URL).toBeNull();
    expect(document.querySelector("link[rel=icon]")?.getAttribute("href")).toBe("/favicon.svg");
  });
});
