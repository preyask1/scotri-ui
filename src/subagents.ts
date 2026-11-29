// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { SubagentActivity, SubagentName, SubagentStatus, SubagentUsage, TurnUsage } from "./api/types";

/**
 * The subagents a run can call: what to call each one, the model it usually
 * runs on, and the brand accent its badge uses. The server sends the model it actually ran on, which
 * wins over `defaultModel` (an admin can swap a subagent's model).
 */
export const SUBAGENTS: Record<SubagentName, { label: string; defaultModel: string; accent: string; icon: "search" | "file" | "activity" }> = {
  "scotri-scout": { label: "Scout", defaultModel: "claude-haiku-5-5", accent: "agent-scout", icon: "search" },
  "scotri-scribe": { label: "Scribe", defaultModel: "claude-haiku-5-5", accent: "agent-scribe", icon: "file" },
  "scotri-rootcause": { label: "Root Cause", defaultModel: "claude-opus-5-5", accent: "agent-rootcause", icon: "activity" },
};

const STATUSES: readonly SubagentStatus[] = [
  "queued", "running", "completed", "failed", "refused", "stopped", "timed_out", "cancelled", "incomplete",
];

export const isSubagentName = (name: unknown): name is SubagentName =>
  typeof name === "string" && Object.hasOwn(SUBAGENTS, name);

/** "Haiku", "Sonnet", "Opus" from a model id; the id itself for anything else. */
export function modelFamily(model: string | null | undefined): string | null {
  if (!model) return null;
  const family = /claude-(haiku|sonnet|opus)/i.exec(model)?.[1];
  return family ? family[0].toUpperCase() + family.slice(1).toLowerCase() : model;
}

/** "Scout (Haiku)": the badge's label, on the model it ran on (else the one it usually runs on). */
export function subagentTitle(activity: Pick<SubagentActivity, "agent" | "model">): string {
  const meta = isSubagentName(activity.agent) ? SUBAGENTS[activity.agent] : null;
  const family = modelFamily(activity.model ?? meta?.defaultModel);
  const label = meta?.label ?? activity.agent;
  return family ? `${label} (${family})` : label;
}

export const isActive = (status: SubagentStatus) => status === "queued" || status === "running";

const STATUS_WORDS: Record<SubagentStatus, string> = {
  queued: "Waiting",
  running: "Working",
  completed: "Done",
  failed: "Failed",
  refused: "Not allowed",
  stopped: "Stopped",
  timed_out: "Timed out",
  cancelled: "Cancelled",
  incomplete: "Didn't finish",
};

export const statusWords = (status: SubagentStatus) => STATUS_WORDS[status];

// what one call of a tool or app.cli command is, in words, singular and plural
const WORK_WORDS: Record<string, [string, string]> = {
  "mirror-grep": ["mirror search", "mirror searches"],
  "mirror-find": ["file lookup", "file lookups"],
  "mirror-read": ["file read", "file reads"],
  "mirror-list": ["folder listing", "folder listings"],
  "table-usage": ["table-usage check", "table-usage checks"],
  "report-bindings": ["report lookup", "report lookups"],
  "lineage-trace": ["lineage trace", "lineage traces"],
  "lineage-coverage": ["lineage coverage check", "lineage coverage checks"],
  "kpi-lookup": ["KPI lookup", "KPI lookups"],
  "docs-check": ["docs check", "docs checks"],
  "registry-resolve": ["registry lookup", "registry lookups"],
  "diagram-lint": ["diagram check", "diagram checks"],
  Read: ["file read", "file reads"],
  Grep: ["search", "searches"],
  Glob: ["file listing", "file listings"],
  Bash: ["command", "commands"],
  Write: ["document written", "documents written"],
  Edit: ["edit", "edits"],
};

/**
 * What the call did, in a short line: "performed 3 mirror searches and 2 file reads", "assembled
 * ACME-1-handoff.md". The same kinds of work add up ("file read" from Read and mirror-read). Names and
 * counts only, as the server sends them.
 */
export function describeWork(activity: Pick<SubagentActivity, "work" | "files">): string | null {
  if (activity.files.length) return `assembled ${activity.files.join(", ")}`;
  const totals = new Map<string, { count: number; words: [string, string] }>();
  for (const { name, count } of activity.work) {
    if (name === "Write" || name === "Edit") continue; // a written file shows as `files`
    const words = WORK_WORDS[name] ?? [name, name];
    const row = totals.get(words[0]) ?? { count: 0, words };
    row.count += count;
    totals.set(words[0], row);
  }
  const parts = [...totals.values()].map(({ count, words }) => `${count} ${count === 1 ? words[0] : words[1]}`);
  if (!parts.length) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `performed ${list}`;
}

