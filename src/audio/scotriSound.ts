// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ScotriMarkState } from "../components/ScotriMark";
import { choicePref } from "../components/backgroundPrefs";

/**
 * Sound cues: short, synthesized, no audio files. Every situation
 * has its own instrument and its own spoken-ish expressions. A cue rotates through its
 * instrument and expressions in shuffled order, never the same one twice in a row.
 *
 * Three modes, kept in localStorage under `scotri.soundMode`:
 *   off         nothing plays, and no AudioContext is ever created
 *   completion  (default) only a question asked, a finished answer and a refusal
 *   all         every cue, with `step` at most once every STEP_DEBOUNCE_MS
 */

const SOUND_MODES = ["off", "completion", "all"] as const;
export type SoundMode = (typeof SOUND_MODES)[number];

const modePref = choicePref<SoundMode>("scotri.soundMode", SOUND_MODES, "completion");
export const soundMode = modePref.get;
export const setSoundMode = modePref.set;
export const useSoundMode = modePref.use;

export type CueId =
  | "runStarted"
  | "queued"
  | "step"
  | "question"
  | "revising"
  | "successConfirmed"
  | "successNotABug"
  | "successInconclusive"
  | "gate";

/** The mark's motion state that plays with each cue. */
const CUE_MOTION: Record<CueId, ScotriMarkState> = {
  runStarted: "trace",
  queued: "queued",
  step: "scan",
  question: "heartbeat",
  revising: "aperture",
  successConfirmed: "settle",
  successNotABug: "settle",
  successInconclusive: "settle",
  gate: "settle",
};

/** The cues "Alerts only" plays: the moments that want the person back. */
const ALERT_CUES: ReadonlySet<CueId> = new Set<CueId>([
  "question",
  "successConfirmed",
  "successNotABug",
  "successInconclusive",
  "gate",
]);

const STEP_DEBOUNCE_MS = 1500;

const cueAllowed = (mode: SoundMode, cue: CueId): boolean =>
  mode === "all" || (mode === "completion" && ALERT_CUES.has(cue));

// ---- The approved preset (audition page, version 3) ---------------------------------------------

const PRESET = { volume: 60, pitchShift: 0, warmthHz: 4200, decayMs: 420, voiceSize: 115, voiceLevel: 80 } as const;

/** [note, start offset s, gain, share of the decay]. */
type Note = readonly [string, number, number, number];

const NOTES: Record<CueId, readonly Note[]> = {
  runStarted: [["E5", 0, 0.55, 1], ["C5", 0.11, 0.55, 1], ["A4", 0.22, 0.58, 1], ["E4", 0.33, 0.62, 1.5]],
  queued: [["C4", 0, 0.5, 0.8], ["C4", 0.19, 0.36, 0.9]],
  step: [["G5", 0, 0.16, 1]],
  question: [["A4", 0, 0.5, 0.9], ["E5", 0.15, 0.55, 1.5]],
  revising: [["D5", 0, 0.42, 0.7], ["F#5", 0.09, 0.38, 0.7], ["D5", 0.3, 0.28, 0.7], ["F#5", 0.39, 0.26, 1.1]],
  successConfirmed: [["C5", 0, 0.45, 0.9], ["E5", 0.09, 0.45, 0.9], ["G5", 0.18, 0.47, 0.9], ["C6", 0.3, 0.5, 2]],
  successNotABug: [["G4", 0, 0.5, 0.8], ["C5", 0.13, 0.55, 1.6]],
  successInconclusive: [["C4", 0, 0.4, 1.7], ["D4", 0.025, 0.34, 1.7], ["G4", 0.05, 0.36, 1.7]],
  gate: [["F3", 0, 0.7, 0.55], ["C3", 0.12, 0.8, 0.7]],
};

interface Overtone {
  /** frequency ratio */ r: number;
  /** amplitude */ a: number;
  /** share of the note's decay */ d?: number;
  w?: OscillatorType;
  /** detune, cents */ c?: number;
}

interface Timbre {
  name: string;
  partials: Overtone[];
  att?: number;
  /** decay multiplier */ ring?: number;
  /** fixed note length (s), for micro-ticks */ fixed?: number;
  /** low-pass sweep, in multiples of the note frequency */ lp?: { from: number; to: number; q?: number; at?: number };
  vib?: { rate: number; depth: number };
  noise?: { f: number; q: number; d: number; a: number };
  gain?: number;
}

