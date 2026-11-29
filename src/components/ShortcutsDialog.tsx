// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { Modal } from "./SettingsModal";

const GROUPS: { title: string; rows: { keys: string[]; what: string }[] }[] = [
  {
    title: "Around the app",
    rows: [
      { keys: ["Ctrl", "K"], what: "Search conversations and run actions" },
      { keys: ["Ctrl", "B"], what: "Show or hide the sidebar" },
      { keys: ["Ctrl", "."], what: "Show or hide the Details panel (steps, files, context)" },
      { keys: ["?"], what: "Show this list" },
      { keys: ["Esc"], what: "Close a dialog or menu" },
    ],
  },
  {
    title: "Writing a message",
    rows: [
      { keys: ["Enter"], what: "Send" },
      { keys: ["Shift", "Enter"], what: "New line" },
      { keys: ["/"], what: "Insert a saved template (in an empty box)" },
      { keys: ["Tab"], what: "Next {placeholder} in an inserted template" },
      { keys: ["Ctrl", "B"], what: "Bold" },
      { keys: ["Ctrl", "I"], what: "Italic" },
      { keys: ["Ctrl", "E"], what: "Inline code" },
      { keys: ["Ctrl", "Shift", "E"], what: "Code block" },
      { keys: ["Ctrl", "Shift", "K"], what: "Link" },
      { keys: ["Ctrl", "Shift", "8"], what: "Bulleted list" },
    ],
  },
  {
    title: "Renaming",
    rows: [
      { keys: ["Enter"], what: "Save the new name" },
      { keys: ["Esc"], what: "Cancel" },
    ],
  },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} wide>
      <div className="space-y-5">
        {GROUPS.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3 className="eyebrow mb-2">{g.title}</h3>
            <dl className="space-y-1.5">
              {g.rows.map((r) => (
                <div key={r.what + r.keys.join("")} className="flex items-center justify-between gap-4 text-sm">
                  <dt className="text-muted">{r.what}</dt>
                  <dd className="flex shrink-0 items-center gap-1">
                    {r.keys.map((k) => (
                      <span key={k} className="kbd">
                        {k}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-xs text-muted">On a Mac, use Cmd instead of Ctrl.</p>
      </div>
    </Modal>
  );
}