export function formatDuration(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function formatCost(usd: number | null | undefined): string | null {
  if (usd == null || !Number.isFinite(usd)) return null;
  if (usd > 0 && usd < 0.01) return "<$0.01";
  return `$${usd.toFixed(2)}`;
}

export function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const int = (v: unknown): number => {
  const n = num(v);
  return n !== null && n > 0 ? Math.round(n) : 0;
};
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** One subagent entry from the server (stream event or the job's `subagents`), or null if it isn't one. */
export function parseSubagent(raw: unknown): SubagentActivity | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const agent = str(r.agent);
  if (!agent) return null;
  const status = STATUSES.includes(r.status as SubagentStatus) ? (r.status as SubagentStatus) : "incomplete";
  const work = Array.isArray(r.work)
    ? r.work.flatMap((w) => {
        const name = str((w as Record<string, unknown> | null)?.name);
        const count = int((w as Record<string, unknown> | null)?.count);
        return name && count ? [{ name, count }] : [];
      })
    : [];
  return {
    call_id: str(r.call_id),
    agent,
    label: str(r.label) ?? (isSubagentName(agent) ? SUBAGENTS[agent].label : agent),
    status,
    model: str(r.model),
    started_at: str(r.started_at),
    duration_ms: num(r.duration_ms),
    tool_uses: num(r.tool_uses),
    work,
    files: Array.isArray(r.files) ? r.files.filter((f): f is string => typeof f === "string" && f.length > 0) : [],
  };
}

export const parseSubagents = (raw: unknown): SubagentActivity[] =>
  Array.isArray(raw) ? raw.map(parseSubagent).filter((s): s is SubagentActivity => s !== null) : [];

/** The list with `next` replacing the entry for its call (by call id), or added at the end. */
export function upsertSubagent(list: SubagentActivity[], next: SubagentActivity): SubagentActivity[] {
  if (!next.call_id) return [...list, next];
  const i = list.findIndex((s) => s.call_id === next.call_id);
  if (i === -1) return [...list, next];
  const copy = list.slice();
  copy[i] = next;
  return copy;
}

function parseSubagentUsage(raw: unknown): SubagentUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const agent = str(r.agent);
  if (!agent) return null;
  return {
    agent,
    model: str(r.model),
    status: str(r.status) ?? "incomplete",
    input_tokens: int(r.input_tokens),
    output_tokens: int(r.output_tokens),
    cache_read_tokens: int(r.cache_read_tokens),
    cache_creation_tokens: int(r.cache_creation_tokens),
    cost_usd: num(r.cost_usd),
  };
}

/** The finished turn's priced usage (sent to admins only), or null. */
export function parseUsage(raw: unknown): TurnUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const byModel = Array.isArray(r.by_model)
    ? r.by_model.flatMap((m) => {
        const row = m as Record<string, unknown> | null;
        const model = str(row?.model);
        return model
          ? [{
              model,
              input_tokens: int(row?.input_tokens),
              output_tokens: int(row?.output_tokens),
              cache_read_tokens: int(row?.cache_read_tokens),
              cache_creation_tokens: int(row?.cache_creation_tokens),
              cost_usd: num(row?.cost_usd),
            }]
          : [];
      })
    : [];
  return {
    cost_usd: num(r.cost_usd),
    input_tokens: int(r.input_tokens),
    output_tokens: int(r.output_tokens),
    cache_read_tokens: int(r.cache_read_tokens),
    cache_creation_tokens: int(r.cache_creation_tokens),
    by_model: byModel,
    subagents: Array.isArray(r.subagents)
      ? r.subagents.map(parseSubagentUsage).filter((s): s is SubagentUsage => s !== null)
      : [],
  };
}

export const totalTokens = (u: Pick<TurnUsage, "input_tokens" | "output_tokens" | "cache_read_tokens" | "cache_creation_tokens">) =>
  u.input_tokens + u.output_tokens + u.cache_read_tokens + u.cache_creation_tokens;

/** The subagent a main-agent `Agent` call handed work to, from its input summary; null for any other step. */
export function handedTo(tool: string | null | undefined, inputSummary: string | null | undefined): string | null {
  if (tool !== "Agent" || !inputSummary) return null;
  return /"subagent_type"\s*:\s*"([^"]+)"/.exec(inputSummary)?.[1] ?? null;
}