/** One instrument per situation, as picked: none is shared, so each cue is known by its sound. */
const TIMBRES: Record<CueId, Timbre> = {
  runStarted: {
    name: "Kalimba", ring: 0.9, noise: { f: 3000, q: 1, d: 0.01, a: 0.1 },
    partials: [{ r: 1, a: 1 }, { r: 5.9, a: 0.18, d: 0.12 }, { r: 2.01, a: 0.12, d: 0.4 }],
  },
  queued: {
    name: "Woodblock", ring: 0.5, noise: { f: 1200, q: 2, d: 0.015, a: 0.25 },
    partials: [{ r: 1, a: 1, d: 0.35 }, { r: 2.6, a: 0.35, d: 0.2 }],
  },
  step: {
    name: "Clockwork", fixed: 0.02, noise: { f: 4500, q: 3, d: 0.008, a: 0.4 },
    partials: [{ r: 2, a: 0.6 }, { r: 5.3, a: 0.3 }],
  },
  question: {
    name: "Ocarina", att: 0.035, vib: { rate: 5, depth: 10 }, noise: { f: 1800, q: 0.8, d: 0.08, a: 0.06 },
    partials: [{ r: 1, a: 1 }, { r: 2, a: 0.08 }],
  },
  revising: {
    name: "Vibraphone", ring: 1.6,
    partials: [{ r: 1, a: 1 }, { r: 4, a: 0.2, d: 0.3 }],
  },
  successConfirmed: {
    name: "Celesta", ring: 1.3, noise: { f: 5000, q: 1, d: 0.006, a: 0.08 },
    partials: [{ r: 1, a: 1 }, { r: 2, a: 0.3, d: 0.5 }, { r: 4, a: 0.15, d: 0.25 }],
  },
  successNotABug: {
    name: "Wind chime", ring: 2.2, gain: 0.6,
    partials: [{ r: 2, a: 1 }, { r: 2, a: 0.6, c: 7 }, { r: 5.4, a: 0.2, d: 0.4 }],
  },
  successInconclusive: {
    name: "Tape wobble", ring: 1.4, vib: { rate: 1.6, depth: 22 }, lp: { from: 3, to: 2 },
    partials: [{ r: 1, a: 1, w: "triangle" }],
  },
  gate: {
    name: "Cello pizz", ring: 0.8, gain: 0.85, lp: { from: 8, to: 1.2, q: 2, at: 0.3 },
    partials: [{ r: 1, a: 0.9, w: "sawtooth" }],
  },
};
/** The vibraphone's motor tremolo, the one timbre that needs it. */
const TREMOLO: Partial<Record<CueId, { rate: number; depth: number }>> = { revising: { rate: 7, depth: 0.5 } };

// ---- Expressions: a tiny formant voice ------------------------------------------------------------

type Vowel = "a" | "e" | "i" | "o" | "u" | "uh" | "m";
type Seg =
  /** voiced vowel: v is one vowel or a glide [[share, vowel]], p a pitch contour [[share, semitones]] around E4 */
  | { k: "v"; t: number; d: number; v: Vowel | [number, Vowel][]; p: [number, number][]; g: number; breath?: number; vib?: number }
  /** noise through a band-pass: h, s, and t/k/p/g/d clicks */
  | { k: "n"; t: number; d: number; f: number; q: number; g: number }
  | { k: "knock"; t: number; g?: number }
  | { k: "blip"; t: number; f0: number; f1: number; d: number; g: number };

const H = (t: number, d = 0.06, g = 0.25): Seg => ({ k: "n", t, d, f: 1400, q: 0.7, g });
const CLICK = (t: number, g = 0.28, f = 3500): Seg => ({ k: "n", t, d: 0.014, f, q: 1.2, g });
const S = (t: number, d = 0.08, g = 0.12, f = 5200): Seg => ({ k: "n", t, d, f, q: 1.6, g });
const v = (t: number, d: number, vw: Vowel | [number, Vowel][], p: [number, number][], g = 0.55, extra: { breath?: number; vib?: number } = {}): Seg =>
  ({ k: "v", t, d, v: vw, p, g, ...extra });

