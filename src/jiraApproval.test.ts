// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, describe, expect, it, vi } from "vitest";
import { startChat } from "./api/scotriClient";
import { ScotriApiError } from "./api/types";
import type { Turn } from "./history/useHistoryStore";
import {
  APPROVE_PROMPT,
  approvalErrorText,
  approvalFor,
  conversationTickets,
  isApprovalRefusal,
  jiraProposal,
  proposalToApprove,
} from "./jiraApproval";

const DRAFT_ANSWER =
  'Here is the draft comment for PROJ-2041:\n\n```text\nRoot cause: the refresh ran twice.\n```\n\nSCOTRI adds a "Requested by" line under it.\n';

const turn = (over: Partial<Turn> = {}): Turn => ({
  jobId: "j1",
  kind: "chat",
  input: "Draft a comment for PROJ-2041",
  status: "succeeded",
  result: DRAFT_ANSWER,
  error: null,
  createdAt: 0,
  ...over,
});

afterEach(() => vi.unstubAllGlobals());

/** The JSON body POST /v1/chat was sent with. */
async function sentBody(prompt: string, opts: Parameters<typeof startChat>[2]) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ job_id: "j2", effort: "medium" }), { status: 202 }));
  vi.stubGlobal("fetch", fetchMock);
  await startChat("tok", prompt, opts);
  return JSON.parse(fetchMock.mock.calls[0][1].body as string) as Record<string, unknown>;
}

describe("POST /v1/chat jira_approval", () => {
  it("is left out of an ordinary message, whatever it says", async () => {
    for (const prompt of ["yes", "Yes, post it to Jira", APPROVE_PROMPT, "approved"]) {
      const body = await sentBody(prompt, { resumeJobId: "j1", conversationId: "c1" });
      expect(body).not.toHaveProperty("jira_approval");
    }
  });

  it("carries drafts after the Approve click, as a follow-up", async () => {
    const body = await sentBody(APPROVE_PROMPT, {
      resumeJobId: "j1",
      conversationId: "c1",
      jiraApproval: approvalFor({ via: "approve" }),
    });
    expect(body).toEqual({ prompt: APPROVE_PROMPT, conversation_id: "c1", resume_job_id: "j1", jira_approval: "drafts" });
  });

  it("never comes from an automated send, and a retry only repeats the approval its message had", () => {
    expect(approvalFor({ via: "automatic" })).toBeUndefined();
    expect(approvalFor({ via: "retry", turn: turn() })).toBeUndefined();
    expect(approvalFor({ via: "retry", turn: turn({ jiraApproval: "standing" }) })).toBe("standing");
    expect(approvalFor({ via: "edit", turn: turn(), keep: true })).toBeUndefined();
  });

  it("explains a first-turn drafts approval (422) in plain words", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "jira_approval 'drafts' approves what an earlier turn showed" }), { status: 422 }),
      ),
    );
    const err = await startChat("tok", APPROVE_PROMPT, { jiraApproval: "drafts" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    const { status, message } = err as ScotriApiError;
    expect(approvalErrorText(status, "drafts", message)).toMatch(/no earlier answer/);
    // a 403 that isn't about Jira (resuming someone else's session) keeps the server's own words
    expect(approvalErrorText(403, "drafts", "That conversation is someone else's")).toBeNull();
    expect(approvalErrorText(403, "standing", "jira_approval is not accepted from a service caller")).toMatch(/won't take/);
  });
});

