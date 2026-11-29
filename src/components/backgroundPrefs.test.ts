// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { backgroundMotion, matchFragments, isBackgroundClick, pointerTilt, rippleBand, scatterOffset, setBackgroundMotion, useBackgroundPalette, waveDiameter, wobble } from "./backgroundPrefs";



describe("isBackgroundClick", () => {
  // just enough of an Element: `closest` finds a control or doesn't
  const el = (insideControl: boolean) => ({ closest: () => (insideControl ? {} : null) }) as unknown as EventTarget;

  it("counts a click on blank canvas", () => {
    expect(isBackgroundClick(el(false), "")).toBe(true);
  });

  it("leaves clicks on controls to the controls", () => {
    expect(isBackgroundClick(el(true), "")).toBe(false);
  });

  it("ignores the click that ends a text selection", () => {
    expect(isBackgroundClick(el(false), "What should we")).toBe(false);
  });

  it("ignores targets that aren't elements", () => {
    expect(isBackgroundClick(null, "")).toBe(false);
    expect(isBackgroundClick({} as EventTarget, "")).toBe(false);
  });
});

describe("click wave geometry", () => {
  it("reaches the farthest corner from wherever it starts", () => {
    expect(waveDiameter(100, 50, 0, 0)).toBeCloseTo(2 * Math.hypot(100, 50));
    expect(waveDiameter(100, 50, 50, 25)).toBeCloseTo(2 * Math.hypot(50, 25));
    expect(waveDiameter(100, 50, 90, 10)).toBeCloseTo(2 * Math.hypot(90, 40));
  });

  it("bends the ripple off true, but never past its amplitude", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const w = wobble(rand, 0.07);
    const samples = Array.from({ length: 360 }, (_, i) => w((i / 360) * 2 * Math.PI));
    expect(Math.max(...samples.map(Math.abs))).toBeLessThanOrEqual(0.07);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.02);
  });

  it("draws a ripple band as two closed edges", () => {
    const d = rippleBand(0.9, 0.08, () => 0, () => 0);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
    expect(d.startsWith("M0.9000 0.0000")).toBe(true);
    expect(d).toContain("M0.8200 0.0000");
  });

  it("pushes nearby fragments straight away from the click, harder the closer they are", () => {
    const near = scatterOffset(30, 40)!;
    const far = scatterOffset(120, 160)!;
    expect(near.x / near.y).toBeCloseTo(30 / 40);
    expect(Math.hypot(near.x, near.y)).toBeGreaterThan(Math.hypot(far.x, far.y));
  });

  it("leaves fragments past the radius alone, and sends one under the click upward", () => {
    expect(scatterOffset(260, 0)).toBeNull();
    const under = scatterOffset(0, 0)!;
    expect(under.x).toBe(0);
    expect(under.y).toBeLessThan(0);
  });
});



describe("matchFragments", () => {
  const list = ["Retail Sales", "Fill Rate", "SELECT", "Wholesale Sales", "Market Share", "Sales Return"];

  it("lights fragments with a word that starts like the last word typed", () => {
    expect(matchFragments("show me sale", list)).toEqual([0, 3, 5]);
    expect(matchFragments("SHA", list)).toEqual([4]);
  });

  it("follows the last word, trailing space and punctuation aside", () => {
    expect(matchFragments("sales fill ", list)).toEqual([1]);
    expect(matchFragments("what is the fill-rate?", list)).toEqual([1]);
  });

  it("waits for three letters, and lights nothing for no match or no text", () => {
    expect(matchFragments("fi", list)).toEqual([]);
    expect(matchFragments("zzz", list)).toEqual([]);
    expect(matchFragments("", list)).toEqual([]);
  });

  it("lights at most the cap", () => {
    expect(matchFragments("sal", list, 2)).toEqual([0, 3]);
  });
});

describe("pointerTilt", () => {
  const box = { left: 100, top: 50, width: 400, height: 200 };

  it("is level at the centre and full at the edges", () => {
    expect(pointerTilt(300, 150, box)).toEqual([0, 0]);
    expect(pointerTilt(100, 50, box)).toEqual([-1, -1]);
    expect(pointerTilt(500, 250, box)).toEqual([1, 1]);
  });

  it("stops at the edge when the pointer is outside the box", () => {
    expect(pointerTilt(0, 900, box)).toEqual([-1, 1]);
  });

  it("stays level for a box with no size", () => {
    expect(pointerTilt(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0]);
  });
});

describe("background motion preference", () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is on until turned off, and the choice is kept", () => {
    expect(backgroundMotion()).toBe(true);
    setBackgroundMotion(false);
    expect(backgroundMotion()).toBe(false);
    setBackgroundMotion(true);
    expect(backgroundMotion()).toBe(true);
  });


  it("stays on when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    expect(backgroundMotion()).toBe(true);
  });
});

describe("useBackgroundPalette", () => {
  const data = new Map<string, string>();
  beforeEach(() => {
    data.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // the hook's first render, as markup: enough to see what it starts from
  const Probe = () => {
    const b = useBackgroundPalette();
    return createElement("i", { "data-palette": b.palette, "data-discovered": String(b.discovered) });
  };

  it("starts on ember with the hint still to show", () => {
    expect(renderToStaticMarkup(createElement(Probe))).toBe('<i data-palette="ember" data-discovered="false"></i>');
  });

  it("starts from the kept palette, and keeps the hint away once the background has been changed", () => {
    data.set("scotri.bgPalette", "slate");
    data.set("scotri.bgDiscovered", "1");
    expect(renderToStaticMarkup(createElement(Probe))).toBe('<i data-palette="slate" data-discovered="true"></i>');
  });
});