/** Every expression in the approved rotations; no word belongs to two situations. */
const EXPRESSIONS: Record<CueId, Record<string, Seg[]>> = {
  runStarted: {
    ooh: [v(0, 0.4, [[0, "u"], [1, "o"]], [[0, -2], [0.55, 3], [1, 1]])],
    hup: [H(0, 0.05, 0.3), v(0.04, 0.15, "uh", [[0, 2], [1, 4]]), CLICK(0.2, 0.14, 900)],
    letsGo: [v(0, 0.1, "e", [[0, 2], [1, 3]], 0.5), S(0.1, 0.06), CLICK(0.17, 0.2, 1200), v(0.18, 0.26, [[0, "o"], [1, "u"]], [[0, 5], [1, 7]], 0.55)],
    okay: [v(0, 0.12, "o", [[0, 0], [1, 1]], 0.5), CLICK(0.13, 0.22, 1800), v(0.15, 0.24, [[0, "e"], [1, "i"]], [[0, 4], [1, 5]], 0.42)],
  },
  queued: {
    hmmMm: [v(0, 0.26, "m", [[0, 0], [1, -1]], 0.6), v(0.33, 0.36, "m", [[0, -1], [1, -5]], 0.5)],
    hooHum: [H(0, 0.08, 0.2), v(0.05, 0.3, [[0, "u"], [1, "o"]], [[0, 2], [1, 0]], 0.45, { breath: 0.14 }), v(0.4, 0.36, "m", [[0, -1], [1, -4]], 0.45)],
    zzz: [v(0, 0.5, "m", [[0, -7], [1, -8]], 0.6, { breath: 0.35 }), S(0, 0.5, 0.09, 4200), v(0.65, 0.55, "m", [[0, -8], [1, -9]], 0.55, { breath: 0.35 }), S(0.65, 0.55, 0.08, 4200)],
    tumTiTum: [CLICK(0, 0.08, 2500), v(0.01, 0.14, "m", [[0, 0], [1, 0]], 0.5), CLICK(0.18, 0.07, 2500), v(0.19, 0.1, "m", [[0, 2], [1, 2]], 0.45), CLICK(0.32, 0.08, 2500), v(0.33, 0.26, "m", [[0, -1], [1, -3]], 0.5)],
  },
  step: {
    tk: [{ k: "n", t: 0, d: 0.012, f: 2600, q: 3, g: 0.22 }],
    blip: [{ k: "blip", t: 0, f0: 880, f1: 1320, d: 0.045, g: 0.12 }],
    pop: [{ k: "blip", t: 0, f0: 700, f1: 260, d: 0.035, g: 0.16 }],
    tickTock: [{ k: "n", t: 0, d: 0.012, f: 3200, q: 4, g: 0.3 }, { k: "n", t: 0.12, d: 0.012, f: 2100, q: 4, g: 0.26 }],
  },
  question: {
    hmmQ: [H(0, 0.05, 0.18), v(0.03, 0.38, "m", [[0, 0], [0.45, 0], [1, 5]], 0.6)],
    huh: [H(0, 0.07, 0.3), v(0.05, 0.3, "uh", [[0, -1], [0.3, -1], [1, 6]], 0.6)],
    knock: [{ k: "knock", t: 0 }, { k: "knock", t: 0.18 }],
    psst: [CLICK(0, 0.3, 1000), S(0.02, 0.22, 0.38), CLICK(0.26, 0.25, 3500)],
    ahem: [v(0, 0.1, "a", [[0, 0], [1, 0]], 0.45), H(0.1, 0.05, 0.2), v(0.13, 0.24, [[0, "e"], [0.5, "m"], [1, "m"]], [[0, 1], [1, 4]], 0.5)],
  },
  revising: {
    hmmThink: [v(0, 0.75, "m", [[0, 0], [0.3, 1], [0.65, -0.5], [1, 0]], 0.5, { vib: 0.025 })],
    uhh: [v(0, 0.45, "uh", [[0, 0], [1, -1.5]], 0.5)],
    uhHuh: [v(0, 0.14, "uh", [[0, 0], [1, 0]], 0.5), H(0.16, 0.04, 0.2), v(0.19, 0.22, "uh", [[0, 2], [1, 3]], 0.5)],
    counting: [v(0, 0.1, "m", [[0, 0], [1, 0]], 0.5), v(0.15, 0.1, "m", [[0, 2], [1, 2]], 0.5), v(0.3, 0.14, "m", [[0, 4], [1, 4]], 0.5)],
  },
  successConfirmed: {
    tada: [CLICK(0), v(0.01, 0.13, "a", [[0, 0], [1, 0]], 0.5), CLICK(0.17, 0.2, 2200), v(0.18, 0.42, "a", [[0, 5], [0.7, 5], [1, 4]], 0.48, { vib: 0.02 })],
    aha: [v(0, 0.12, "a", [[0, 0], [1, -1]], 0.5), H(0.13, 0.05, 0.25), v(0.16, 0.3, "a", [[0, 4], [1, 2]], 0.6)],
    yay: [v(0, 0.45, [[0, "i"], [0.4, "e"], [1, "i"]], [[0, 0], [0.5, 5], [1, 7]], 0.32)],
    wooHoo: [v(0, 0.18, "u", [[0, 0], [1, 4]], 0.5), H(0.2, 0.05, 0.2), v(0.23, 0.3, "u", [[0, 7], [0.6, 9], [1, 8]], 0.55)],
    gotIt: [CLICK(0, 0.2, 1300), v(0.01, 0.12, "o", [[0, 2], [1, 2]], 0.5), CLICK(0.14, 0.18, 3800), v(0.16, 0.12, "i", [[0, 5], [1, 5]], 0.5), CLICK(0.29, 0.15, 3800)],
  },
  successNotABug: {
    phew: [{ k: "n", t: 0, d: 0.2, f: 2500, q: 0.6, g: 0.18 }, v(0.16, 0.32, [[0, "i"], [1, "u"]], [[0, 3], [1, -3]], 0.45, { breath: 0.15 })],
    ahh: [v(0, 0.6, "a", [[0, 4], [1, -4]], 0.45, { breath: 0.2 })],
    ohGood: [v(0, 0.16, "o", [[0, 2], [1, 1]], 0.5), CLICK(0.24, 0.18, 1200), v(0.25, 0.26, "u", [[0, 2], [1, 0]], 0.5), CLICK(0.52, 0.12, 2500)],
    mmHmm: [v(0, 0.16, "m", [[0, 0], [1, 0]], 0.55), H(0.19, 0.04, 0.14), v(0.21, 0.26, "m", [[0, 4], [1, 5]], 0.55)],
  },
  successInconclusive: {
    meh: [v(0, 0.38, [[0, "m"], [0.18, "e"], [1, "e"]], [[0, 0], [1, -1]], 0.4)],
    eh: [v(0, 0.3, "e", [[0, 0], [0.5, 0], [1, 2]], 0.5)],
    dunno: [CLICK(0, 0.15, 1500), v(0.01, 0.12, "uh", [[0, 2], [1, 2]], 0.5), v(0.15, 0.3, [[0, "m"], [0.2, "o"], [1, "o"]], [[0, 0], [0.6, -1], [1, 1]], 0.5)],
    welp: [v(0, 0.26, [[0, "u"], [0.3, "e"], [1, "e"]], [[0, 1], [1, -1]], 0.5), CLICK(0.28, 0.14, 1000)],
  },
  gate: {
    uhOh: [v(0, 0.16, "uh", [[0, 3], [1, 3]], 0.6), v(0.24, 0.32, "o", [[0, 0], [1, -2]], 0.6)],
    nuhUh: [v(0, 0.17, [[0, "m"], [0.25, "uh"]], [[0, 2], [1, 2]], 0.55), v(0.24, 0.26, "uh", [[0, -1], [1, -3]], 0.55)],
    oops: [v(0, 0.2, [[0, "u"], [1, "uh"]], [[0, 4], [1, 1]], 0.42), CLICK(0.2, 0.15, 1000), S(0.23, 0.09, 0.12, 5500)],
    ahAh: [v(0, 0.12, "a", [[0, 3], [1, 3]], 0.5), v(0.2, 0.18, "a", [[0, 0], [1, -1]], 0.5)],
    hey: [H(0, 0.06, 0.3), v(0.04, 0.24, [[0, "e"], [1, "i"]], [[0, 2], [1, 0]], 0.5)],
  },
};

