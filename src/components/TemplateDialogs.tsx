// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useContext, useRef, useState } from "react";
import { Modal } from "./SettingsModal";
import { Icon } from "./ui";
import { TemplatesContext } from "../templatesStore";
import { IMPORT_MAX_BYTES, TEMPLATE_NAME_MAX, TEMPLATE_TEXT_MAX, exportTemplates, placeholderNames, suggestName } from "../templates";
import type { Template } from "../templates";
import { downloadText } from "../exporter";

/** YYYY-MM-DD in the viewer's own time zone, for the export's file name. */
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const PLACEHOLDER_HINT = "Write the parts that change as {placeholders}, e.g. {ticket key} or {region}: Tab moves between them after you insert it.";

function TemplateFields({
  name,
  text,
  onName,
  onText,
}: {
  name: string;
  text: string;
  onName: (v: string) => void;
  onText: (v: string) => void;
}) {
  const names = placeholderNames(text);
  return (
    <>
      <label htmlFor="template-name" className="eyebrow mb-1.5 block">
        Name
      </label>
      <input
        id="template-name"
        value={name}
        maxLength={TEMPLATE_NAME_MAX}
        onChange={(e) => onName(e.target.value)}
        className="field mb-4 text-sm"
        autoComplete="off"
      />
      <label htmlFor="template-text" className="eyebrow mb-1.5 block">
        Prompt
      </label>
      <textarea
        id="template-text"
        value={text}
        maxLength={TEMPLATE_TEXT_MAX}
        onChange={(e) => onText(e.target.value)}
        rows={6}
        aria-describedby="template-hint"
        className="field mb-1.5 resize-y text-sm leading-relaxed"
      />
      <p id="template-hint" className="mb-5 text-xs leading-relaxed text-muted">
        {names.length > 0 ? (
          <>
            Fill in when used:{" "}
            {names.map((n, i) => (
              <span key={n}>
                {i > 0 && ", "}
                <code className="font-mono text-fg">{`{${n}}`}</code>
              </span>
            ))}
          </>
        ) : (
          PLACEHOLDER_HINT
        )}
      </p>
    </>
  );
}

/** "Save as template" for a sent message or the draft: a name, the text to keep, and its placeholders. */
export function SaveTemplateDialog({ text: initial, onClose }: { text: string; onClose: () => void }) {
  const ctx = useContext(TemplatesContext);
  const [name, setName] = useState(() => suggestName(initial));
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  if (!ctx) return null;
  const clash = ctx.templates.find((t) => t.name.toLowerCase() === name.trim().replace(/\s+/g, " ").toLowerCase());

  const submit = () => {
    const problem = ctx.save(name, text);
    if (problem) setError(problem);
    else onClose();
  };

  return (
    <Modal title="Save as template" onClose={onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TemplateFields name={name} text={text} onName={setName} onText={setText} />
        {clash && !error && (
          <p role="status" className="-mt-3 mb-4 text-xs text-warn">
            This replaces your template “{clash.name}”.
          </p>
        )}
        {error && (
          <p role="alert" className="-mt-3 mb-4 text-xs text-bad">
            {error}
          </p>
        )}
        <p className="mb-4 text-xs text-muted">Kept in this browser only, and cleared when you sign out. Export them to keep a copy.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-ghost">
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            {clash ? "Replace" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function TemplateRow({ template, onUse }: { template: Template; onUse: (text: string) => void }) {
  const ctx = useContext(TemplatesContext)!;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(template.name);
  const [text, setText] = useState(template.text);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (editing) {
    return (
      <li className="rounded-xl border border-line-strong bg-canvas p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const problem = ctx.update(template.id, name, text);
            if (problem) setError(problem);
            else setEditing(false);
          }}
        >
          <TemplateFields name={name} text={text} onName={setName} onText={setText} />
          {error && (
            <p role="alert" className="-mt-3 mb-3 text-xs text-bad">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setName(template.name);
                setText(template.text);
                setError(null);
              }}
              className="btn btn-ghost btn-sm"
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Save
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-line bg-canvas p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{template.name}</div>
          <p className="mt-0.5 line-clamp-2 whitespace-pre-line break-words text-xs text-muted">{template.text}</p>
        </div>
        <button type="button" onClick={() => onUse(template.text)} className="btn btn-secondary btn-sm shrink-0">
          Use
        </button>
      </div>
      <div className="mt-2 flex items-center gap-1 text-xs text-muted">
        <button type="button" onClick={() => setEditing(true)} className="btn btn-ghost btn-sm" aria-label={`Edit ${template.name}`}>
          <Icon name="edit" className="h-3.5 w-3.5" />
          Edit
        </button>
        {confirmDelete ? (
          <span role="group" aria-label={`Delete ${template.name}?`} className="flex items-center gap-1">
            <span className="text-bad">Delete it?</span>
            <button type="button" onClick={() => ctx.remove(template.id)} className="btn btn-ghost btn-sm text-bad">
              Delete
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="btn btn-ghost btn-sm">
              Keep
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmDelete(true)} className="btn btn-ghost btn-sm" aria-label={`Delete ${template.name}`}>
            <Icon name="trash" className="h-3.5 w-3.5" />
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

/** Every saved template: use, edit or delete one; export them all to a file, or import a file. */
export function TemplatesDialog({ onClose, onUse }: { onClose: () => void; onUse: (text: string) => void }) {
  const ctx = useContext(TemplatesContext);
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  if (!ctx) return null;

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setStatus({ tone: "bad", text: "That file is too big to be a templates export." });
      return;
    }
    const result = ctx.importFile(await file.text());
    if (result.error) setStatus({ tone: "bad", text: result.error });
    else {
      const parts = [
        `${result.added} added`,
        result.replaced ? `${result.replaced} replaced` : "",
        result.skipped ? `${result.skipped} left out` : "",
      ].filter(Boolean);
      setStatus({ tone: "ok", text: `Imported: ${parts.join(", ")}.` });
    }
  };

  return (
    <Modal title="Templates" onClose={onClose} wide>
      {ctx.templates.length === 0 ? (
        <p className="mb-5 text-sm leading-relaxed text-muted">
          No templates yet. Choose “Save as template” under any message you sent, or the star in the message box, then type{" "}
          <span className="kbd">/</span> in the box to use one.
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs text-muted">
            Type <span className="kbd">/</span> in the message box to insert one. Kept in this browser only, and cleared when you sign out.
          </p>
          <ul className="mb-5 max-h-[50vh] space-y-2 overflow-y-auto" aria-label="Saved templates">
            {ctx.templates.map((t) => (
              <TemplateRow
                key={t.id}
                template={t}
                onUse={(text) => {
                  onClose();
                  onUse(text);
                }}
              />
            ))}
          </ul>
        </>
      )}
      {status && (
        <p role={status.tone === "bad" ? "alert" : "status"} className={`mb-4 text-xs ${status.tone === "bad" ? "text-bad" : "text-muted"}`}>
          {status.text}
        </p>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          void onImport(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost">
          Import…
        </button>
        <button
          type="button"
          disabled={ctx.templates.length === 0}
          onClick={() => downloadText(`scotri-templates-${localDate(new Date())}.json`, exportTemplates(ctx.templates, new Date()))}
          className="btn btn-ghost"
        >
          <Icon name="download" className="h-4 w-4" />
          Export
        </button>
        <button type="button" onClick={onClose} className="btn btn-primary">
          Done
        </button>
      </div>
    </Modal>
  );
}
