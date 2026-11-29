// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the Web Audio API in tests (jsdom has none). It builds no sound: it records what
// was asked of it, so a test can check that a cue scheduled real, finite values and stopped.

class FakeParam {
  value = 0;
  readonly events: { kind: string; value: number; time: number }[] = [];
  private record(kind: string, value: number, time: number) {
    if (!Number.isFinite(value) || !Number.isFinite(time)) throw new Error(`${kind}: non-finite ${value} @ ${time}`);
    if (kind === "exponentialRamp" && value <= 0) throw new Error("exponential ramp to a value <= 0");
    this.events.push({ kind, value, time });
    return this;
  }
  setValueAtTime(v: number, t: number) { return this.record("set", v, t); }
  linearRampToValueAtTime(v: number, t: number) { return this.record("linearRamp", v, t); }
  exponentialRampToValueAtTime(v: number, t: number) { return this.record("exponentialRamp", v, t); }
  setTargetAtTime(v: number, t: number) { return this.record("target", v, t); }
}

class FakeNode {
  readonly connections: unknown[] = [];
  connect(target: unknown) {
    this.connections.push(target);
    return target;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  started: number | null = null;
  stopped: number | null = null;
  start(t = 0) { this.started = t; }
  stop(t = 0) { this.stopped = t; }
}

class FakeOscillator extends FakeSource {
  type = "sine";
  frequency = new FakeParam();
  detune = new FakeParam();
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  /** What the next context starts as: "running" after a click, "suspended" before one. */
  static initialState: AudioContextState = "running";
  state: AudioContextState = FakeAudioContext.initialState;
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  readonly oscillators: FakeOscillator[] = [];
  readonly sources: FakeSource[] = [];
  resumes = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }
  resume() {
    this.resumes++;
    this.state = "running";
    return Promise.resolve();
  }
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: "lowpass", frequency: new FakeParam(), Q: new FakeParam() });
  }
  createConvolver() {
    return Object.assign(new FakeNode(), { buffer: null as unknown });
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), {
      threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam(),
    });
  }
  createOscillator() {
    const o = new FakeOscillator();
    this.oscillators.push(o);
    return o;
  }
  createBufferSource() {
    const s = Object.assign(new FakeSource(), { buffer: null as unknown, loop: false });
    this.sources.push(s);
    return s;
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
}


// The sound module keeps its audio context at module level, so each test loads fresh copies of it and the toggle.
let S: typeof import("../audio/scotriSound");
let SoundToggle: typeof import("./SoundToggle").SoundToggle;

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  S = await import("../audio/scotriSound");
  ({ SoundToggle } = await import("./SoundToggle"));
  FakeAudioContext.instances = [];
  FakeAudioContext.initialState = "running";
  vi.stubGlobal("AudioContext", FakeAudioContext);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const mark = () => screen.getByRole("button", { name: /^Sound:/ }).querySelector("svg") as SVGSVGElement;

describe("SoundToggle", () => {
  it("shows the current mode and switches it from the menu, with a preview", () => {
    render(<SoundToggle />);
    const trigger = screen.getByRole("button", { name: "Sound: Alerts only" });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitemradio", { name: /All sounds/ }));
    expect(S.soundMode()).toBe("all");
    expect(localStorage.getItem("scotri.soundMode")).toBe("all");
    expect(screen.getByRole("button", { name: "Sound: All sounds" })).toBeTruthy();
    // the preview played, and the mark traced with it
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(mark().getAttribute("class")).toContain("scotri-trace");
  });

  it("turning sound off plays nothing", () => {
    render(<SoundToggle />);
    fireEvent.click(screen.getByRole("button", { name: /^Sound:/ }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Off/ }));
    expect(S.soundMode()).toBe("off");
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("animates the mark with each cue, then returns it to rest", () => {
    vi.useFakeTimers();
    render(<SoundToggle />);
    expect(mark().getAttribute("class") ?? "").not.toContain("scotri-");
    act(() => void S.playCue("question"));
    expect(mark().getAttribute("class")).toContain("scotri-heartbeat");
    act(() => void S.playCue("gate"));
    expect(mark().getAttribute("class")).toContain("scotri-settle");
    act(() => vi.advanceTimersByTime(2000));
    expect(mark().getAttribute("class") ?? "").not.toContain("scotri-");
  });
});
