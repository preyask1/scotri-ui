// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { externalHost, isSafeImageSrc } from "./markdownSafety";

const ORIGIN = "https://scotri.example.com";

describe("isSafeImageSrc", () => {
  it("allows this origin, relative paths, data: images and blob: URLs", () => {
    expect(isSafeImageSrc("/assets/logo.png", ORIGIN)).toBe(true);
    expect(isSafeImageSrc("diagram.svg", ORIGIN)).toBe(true);
    expect(isSafeImageSrc(`${ORIGIN}/v1/files/x.png`, ORIGIN)).toBe(true);
    expect(isSafeImageSrc("data:image/png;base64,AAAA", ORIGIN)).toBe(true);
    expect(isSafeImageSrc(`blob:${ORIGIN}/1234`, ORIGIN)).toBe(true);
  });

  it("blocks other hosts, protocol-relative URLs and non-image data: URIs", () => {
    expect(isSafeImageSrc("https://attacker.test/?q=secret", ORIGIN)).toBe(false);
    expect(isSafeImageSrc("//attacker.test/pixel.gif", ORIGIN)).toBe(false);
    expect(isSafeImageSrc("http://scotri.example.com/x.png", ORIGIN)).toBe(false); // another origin (scheme)
    expect(isSafeImageSrc("data:text/html,<script>", ORIGIN)).toBe(false);
    expect(isSafeImageSrc("", ORIGIN)).toBe(false);
    expect(isSafeImageSrc(undefined, ORIGIN)).toBe(false);
  });
});

describe("externalHost", () => {
  it("names the host of an http(s) link to another origin", () => {
    expect(externalHost("https://docs.example.org/page", ORIGIN)).toBe("docs.example.org");
    expect(externalHost("//cdn.example.net/x", ORIGIN)).toBe("cdn.example.net");
  });

  it("is null for this origin, relative links, anchors and other schemes", () => {
    expect(externalHost(`${ORIGIN}/c/abc`, ORIGIN)).toBeNull();
    expect(externalHost("/c/abc", ORIGIN)).toBeNull();
    expect(externalHost("#section", ORIGIN)).toBeNull();
    expect(externalHost("mailto:someone@example.com", ORIGIN)).toBeNull();
    expect(externalHost(undefined, ORIGIN)).toBeNull();
  });
});
