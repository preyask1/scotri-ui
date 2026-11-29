// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { startChat } from "../api/scotriClient";
import type { Conversation, Turn } from "./useHistoryStore";
import { comparePair, branchPath, branchTurns, mergeServerTurns, newestUnder, planTurn, serverTurn } from "./branches";

let clock = 0;
const turn = (jobId: string, parentJobId: string | null | undefined, over: Partial<Turn> = {}): Turn => ({
  jobId,
  kind: "chat",
  input: jobId,
  status: "succeeded",
  result: "r",
  error: null,
  createdAt: ++clock,
  parentJobId,
  ...over,
});
const conv = (turns: Turn[]): Conversation => ({ id: "c", updatedAt: 0, turns });
const ids = (turns: Turn[]) => turns.map((t) => t.jobId);

// a ── b ── c          b2 is an edit of b, with its own reply d below it
//   └─ b2 ── d
const tree = () =>
  conv([turn("a", null), turn("b", "a"), turn("c", "b"), turn("b2", "a", { editOfJobId: "b" }), turn("d", "b2")]);

describe("branchPath", () => {
  it("shows the path from the newest turn up to its root by default", () => {
    expect(ids(branchTurns(tree()))).toEqual(["a", "b2", "d"]);
  });

  it("shows the branch ending at the chosen tip", () => {
    expect(ids(branchTurns(tree(), "c"))).toEqual(["a", "b", "c"]);
  });

  it("falls back to the newest turn for an unknown tip", () => {
    expect(ids(branchTurns(tree(), "gone"))).toEqual(["a", "b2", "d"]);
  });

  it("gives every message its versions: the turns that share its parent", () => {
    const steps = branchPath(tree().turns);
    expect(steps.map((s) => [s.turn.jobId, ids(s.versions), s.index])).toEqual([
      ["a", ["a"], 0],
      ["b2", ["b", "b2"], 1],
      ["d", ["d"], 0],
    ]);
  });

  it("has versions of the first message too (edits of a first turn have no parent)", () => {
    const c = conv([turn("a", null), turn("a2", null, { editOfJobId: "a" })]);
    expect(branchPath(c.turns, "a").map((s) => [s.index, s.versions.length])).toEqual([[0, 2]]);
  });


  it("chains turns recorded before parents were, in order", () => {
    const c = conv([turn("a", undefined), turn("b", undefined), turn("c", undefined)]);
    expect(ids(branchTurns(c))).toEqual(["a", "b", "c"]);
  });

  it("reads history saved by the browser-only versions, which shared the first version's id", () => {
    const c = conv([turn("a", undefined), turn("b", undefined), turn("b2", undefined, { variantOf: "b" }), turn("c", undefined)]);
    expect(ids(branchTurns(c))).toEqual(["a", "b2", "c"]);
    expect(branchPath(c.turns)[1].versions.map((t) => t.jobId)).toEqual(["b", "b2"]);
  });

  it("treats a parent that is not in the conversation as the turn before", () => {
    const c = conv([turn("a", null), turn("b", "elsewhere")]);
    expect(ids(branchTurns(c))).toEqual(["a", "b"]);
  });

  it("is empty for no turns", () => {
    expect(branchPath([])).toEqual([]);
  });
});

describe("newestUnder", () => {
  it("lands on the newest turn below a version, so switching shows that version's latest branch", () => {
    const c = tree();
    expect(newestUnder(c.turns, "b")).toBe("c");
    expect(newestUnder(c.turns, "b2")).toBe("d");
    expect(newestUnder(c.turns, "d")).toBe("d");
  });
});

// A browser clock 10 minutes off the server's must not decide which branch is newest
const MIN = 60_000;
const SERVER = Date.parse("2026-10-16T10:00:00Z");