/** What each cue rotates through: "tone" (its instrument) and every one of its expressions, as approved. */
const ROTATION = {} as Record<CueId, readonly string[]>;
for (const cue of Object.keys(EXPRESSIONS) as CueId[]) ROTATION[cue] = ["tone", ...Object.keys(EXPRESSIONS[cue])];

const VOWELS: Record<Vowel, readonly (readonly [number, number])[]> = {
  a: [[800, 1], [1200, 0.5], [2800, 0.18]],
  e: [[480, 1], [1800, 0.42], [2600, 0.2]],
  i: [[300, 1], [2300, 0.35], [3000, 0.2]],
  o: [[450, 1], [800, 0.55], [2800, 0.1]],
  u: [[320, 1], [750, 0.35], [2500, 0.06]],
  uh: [[620, 1], [1200, 0.45], [2500, 0.15]],
  m: [[260, 1], [1100, 0.06], [2400, 0.02]],
};
const BANDWIDTH = [90, 120, 170];
/** Open vowels pass less of the source than a hum does; measured on the audition page. */
const VOWEL_LOUDNESS: Record<Vowel, number> = { a: 2.2, e: 1.9, uh: 1.8, o: 1.3, i: 1.1, u: 1, m: 0.75 };

// ---- Engine -------------------------------------------------------------------------------------------

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let voiceBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

