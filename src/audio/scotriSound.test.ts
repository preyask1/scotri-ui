// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CueId } from "./scotriSound";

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


// The module keeps its audio context and rotations at module level, so each test loads a fresh copy.
let S: typeof import("./scotriSound");

const CUES: CueId[] = ["runStarted", "queued", "step", "question", "revising", "successConfirmed", "successNotABug", "successInconclusive", "gate"];

beforeEach(async () => {
  localStorage.clear();
  vi.resetModules();
  S = await import("./scotriSound");
  FakeAudioContext.instances = [];
  FakeAudioContext.initialState = "running";
  vi.stubGlobal("AudioContext", FakeAudioContext);
});
afterEach(() => vi.unstubAllGlobals());

const lastContext = () => FakeAudioContext.instances.at(-1) as FakeAudioContext;

describe("sound mode", () => {
  it("defaults to alerts only and is stored under scotri.soundMode", () => {
    expect(S.soundMode()).toBe("completion");
    S.setSoundMode("all");
    expect(localStorage.getItem("scotri.soundMode")).toBe("all");
    expect(S.soundMode()).toBe("all");
  });

  it("reads an unknown stored value as the default", () => {
    localStorage.setItem("scotri.soundMode", "loud");
    expect(S.soundMode()).toBe("completion");
  });


});

describe("playCue", () => {
  it("plays nothing, and never makes an AudioContext, when off", () => {
    S.setSoundMode("off");
    for (const cue of CUES) expect(S.playCue(cue)).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(0);
  });


  it("in all sounds, plays a step at most once every 1.5 s", () => {
    S.setSoundMode("all");
    expect(S.playCue("step", { now: 10_000 })).toBe(true);
    expect(S.playCue("step", { now: 10_000 + 400 })).toBe(false);
    expect(S.playCue("step", { now: 10_000 + 1500 - 1 })).toBe(false);
    expect(S.playCue("step", { now: 10_000 + 1500 })).toBe(true);
    // other cues are not debounced
    expect(S.playCue("revising", { now: 10_000 + 1500 })).toBe(true);
    expect(S.playCue("revising", { now: 10_000 + 1500 })).toBe(true);
  });

  it("tells listeners which cue played and the mark motion that goes with it", () => {
    S.setSoundMode("all");
    const seen: string[] = [];
    const off = S.onCue((e) => seen.push(`${e.cue}:${e.motion}:${e.seconds > 0}`));
    S.playCue("runStarted");
    S.playCue("question");
    S.playCue("gate");
    off();
    S.playCue("queued");
    expect(seen).toEqual(["runStarted:trace:true", "question:heartbeat:true", "gate:settle:true"]);
  });

  it("queues nothing on a context the browser hasn't let start (it would all play on the next click)", () => {
    FakeAudioContext.initialState = "suspended";
    expect(S.playCue("successConfirmed")).toBe(false);
    expect(lastContext().oscillators).toHaveLength(0);
  });

  it("a forced preview plays in any mode and wakes a suspended context", () => {
    S.setSoundMode("off");
    FakeAudioContext.initialState = "suspended";
    expect(S.playCue("successConfirmed", { force: true })).toBe(true);
    expect(lastContext().resumes).toBe(1);
    expect(lastContext().oscillators.length).toBeGreaterThan(0);
  });

  it("stays quiet without throwing where Web Audio is missing", () => {
    vi.stubGlobal("AudioContext", undefined);
    expect(S.playCue("gate")).toBe(false);
  });


});



describe("helpers", () => {

  it("holds looping motions while the sound lasts and one-shots for their own length", () => {
    expect(S.motionHoldMs("heartbeat", 0.3)).toBe(2400);
    expect(S.motionHoldMs("aperture", 3)).toBe(3800);
    expect(S.motionHoldMs("settle", 3)).toBe(1800);
    expect(S.motionHoldMs("trace", 0.5)).toBe(1800);
  });

  it("wakes audio on the first click while sound is on, then stops listening", async () => {
    FakeAudioContext.initialState = "suspended";
    const stop = S.unlockAudioOnGesture();
    window.dispatchEvent(new Event("pointerdown"));
    await Promise.resolve();
    await Promise.resolve();
    expect(lastContext().state).toBe("running");
    window.dispatchEvent(new Event("pointerdown"));
    expect(FakeAudioContext.instances).toHaveLength(1);
    stop();
  });

  it("makes no AudioContext on a click while sound is off", () => {
    S.setSoundMode("off");
    const stop = S.unlockAudioOnGesture();
    window.dispatchEvent(new Event("keydown"));
    expect(FakeAudioContext.instances).toHaveLength(0);
    stop();
  });
});

describe("the click ripple", () => {
  const lastContextAfter = (play: () => void) => {
    play();
    return lastContext();
  };

  it("plays in the default mode, and stops every node by the end of the wave", () => {
    expect(S.playRipple()).toBe(true);
    const c = lastContext();
    expect(c.oscillators.length).toBeGreaterThan(0);
    for (const s of [...c.oscillators, ...c.sources]) {
      expect(s.started).not.toBeNull();
      expect(s.stopped).not.toBeNull();
      expect(s.stopped as number).toBeLessThanOrEqual(1.4 + 0.1);
    }
  });

  it("stays silent, and makes no context, when sound is off", () => {
    S.setSoundMode("off");
    expect(S.playRipple()).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it("builds its room once and reuses it for every drop", () => {
    const c = lastContextAfter(() => S.playRipple());
    const made = vi.spyOn(c, "createConvolver");
    S.playRipple();
    S.playRipple();
    expect(made).not.toHaveBeenCalled();
  });

  it("doesn't tell the mark: it is the person's own click, not a cue", () => {
    const heard = vi.fn();
    S.onCue(heard);
    S.playRipple();
    expect(heard).not.toHaveBeenCalled();
  });
});
