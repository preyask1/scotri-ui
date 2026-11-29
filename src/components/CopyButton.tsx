// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useState } from "react";
import { writeRich } from "../clipboard";
import type { RichClip } from "../clipboard";
import { Icon } from "./ui";

/**
 * Small button that copies to the clipboard and briefly confirms. With `getRich` it writes both
 * HTML and plain text, so a paste into Outlook/Word keeps formatting and tables, and a paste into
 * Excel lands in cells.
 */
export function CopyButton({
  text,
  label,
  className = "",
  getRich,
}: {
  text: string;
  label: string;
  className?: string;
  getRich?: () => RichClip;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    let ok: boolean;
    if (getRich) ok = await writeRich(getRich());
    else {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) return; // clipboard unavailable (insecure context / denied) — nothing useful to do
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 pointer-coarse:py-2.5 transition-colors hover:bg-fg/[0.07] hover:text-fg ${
        copied ? "text-ok" : ""
      } ${className}`}
    >
      <Icon name={copied ? "check" : "copy"} className="h-3.5 w-3.5" />
      {copied ? "Copied" : label}
    </button>
  );
}