type AudioContextCtor = new () => AudioContext;
const contextClass = (): AudioContextCtor | undefined =>
  (globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }).AudioContext ??
  (globalThis as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;

/** The shared context and its output chain, made on first use; null where Web Audio is missing. */
function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = contextClass();
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  master = ctx.createGain();
  master.gain.value = (PRESET.volume / 100) ** 2 * 0.9; // squared: a perceptual taper
  const warmth = ctx.createBiquadFilter();
  warmth.type = "lowpass";
  warmth.Q.value = 0.5;
  warmth.frequency.value = PRESET.warmthHz;
  const limiter = ctx.createDynamicsCompressor(); // a safety net: never clip, never shout
  limiter.threshold.value = -14;
  limiter.knee.value = 12;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  master.connect(warmth);
  warmth.connect(limiter);
  limiter.connect(ctx.destination);
  voiceBus = ctx.createGain();
  voiceBus.gain.value = PRESET.voiceLevel / 100;
  voiceBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  return ctx;
}

const SEMI: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
function noteHz(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  const semis = SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12 + PRESET.pitchShift;
  return 440 * 2 ** (semis / 12);
}

function env(c: AudioContext, t: number, attack: number, dur: number, peak: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
  return g;
}

function noiseSource(c: AudioContext, t: number, d: number): AudioBufferSourceNode {
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  src.start(t, Math.random() * 0.5);
  src.stop(t + d + 0.05);
  return src;
}