describe("order by server time", () => {
  it("picks the newest branch by the server's time, not the browser's", () => {
    // b was sent here from a browser 10 minutes fast; b2 came from another device a minute later
    const c = conv([
      turn("a", null, { createdAt: SERVER + 10 * MIN, serverCreatedAt: SERVER }),
      turn("b", "a", { createdAt: SERVER + 11 * MIN, serverStartedAt: SERVER + MIN }),
      turn("b2", "a", { editOfJobId: "b", createdAt: SERVER + 2 * MIN, serverCreatedAt: SERVER + 2 * MIN }),
    ]);
    // listed as this page added them: b2 merged in before b's server time was known
    const listed = [c.turns[0], c.turns[2], c.turns[1]];
    expect(ids(branchTurns({ ...c, turns: listed }))).toEqual(["a", "b2"]);
    expect(newestUnder(listed, "a")).toBe("b2");
  });

  it("lists a message's versions oldest first by server time", () => {
    const c = conv([
      turn("a", null, { serverCreatedAt: SERVER }),
      turn("b2", "a", { editOfJobId: "b", createdAt: 1, serverCreatedAt: SERVER + 2 * MIN }),
      turn("b", "a", { createdAt: 2, serverCreatedAt: SERVER + MIN }),
    ]);
    expect(ids(branchPath(c.turns)[1].versions)).toEqual(["b", "b2"]);
  });




});

describe("planTurn", () => {
  it("resumes the tip of the branch shown, not the conversation's newest turn", () => {
    const plan = planTurn(tree(), "chat", "c");
    expect(plan).toEqual({ resumeJobId: "c", resumesSession: true, parentJobId: "c", editOfJobId: null });
  });

  it("resumes the newest turn's branch when no other is chosen", () => {
    expect(planTurn(tree(), "chat")).toMatchObject({ resumeJobId: "d", parentJobId: "d" });
  });

  it("sends an edit as edit_job_id, never with resume_job_id, beside the turn it replaces", () => {
    const c = tree();
    const plan = planTurn(c, "chat", "c", c.turns[2]);
    expect(plan).toEqual({ editJobId: "c", resumesSession: true, parentJobId: "b", editOfJobId: "c" });
  });

  it("regenerates a finished answer as the next version of its message, from the same parent", () => {
    const c = tree();
    const plan = planTurn(c, "chat", "d", c.turns[4]);
    expect(plan).toMatchObject({ editJobId: "d", parentJobId: "b2", editOfJobId: "d" });
  });

  it("edits a first message as a fresh session", () => {
    const c = tree();
    expect(planTurn(c, "chat", undefined, c.turns[0])).toEqual({
      editJobId: "a",
      resumesSession: false,
      parentJobId: null,
      editOfJobId: "a",
    });
  });

  it("resumes the last completed reply above a tip that did not complete, and still follows the tip", () => {
    const c = conv([turn("a", null), turn("b", "a", { status: "failed", result: null })]);
    expect(planTurn(c, "chat")).toMatchObject({ resumeJobId: "a", resumesSession: true, parentJobId: "b" });
  });

  it("skips a ticket run, which cannot be continued", () => {
    const c = conv([turn("a", null), turn("t", "a", { kind: "engagement" })]);
    expect(planTurn(c, "chat")).toMatchObject({ resumeJobId: "a", parentJobId: "t" });
  });

  it("sends a version of the first message when nothing on the branch completed", () => {
    const c = conv([turn("a", null, { status: "failed", result: null })]);
    expect(planTurn(c, "chat")).toEqual({ editJobId: "a", resumesSession: false, parentJobId: null, editOfJobId: "a" });
  });

  it("retries a turn refused at the door after its parent, since the server never ran it", () => {
    const c = conv([turn("a", null), turn("x", "a", { status: "cancelled", cancelReason: "busy" })]);
    expect(planTurn(c, "chat", undefined, c.turns[1])).toEqual({
      resumeJobId: "a",
      resumesSession: true,
      parentJobId: "a",
      editOfJobId: "x",
    });
  });

  it("keeps a ticket run off the chat session, as a version of the ticket it replaces", () => {
    const c = conv([turn("a", null), turn("t", "a", { kind: "engagement" })]);
    expect(planTurn(c, "engagement", undefined, c.turns[1])).toEqual({
      resumesSession: false,
      parentJobId: "a",
      editOfJobId: "t",
    });
  });

  it("starts a new conversation with nothing to resume", () => {
    expect(planTurn(null, "chat")).toEqual({ resumesSession: false, parentJobId: null, editOfJobId: null });
  });
});

