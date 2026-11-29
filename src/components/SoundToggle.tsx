// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useEffect, useState } from "react";
import type { CueEvent, SoundMode } from "../audio/scotriSound";
import { motionHoldMs, onCue, playCue, setSoundMode, unlockAudioOnGesture, useSoundMode } from "../audio/scotriSound";
import { Dropdown } from "./Dropdown";
import { ScotriMark } from "./ScotriMark";
import type { ScotriMarkState } from "./ScotriMark";

const LABELS: Record<SoundMode, string> = { off: "Off", completion: "Alerts only", all: "All sounds" };

/**
 * The top bar's sound control. Its icon is the Scotri mark, which plays each cue's
 * motion as the cue sounds: a question beats, a finished answer settles, a step scans.
 */
export function SoundToggle() {
  const mode = useSoundMode();
  const [motion, setMotion] = useState<{ state: ScotriMarkState; n: number } | null>(null);

  useEffect(() => unlockAudioOnGesture(), []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onCue((e: CueEvent) => {
      clearTimeout(timer);
      // a new key remounts the mark, so the same one-shot motion plays again for a second cue
      setMotion((m) => ({ state: e.motion, n: (m?.n ?? 0) + 1 }));
      timer = setTimeout(() => setMotion(null), motionHoldMs(e.motion, e.seconds));
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, []);

  const choose = (next: SoundMode) => {
    setSoundMode(next);
    // let the person hear what they picked; the click itself unlocks the browser's audio
    if (next !== "off") playCue(next === "all" ? "runStarted" : "successConfirmed", { force: true });
  };

  return (
    <Dropdown
      label={`Sound: ${LABELS[mode]}`}
      triggerClassName={`icon-btn ${mode === "off" ? "opacity-55" : ""}`}
      trigger={<ScotriMark key={motion?.n ?? 0} size={22} state={motion?.state} />}
      items={[
        { icon: "soundOff", label: "Off", hint: "No sounds", selected: mode === "off", onSelect: () => choose("off") },
        {
          icon: "bell",
          label: "Alerts only",
          hint: "A question for you, a finished answer, a refusal",
          selected: mode === "completion",
          onSelect: () => choose("completion"),
        },
        {
          icon: "sound",
          label: "All sounds",
          hint: "Also start, queue, steps and answer checks",
          selected: mode === "all",
          onSelect: () => choose("all"),
        },
      ]}
    />
  );
}
