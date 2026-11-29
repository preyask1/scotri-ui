// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AmbientBackground } from "./AmbientBackground";

const html = (props: Partial<Parameters<typeof AmbientBackground>[0]> = {}) =>
  renderToStaticMarkup(<AmbientBackground active palette="dusk" click={null} motion {...props} />);

describe("AmbientBackground", () => {
  it("renders the mesh, the wave and the fragment cloud on the empty state, hidden from screen readers", () => {
    const out = html();
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('data-palette="dusk"');
    expect(out.match(/class="cbg-blob /g)).toHaveLength(4);
    expect(out).toContain('class="cbg-wave"');
    expect(out.match(/class="cbg-glyph"/g)?.length).toBeGreaterThan(20);
    expect(out).not.toContain("data-motion");
  });

  it("marks itself still when motion is turned off", () => {
    expect(html({ motion: false })).toContain('data-motion="off"');
  });

  it("greys only when Scotri is known to be unreachable", () => {
    expect(html({ healthy: false })).toContain("data-offline");
    expect(html({ healthy: true })).not.toContain("data-offline");
    expect(html({ healthy: null })).not.toContain("data-offline");
    expect(html()).not.toContain("data-offline");
  });

  it("renders nothing behind an open conversation", () => {
    expect(html({ active: false })).toBe("");
  });

  it("lays the cloud out the same way every time", () => {
    expect(html()).toBe(html());
  });
});