function band(c: AudioContext, type: BiquadFilterType, f: number, q: number): BiquadFilterNode {
  const b = c.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

/** One note of an instrument; returns how long it sounds (s). */
function instrument(c: AudioContext, out: AudioNode, rec: Timbre, f: number, t: number, dur: number, g: number, trem?: { rate: number; depth: number }): number {
  const d = rec.fixed ?? dur * (rec.ring ?? 1);
  const att = rec.att ?? 0.003;
  const stopAt = t + att + d + 0.05;
  const amp = c.createGain();
  amp.gain.value = g * (rec.gain ?? 1);
  let tail: AudioNode = amp;
  if (trem) {
    const tg = c.createGain();
    tg.gain.value = 1 - trem.depth / 2;
    const lfo = c.createOscillator();
    lfo.frequency.value = trem.rate;
    const depth = c.createGain();
    depth.gain.value = trem.depth / 2;
    lfo.connect(depth);
    depth.connect(tg.gain);
    lfo.start(t);
    lfo.stop(stopAt);
    amp.connect(tg);
    tail = tg;
  }
  tail.connect(out);
  let dest: AudioNode = amp;
  if (rec.lp) {
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = rec.lp.q ?? 0.7;
    lp.frequency.setValueAtTime(Math.min(f * rec.lp.from, 16000), t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(Math.max(f * rec.lp.to, 120), 16000), t + att + d * (rec.lp.at ?? 0.6));
    lp.connect(amp);
    dest = lp;
  }
  let vibrato: GainNode | null = null;
  if (rec.vib) {
    const lfo = c.createOscillator();
    lfo.frequency.value = rec.vib.rate;
    vibrato = c.createGain();
    vibrato.gain.value = rec.vib.depth;
    lfo.connect(vibrato);
    lfo.start(t);
    lfo.stop(stopAt);
  }
  for (const p of rec.partials) {
    const pf = f * p.r;
    if (pf > 16000) continue;
    const o = c.createOscillator();
    o.type = p.w ?? "sine";
    o.frequency.value = pf;
    o.detune.value = p.c ?? 0;
    if (vibrato) vibrato.connect(o.detune);
    const e = env(c, t, att, Math.max(0.01, d * (p.d ?? 1)), p.a);
    o.connect(e);
    e.connect(dest);
    o.start(t);
    o.stop(stopAt);
  }
  if (rec.noise) {
    const n = rec.noise;
    const bp = band(c, "bandpass", n.f, n.q);
    const e = env(c, t, Math.min(0.004, n.d / 3), n.d, n.a);
    noiseSource(c, t, n.d).connect(bp);
    bp.connect(e);
    e.connect(amp);
  }
  return att + d;
}

function segNoise(c: AudioContext, out: AudioNode, t: number, s: { d: number; f: number; q: number; g: number }) {
  const bp = band(c, "bandpass", s.f, s.q);
  const e = env(c, t, Math.min(0.006, s.d / 3), s.d, s.g * 1.6);
  noiseSource(c, t, s.d).connect(bp);
  bp.connect(e);
  e.connect(out);
}

function segBlip(c: AudioContext, out: AudioNode, t: number, s: { f0: number; f1: number; d: number; g: number }) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(s.f0, t);
  o.frequency.exponentialRampToValueAtTime(s.f1, t + s.d);
  const e = env(c, t, 0.003, s.d, s.g);
  o.connect(e);
  e.connect(out);
  o.start(t);
  o.stop(t + s.d + 0.05);
}

/** A knuckle on wood: a falling low thump, a short woody resonance and a click. */
function segKnock(c: AudioContext, out: AudioNode, t: number, g = 0.7) {
  const thump = c.createOscillator();
  thump.frequency.setValueAtTime(190, t);
  thump.frequency.exponentialRampToValueAtTime(105, t + 0.06);
  const e1 = env(c, t, 0.002, 0.09, 0.75 * g);
  thump.connect(e1);
  e1.connect(out);
  thump.start(t);
  thump.stop(t + 0.15);
  const wood = c.createOscillator();
  wood.frequency.value = 430;
  const e2 = env(c, t, 0.001, 0.05, 0.22 * g);
  wood.connect(e2);
  e2.connect(out);
  wood.start(t);
  wood.stop(t + 0.1);
  segNoise(c, out, t, { d: 0.022, f: 1900, q: 1.4, g: 0.28 * g });
}

/** A sawtooth "glottis" with vibrato and breath, through three formant band-passes that glide between vowels. */
function segVoice(c: AudioContext, out: AudioNode, t: number, s: Extract<Seg, { k: "v" }>) {
  const base = noteHz("E4");
  const size = PRESET.voiceSize / 100;
  const d = s.d;
  const hz = (semi: number) => base * 2 ** (semi / 12);
  const glide: [number, Vowel][] = typeof s.v === "string" ? [[0, s.v]] : s.v;

  const src = c.createOscillator();
  src.type = "sawtooth";
  src.frequency.setValueAtTime(hz(s.p[0][1]), t);
  for (const [share, semi] of s.p.slice(1)) src.frequency.exponentialRampToValueAtTime(hz(semi), t + share * d);
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.3;
  const depth = c.createGain();
  depth.gain.value = base * (s.vib ?? 0.012);
  lfo.connect(depth);
  depth.connect(src.frequency);

  const input = c.createGain();
  src.connect(input);
  const breath = c.createGain();
  breath.gain.value = s.breath ?? 0.05;
  const hp = band(c, "highpass", 900, 0.7);
  noiseSource(c, t, d).connect(hp);
  hp.connect(breath);
  breath.connect(input);

  const peak = s.g * Math.max(...glide.map(([, vw]) => VOWEL_LOUDNESS[vw]));
  const amp = c.createGain(); // a soft onset and release: a voice, not a beep
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(peak, t + Math.min(0.03, d * 0.2));
  amp.gain.linearRampToValueAtTime(peak * 0.82, t + d * 0.8);
  amp.gain.linearRampToValueAtTime(0, t + d);
  amp.connect(out);

  for (let k = 0; k < 3; k++) {
    const F = (vw: Vowel) => VOWELS[vw][k][0] * size;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(F(glide[0][1]), t);
    bp.Q.value = VOWELS[glide[0][1]][k][0] / BANDWIDTH[k];
    const lvl = c.createGain();
    lvl.gain.setValueAtTime(VOWELS[glide[0][1]][k][1] * 1.4, t);
    for (const [share, vw] of glide.slice(1)) {
      bp.frequency.linearRampToValueAtTime(F(vw), t + share * d);
      lvl.gain.linearRampToValueAtTime(VOWELS[vw][k][1] * 1.4, t + share * d);
    }
    input.connect(bp);
    bp.connect(lvl);
    lvl.connect(amp);
  }
  src.start(t);
  lfo.start(t);
  src.stop(t + d + 0.05);
  lfo.stop(t + d + 0.05);
}

