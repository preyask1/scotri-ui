// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteConversation, getConversationBackup, importConversation } from "./scotriClient";
import { ScotriApiError } from "./types";

const fetchMock = vi.fn();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("conversation delete, backup and import", () => {
  it("deletes with DELETE on the conversation", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { deleted: true, conversation_id: "c1", job_ids: [], counts: {}, kept_ticket_folders: [], problems: [] }));
    await expect(deleteConversation("tok", "c1")).resolves.toMatchObject({ deleted: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/v1/conversations/c1");
    expect(init.method).toBe("DELETE");
  });

  it("asks to keep learnings only when told to", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { deleted: true, conversation_id: "c1", job_ids: [], counts: {}, kept_ticket_folders: [], problems: [], learnings_kept: true }));
    await expect(deleteConversation("tok", "c1", { keepLearnings: true })).resolves.toMatchObject({ learnings_kept: true });
    expect(fetchMock.mock.calls[0][0]).toBe("/v1/conversations/c1?keep_learnings=true");
  });

  it("surfaces a 409 while a reply is running", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { detail: "conversation c1 has a turn still running" }));
    const err = await deleteConversation("tok", "c1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ScotriApiError);
    expect((err as ScotriApiError).status).toBe(409);
  });

  it("downloads the backup mode of the bundle, named by the server", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(new Blob(["zip"]), { status: 200, headers: { "content-disposition": 'attachment; filename="scotri-x-c1-backup.zip"' } }),
    );
    const { filename } = await getConversationBackup("tok", "c1");
    expect(fetchMock.mock.calls[0][0]).toBe("/v1/conversations/c1/bundle?mode=backup");
    expect(filename).toBe("scotri-x-c1-backup.zip");
  });

  it("imports a backup as a multipart upload", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { conversation_id: "new", turns: 2, learnings_held: 1, deliverables: 0, workspace_files: 0, transcripts: 2 }));
    const res = await importConversation("tok", new File(["zip"], "b.zip"));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/v1/conversations/import");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    expect(res.conversation_id).toBe("new");
  });
});
