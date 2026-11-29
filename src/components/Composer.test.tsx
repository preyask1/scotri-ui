// @vitest-environment jsdom
// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Composer } from "./Composer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(draftKey: string, onSubmit = vi.fn().mockResolvedValue(true)) {
  const props = { onSubmit, disabled: false, effort: "medium" as const, onEffortChange: () => {}, token: "tok" };
  const view = render(<Composer {...props} draftKey={draftKey} />);
  return { onSubmit, show: (key: string) => view.rerender(<Composer {...props} draftKey={key} />) };
}

const box = () => screen.getByRole("textbox", { name: "Message Scotri" }) as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });

describe("Composer drafts, one per conversation", () => {
  it("doesn't carry a draft into another conversation, and brings it back on return", () => {
    const { show } = setup("c1");
    type("half-written question for c1");
    show("c2");
    expect(box().value).toBe("");
    type("c2's own draft");
    show("new");
    expect(box().value).toBe("");
    show("c1");
    expect(box().value).toBe("half-written question for c1");
    show("c2");
    expect(box().value).toBe("c2's own draft");
  });

  it("clears only the draft that was sent, even after a switch while sending", async () => {
    let accept: (ok: boolean) => void = () => {};
    const onSubmit = vi.fn(() => new Promise<boolean>((resolve) => (accept = resolve)));
    const { show } = setup("c1", onSubmit);
    type("send this");
    fireEvent.submit(box().closest("form")!);
    show("c2");
    type("keep this");
    await act(async () => accept(true));
    expect(onSubmit).toHaveBeenCalledWith("chat", "send this", [], undefined);
    expect(box().value).toBe("keep this");
    show("c1");
    expect(box().value).toBe("");
  });

  it("keeps an attachment with the conversation it was added to, and lets its upload finish after a switch", async () => {
    let finish: () => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = () => resolve(new Response(JSON.stringify({ upload_id: "u1", filename: "notes.txt" }), { status: 200 }));
          }),
      ),
    );
    const { show } = setup("c1");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["hi"], "notes.txt", { type: "text/plain" })] } });
    expect(screen.getByRole("list", { name: "Attached files" }).textContent).toContain("notes.txt");
    show("c2");
    expect(screen.queryByRole("list", { name: "Attached files" })).toBeNull();
    await act(async () => finish());
    show("c1");
    type("with the file");
    // the upload finished while c2 was shown: c1's file is ready, so the message can be sent
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Composer: Start fresh and Test run on a new conversation", () => {
  const renderNew = (extra: { freshControls?: boolean; testRunConversation?: boolean } = { freshControls: true }) => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<Composer onSubmit={onSubmit} disabled={false} effort="medium" onEffortChange={() => {}} token="tok" {...extra} />);
    return onSubmit;
  };
  const send = async () => {
    await act(async () => {
      fireEvent.submit(box().closest("form")!);
    });
  };
  const freshSwitch = () => screen.getByRole("switch", { name: "Start fresh" });
  const testSwitch = () => screen.getByRole("switch", { name: "Test run" });

  it("sends neither when both are off", async () => {
    const onSubmit = renderNew();
    type("PROJ-7128 again");
    await send();
    expect(onSubmit).toHaveBeenCalledWith("chat", "PROJ-7128 again", [], { evaluation: undefined, recallExclude: undefined });
  });

  it("pre-fills Start fresh with the prompt's ticket keys and sends them", async () => {
    const onSubmit = renderNew();
    type("Is PROJ-7128 the same as PROJ-7104?");
    fireEvent.click(freshSwitch());
    const field = screen.getByRole("textbox", { name: /Start fresh: leave out/ }) as HTMLInputElement;
    expect(field.value).toBe("PROJ-7128, PROJ-7104");
    await send();
    expect(onSubmit.mock.calls[0][3]).toEqual({ evaluation: undefined, recallExclude: ["PROJ-7128", "PROJ-7104"] });
    // off again for the next conversation
    expect((freshSwitch() as HTMLButtonElement).getAttribute("aria-checked")).toBe("false");
  });

  it("sends the keys as edited, and stops following the prompt once edited", async () => {
    const onSubmit = renderNew();
    type("PROJ-7128");
    fireEvent.click(freshSwitch());
    const field = screen.getByRole("textbox", { name: /Start fresh: leave out/ }) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "proj-7104 proj-1" } });
    type("PROJ-7128 and PROJ-3000");
    expect(field.value).toBe("proj-7104 proj-1");
    await send();
    expect(onSubmit.mock.calls[0][3].recallExclude).toEqual(["PROJ-7104", "PROJ-1"]);
  });

  it("warns when a Start fresh key isn't in the message, and adds it on request", async () => {
    const onSubmit = renderNew();
    fireEvent.click(freshSwitch());
    const field = screen.getByRole("textbox", { name: /Start fresh: leave out/ });
    fireEvent.change(field, { target: { value: "PROJ-7128" } });
    type("investigate");
    expect(screen.getByText(/PROJ-7128 isn't in your message/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to message" }));
    expect(box().value).toBe("investigate PROJ-7128");
    expect(screen.queryByText(/isn't in your message/)).toBeNull();
    await send();
    expect(onSubmit).toHaveBeenCalledWith("chat", "investigate PROJ-7128", [], { evaluation: undefined, recallExclude: ["PROJ-7128"] });
  });

  it("doesn't warn when the message names the key, in any case", () => {
    renderNew();
    fireEvent.click(freshSwitch());
    fireEvent.change(screen.getByRole("textbox", { name: /Start fresh: leave out/ }), { target: { value: "PROJ-7128" } });
    type("look at proj-7128");
    expect(screen.queryByText(/isn't in your message/)).toBeNull();
  });

  it("sends a test run and says in one line what it does", async () => {
    const onSubmit = renderNew();
    type("check the sales dashboard");
    fireEvent.click(testSwitch());
    expect(screen.getByText(/stays out of the team-wide list and everyone's recall/)).toBeTruthy();
    await send();
    expect(onSubmit.mock.calls[0][3]).toEqual({ evaluation: true, recallExclude: undefined });
  });

  it("offers neither on a follow-up, and marks one in a test-run conversation", () => {
    renderNew({ freshControls: false, testRunConversation: true });
    expect(screen.queryByRole("switch", { name: "Start fresh" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Test run" })).toBeNull();
    expect(screen.getByTitle(/started as a test run/)).toBeTruthy();
  });
});