function playTone(c: AudioContext, cue: CueId): number {
  const t0 = c.currentTime + 0.03;
  const base = PRESET.decayMs / 1000;
  let end = 0;
  for (const [name, off, g, share] of NOTES[cue]) {
    end = Math.max(end, off + instrument(c, master as GainNode, TIMBRES[cue], noteHz(name), t0 + off, base * share, g, TREMOLO[cue]));
  }
  return end;
}

function playExpression(c: AudioContext, segs: Seg[]): number {
  const t0 = c.currentTime + 0.03;
  const out = voiceBus as GainNode;
  let end = 0;
  for (const s of segs) {
    if (s.k === "v") segVoice(c, out, t0 + s.t, s);
    else if (s.k === "n") segNoise(c, out, t0 + s.t, s);
    else if (s.k === "knock") segKnock(c, out, t0 + s.t, s.g);
    else segBlip(c, out, t0 + s.t, s);
    end = Math.max(end, s.t + ("d" in s ? s.d : 0.15));
  }
  return end;
}

// ---- Rotation: a shuffle bag per cue, never the same item twice in a row ----------------------------

const bags = new Map<CueId, string[]>();
const lastPlayed = new Map<CueId, string>();

function nextInRotation(cue: CueId, random: () => number = Math.random): string {
  let bag = bags.get(cue);
  if (!bag || bag.length === 0) {
    bag = [...ROTATION[cue]];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    // the bag is drawn from the end: keep the last item played away from the next draw
    if (bag.length > 1 && bag[bag.length - 1] === lastPlayed.get(cue)) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    bags.set(cue, bag);
  }
  const item = bag.pop() as string;
  lastPlayed.set(cue, item);
  return item;
}

// ---- Playing, and telling the mark ------------------------------------------------------------------

export interface CueEvent {
  cue: CueId;
  /** "tone" or an expression id */
  item: string;
  motion: ScotriMarkState;
  /** how long the sound lasts */
  seconds: number;
}

const listeners = new Set<(e: CueEvent) => void>();
/** Called each time a cue actually plays (the mark animates with it). Returns the unsubscribe. */
export function onCue(listener: (e: CueEvent) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

let lastStepAt = Number.NEGATIVE_INFINITY;

/**
 * Plays a cue if the sound mode allows it; true when it played. `force` skips the mode and the step
 * debounce: a preview the person just asked for. Outside a click the browser keeps a new context
 * suspended, so nothing is queued then: it would all play at once on the next click.
 */
export function playCue(cue: CueId, opts: { force?: boolean; now?: number } = {}): boolean {
  if (!opts.force && !cueAllowed(soundMode(), cue)) return false;
  const now = opts.now ?? Date.now();
  if (cue === "step" && !opts.force && now - lastStepAt < STEP_DEBOUNCE_MS) return false;
  const c = audio();
  if (!c) return false;
  if (c.state !== "running") {
    if (!opts.force) return false;
    void c.resume().catch(() => undefined);
  }
  if (cue === "step") lastStepAt = now;
  const item = nextInRotation(cue);
  let seconds: number;
  try {
    seconds = item === "tone" ? playTone(c, cue) : playExpression(c, EXPRESSIONS[cue][item]);
  } catch {
    return false; // a node the browser refused: stay quiet rather than break the app
  }
  const event: CueEvent = { cue, item, motion: CUE_MOTION[cue], seconds };
  listeners.forEach((l) => l(event));
  return true;
}

/** How long the mark holds a cue's motion: loops until the sound is over, one-shots their own length. */
export function motionHoldMs(motion: ScotriMarkState, seconds: number): number {
  const looping = motion === "scan" || motion === "queued" || motion === "heartbeat" || motion === "aperture";
  return looping ? Math.max(2400, Math.round(seconds * 1000) + 800) : 1800;
}

// ---- The background's click ripple ---------------------------------------------------------------

/** How long the drop takes to fade into the room. */
const RIPPLE_SECONDS = 1.4;

let room: ConvolverNode | null = null;

/**
 * Open air over the pond: barely a reverb, only a faint, dark trace of the far bank, so the drop
 * fades rather than stops. Noise dying away fast, different in each ear. Made once per context.
 */
function rippleRoom(c: AudioContext): ConvolverNode {
  if (room) return room;
  const len = Math.floor(c.sampleRate * RIPPLE_SECONDS);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.14));
  }
  room = c.createConvolver();
  room.buffer = ir;
  const dark = band(c, "lowpass", 1600, 0.5);
  const wet = c.createGain();
  wet.gain.value = 0.22;
  room.connect(dark);
  dark.connect(wet);
  wet.connect(master as GainNode);
  return room;
}

