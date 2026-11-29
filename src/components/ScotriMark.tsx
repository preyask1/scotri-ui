// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/**
 * The Scotri mark: an open lens. Two arcs that never quite meet (the second is the first turned 180°
 * about the centre) and one solid point, the pupil. Geometry and optical steps per docs/brand/README.md;
 * never stretched, shadowed or gradient-filled.
 *
 * Below 32 px the stroke and the pupil grow (the seam and the pupil are the first things lost);
 * the geometry itself never changes.
 */
const ARCS = ["M14.5 16.2 Q 27 7.5 41 24", "M33.5 31.8 Q 21 40.5 7 24"] as const;

function opticalParams(size: number) {
  if (size <= 16) return { strokeWidth: 6, pupil: 5.2 };
  if (size <= 24) return { strokeWidth: 5.2, pupil: 4.6 };
  if (size <= 32) return { strokeWidth: 4.6, pupil: 4.1 };
  return { strokeWidth: 4, pupil: 3.6 };
}

export type ScotriMarkState = "trace" | "scan" | "aperture" | "heartbeat" | "queued" | "breathe" | "settle";

interface ScotriMarkProps {
  size?: number;
  className?: string;
  /**
   * Loading state per the brand motion spec (src/styles/scotri-motion.css). Omit for the static mark.
   * "scan" is the default working state (the arcs turn a half turn about the centre); "aperture"
   * narrows the arcs (reading); "heartbeat" beats the pupil and sends a ring outward; "queued" is the
   * stepped, dimmed wait; "breathe" grows the pupil in Verified and shrinks it in Danger (waiting on a
   * response); "trace" and "settle" are one-shot boot and done.
   */
  state?: ScotriMarkState;
  /**
   * Tints the pupil for backend reachability (Verified when reachable, Danger when not). Omit, or pass
   * null, for the plain mark. Ignored while `state="breathe"`, which carries the same meaning itself.
   */
  healthy?: boolean | null;
  /** Accessible name. Omit when the mark sits beside visible text, and it is hidden from AT. */
  title?: string;
}

export function ScotriMark({ size = 24, className = "", state, healthy, title }: ScotriMarkProps) {
  const { strokeWidth, pupil } = opticalParams(size);
  const pupilClass =
    healthy != null && state !== "breathe"
      ? healthy
        ? "fill-verified dark:fill-verified-dark"
        : "fill-danger dark:fill-danger-dark"
      : "fill-current";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={[state ? `scotri-anim scotri-${state}` : "", className].filter(Boolean).join(" ")}
    >
      {state === "heartbeat" && (
        <circle cx={24} cy={24} r={pupil} className="halo stroke-verified dark:stroke-verified-dark" strokeWidth={1.6} />
      )}
      <g className="arcs">
        {ARCS.map((d) => (
          <path key={d} d={d} pathLength={100} strokeDasharray="100 110" />
        ))}
      </g>
      <circle cx={24} cy={24} r={pupil} stroke="none" className={`pupil ${pupilClass}`} />
    </svg>
  );
}