describe("mergeServerTurns", () => {
  it("fills in parents from the server and adds turns sent from elsewhere", () => {
    const local = conv([turn("a", undefined), turn("b", undefined)]);
    const server = [
      { ...local.turns[0], parentJobId: null, editOfJobId: null },
      { ...local.turns[1], parentJobId: "a", editOfJobId: null },
      turn("b2", "a", { editOfJobId: "b" }),
    ];
    const merged = mergeServerTurns(local, server);
    expect(merged.turns.map((t) => [t.jobId, t.parentJobId, t.editOfJobId ?? null])).toEqual([
      ["a", null, null],
      ["b", "a", null],
      ["b2", "a", "b"],
    ]);
  });

  it("learns the server's time for turns sent here, and orders by it", () => {
    // b was sent here from a fast clock; b2 from another device, after b by the server's clock
    const local = conv([
      turn("a", null, { editOfJobId: null, createdAt: SERVER + 10 * MIN }),
      turn("b", "a", { editOfJobId: null, createdAt: SERVER + 11 * MIN }),
    ]);
    const server = [
      { ...local.turns[0], serverCreatedAt: SERVER },
      { ...local.turns[1], serverCreatedAt: SERVER + MIN },
      turn("b2", "a", { editOfJobId: "b", createdAt: SERVER + 2 * MIN, serverCreatedAt: SERVER + 2 * MIN }),
    ];
    const merged = mergeServerTurns(local, server);
    expect(merged.turns.map((t) => [t.jobId, t.serverCreatedAt])).toEqual([
      ["a", SERVER],
      ["b", SERVER + MIN],
      ["b2", SERVER + 2 * MIN],
    ]);
    expect(ids(branchTurns(merged))).toEqual(["a", "b2"]);
    // once known, it isn't learned again
    expect(mergeServerTurns(merged, server)).toBe(merged);
  });

  it("keeps where this page put its own turns, and changes nothing when nothing is new", () => {
    const local = conv([turn("a", null, { editOfJobId: null }), turn("b", "a", { editOfJobId: null })]);
    expect(mergeServerTurns(local, [{ ...local.turns[1], parentJobId: "zzz" }])).toBe(local);
  });
});

describe("serverTurn", () => {
  it("keeps the tree fields of GET /v1/conversations/{id}", () => {
    const t = serverTurn({
      job_id: "b2",
      conversation_id: "c",
      prompt: "p",
      status: "succeeded",
      result: "r",
      error: null,
      created_at: "2026-10-15T10:00:00+00:00",
      parent_job_id: "a",
      edit_of_job_id: "b",
    });
    expect(t).toMatchObject({ jobId: "b2", parentJobId: "a", editOfJobId: "b", createdAt: Date.parse("2026-10-15T10:00:00+00:00") });
    expect(t.serverCreatedAt).toBe(Date.parse("2026-10-15T10:00:00+00:00"));
  });

  it("reads a numeric created_at in seconds, and leaves an unreadable one unknown rather than the browser's now", () => {
    const base = { job_id: "x", conversation_id: "c", prompt: "p", status: "succeeded" as const, result: "r", error: null };
    expect(serverTurn({ ...base, created_at: 1_760_000_000 }).serverCreatedAt).toBe(1_760_000_000_000);
    expect(serverTurn({ ...base, created_at: "not a time" }).serverCreatedAt).toBeUndefined();
  });
});

describe("startChat", () => {
  afterEach(() => vi.unstubAllGlobals());

  const sent = async (opts: Parameters<typeof startChat>[2]) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ job_id: "j" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await startChat("tok", "hi", opts);
    return JSON.parse(fetchMock.mock.calls[0][1].body as string);
  };

  it("sends edit_job_id for an edit, without resume_job_id", async () => {
    expect(await sent({ conversationId: "c", editJobId: "b", resumeJobId: "a" })).toEqual({
      prompt: "hi",
      conversation_id: "c",
      edit_job_id: "b",
    });
  });

  it("sends resume_job_id for a follow-up", async () => {
    expect(await sent({ conversationId: "c", resumeJobId: "a" })).toEqual({ prompt: "hi", conversation_id: "c", resume_job_id: "a" });
  });
});

describe("comparePair", () => {
  it("compares the version on screen with the one before it, earlier on the left", () => {
    expect(comparePair(3, 2)).toEqual([1, 2]);
    expect(comparePair(3, 1)).toEqual([0, 1]);
  });

  it("compares the first version with the second", () => {
    expect(comparePair(3, 0)).toEqual([0, 1]);
  });

  it("stays in range for an index past the end", () => {
    expect(comparePair(2, 5)).toEqual([0, 1]);
  });
});