/**
 * A bubble's ring, the sound a drop really makes: a sine whose pitch shoots up as the bubble it
 * trapped shrinks, gone within about a tenth of a second.
 */
function bubble(c: AudioContext, out: AudioNode, t: number, hz: number, rise: number, gain: number, tau: number) {
  const o = c.createOscillator();
  o.frequency.setValueAtTime(hz, t);
  o.frequency.exponentialRampToValueAtTime(hz * rise, t + 0.05);
  const g = c.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.004);
  g.gain.setTargetAtTime(0, t + 0.004, tau);
  o.connect(g);
  g.connect(out);
  o.start(t);
  o.stop(t + 0.004 + tau * 8);
}

/**
 * The sound of a click's wave on the new-chat backdrop: a drop on a still pond. A soft splash, the
 * deep rising bloop of the bubble it traps, then a droplet or two falling back from the splash, in
 * open air; every drop a little different. Not a cue: it answers the
 * person's own click, so it plays in every mode but off, and the mark doesn't react to it. True
 * when it played.
 */
export function playRipple(random: () => number = Math.random): boolean {
  if (soundMode() === "off") return false;
  const c = audio();
  if (!c) return false;
  if (c.state !== "running") void c.resume().catch(() => undefined);
  const t = c.currentTime + 0.02;
  try {
    // dry and room share one soft filter: no glassy top
    const soft = band(c, "lowpass", 3800, 0.4);
    const dry = c.createGain();
    dry.gain.value = 0.8;
    soft.connect(dry);
    dry.connect(master as GainNode);
    soft.connect(rippleRoom(c));

    segNoise(c, soft, t, { d: 0.02, f: 1500, q: 0.7, g: 0.04 });
    // a big body of water: a lower, rounder bubble that rings a little longer
    bubble(c, soft, t + 0.008, 380 + random() * 180, 2 + random() * 0.6, 0.26, 0.045 + random() * 0.015);
    // the splash's droplets landing back, smaller and quieter
    const droplets = 1 + Math.floor(random() * 2);
    for (let i = 0; i < droplets; i++) {
      bubble(c, soft, t + 0.12 + i * 0.07 + random() * 0.08, 900 + random() * 500, 1.6, 0.05 - i * 0.015, 0.015);
    }
  } catch {
    return false; // a node the browser refused: stay quiet rather than break the app
  }
  return true;
}

/**
 * Browsers start audio only after a click or key press. The first one (while sound is on) wakes the
 * context, so a cue can play later when the tab is in the background. Returns the cleanup.
 */
export function unlockAudioOnGesture(): () => void {
  const wake = () => {
    if (soundMode() === "off") return;
    const c = audio();
    if (!c) return stop();
    if (c.state === "running") return stop();
    void c.resume().then(() => c.state === "running" && stop(), () => undefined);
  };
  const stop = () => {
    window.removeEventListener("pointerdown", wake, true);
    window.removeEventListener("keydown", wake, true);
  };
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("keydown", wake, true);
  return stop;
}