describe("drafts and the Approve button", () => {
  it("shows only on the latest finished chat answer with a Jira draft, and never on someone else's", () => {
    const known = ["PROJ-2041"];
    expect(proposalToApprove(turn(), true, known)).not.toBeNull();
    expect(proposalToApprove(turn(), false, known)).toBeNull();
    expect(proposalToApprove(turn(), true, known, true)).toBeNull();
    expect(proposalToApprove(turn({ status: "running" }), true, known)).toBeNull();
    expect(proposalToApprove(turn({ kind: "engagement" }), true, known)).toBeNull();
    expect(proposalToApprove(turn({ result: "Nothing to post." }), true, known)).toBeNull();
  });

  it("offers only the drafted Jira body, for a ticket the conversation referenced", () => {
    expect(jiraProposal(DRAFT_ANSWER, ["PROJ-2041"])).toEqual({ tickets: ["PROJ-2041"], drafts: ["Root cause: the refresh ran twice."] });
    // a SQL query in the same answer is never offered as the draft
    const mixed = "I checked the table:\n\n```sql\nSELECT count(*) FROM sales\n```\n\nThe refresh ran twice.\n\n" + DRAFT_ANSWER;
    expect(jiraProposal(mixed, ["PROJ-2041"])?.drafts).toEqual(["Root cause: the refresh ran twice."]);
  });

  it("offers nothing when no ticket is involved", () => {
    // a draft-looking text block in a conversation that never named a ticket
    expect(jiraProposal(DRAFT_ANSWER, [])).toBeNull();
    expect(jiraProposal("Here's a comment you could post in Teams:\n```text\nThe refresh is fixed.\n```", [])).toBeNull();
    // a ticket key only the answer names (not one this conversation referenced)
    expect(jiraProposal(DRAFT_ANSWER, ["ACME-7"])).toBeNull();
    // key-shaped tokens aren't tickets
    expect(jiraProposal("Post this comment:\n```text\nUse UTF-8 and SHA-256.\n```", ["UTF-8"])).toBeNull();
  });

  it("offers nothing for an answer about a ticket that shows code or output, not a Jira draft", () => {
    const known = ["PROJ-2041"];
    expect(jiraProposal("For PROJ-2041, the query I ran:\n```sql\nSELECT 1\n```", known)).toBeNull();
    expect(jiraProposal("PROJ-2041's pipeline log:\n```\nERROR timeout\n```\nThe job timed out at 02:00.", known)).toBeNull();
    expect(jiraProposal("PROJ-2041 flow:\n```mermaid\ngraph TD; A-->B\n```\nThe comment step fails.", known)).toBeNull();
    expect(jiraProposal("PROJ-2041 is fixed: the refresh now runs once.", known)).toBeNull();
    expect(jiraProposal(null, known)).toBeNull();
  });

  it("counts the tickets the branch referenced before the latest answer, not the answer's own", () => {
    const turns = [
      turn({ jobId: "a", input: "Why did sales double?", result: "It looks like PROJ-2041 and ACME-1500." }),
      turn({ jobId: "b", input: "Draft a comment on the first one", result: "Draft for ACME-9999" }),
    ];
    expect(conversationTickets(turns)).toEqual(["PROJ-2041", "ACME-1500"]);
    expect(conversationTickets([turn({ input: "What is a semantic model?", result: "See ACME-1" })])).toEqual([]);
  });

  it("recognises Scotri's Jira policy refusals", () => {
    expect(isApprovalRefusal("refused: jira-comment on ACME-1 needs the user's approval, and this turn carries none.")).toBe(true);
    expect(isApprovalRefusal("refused: this content for jira-comment is not what the user approved.")).toBe(true);
    expect(isApprovalRefusal("I couldn't post it: Jira needs your approval first.")).toBe(true);
    expect(isApprovalRefusal("Posted the comment to PROJ-2041.")).toBe(false);
    expect(isApprovalRefusal(null)).toBe(false);
    // an approval for something other than Jira is not a refused Jira write
    expect(isApprovalRefusal("Deploying to prod requires explicit approval from the CAB.")).toBe(false);
    expect(isApprovalRefusal("Posting to PROJ-2041 needs your approval.", ["PROJ-2041"])).toBe(true);
    expect(isApprovalRefusal("Posting to PROJ-2041 needs your approval.")).toBe(false);
  });
});
