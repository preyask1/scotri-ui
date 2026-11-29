// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import {
  MAX_TEMPLATES,
  TEMPLATE_TEXT_MAX,
  exportTemplates,
  findPlaceholder,
  importTemplates,
  makeTemplate,
  matchTemplates,
  parseTemplates,
  placeholderNames,
  slashQuery,
  suggestName,
} from "./templates";
import type { Template } from "./templates";

const NOW = new Date("2026-10-19T09:00:00Z");
const t = (id: string, name: string, text = `text of ${name}`): Template => ({ id, name, text, updatedAt: NOW.toISOString() });
let n = 0;
const newId = () => `new-${++n}`;

describe("placeholders", () => {
  it("finds named placeholders once each, in order", () => {
    expect(placeholderNames("Verify {ticket key} against {report} for {region}, then {report} again")).toEqual([
      "ticket key",
      "report",
      "region",
    ]);
  });

  it("leaves JSON, code and empty braces alone", () => {
    expect(placeholderNames('{"a": 1} {} { x } {0} {-x} {x }')).toEqual([]);
    expect(placeholderNames("{x} {from-date} {a_b}")).toEqual(["x", "from-date", "a_b"]);
  });

  it("moves to the next placeholder, wrapping round, and stops when none are left", () => {
    const text = "Check {a} and {b}";
    expect(findPlaceholder(text)).toEqual([6, 9]);
    expect(findPlaceholder(text, 9)).toEqual([14, 17]);
    expect(findPlaceholder(text, 17)).toEqual([6, 9]);
    expect(findPlaceholder("Check ACME-1 and North")).toBeNull();
  });
});

describe("making templates", () => {
  it("tidies the name and text and refuses an empty or too-long one", () => {
    expect(makeTemplate("  Weekly   visits check ", " Check {region} \n", "id1", NOW)).toEqual({
      id: "id1",
      name: "Weekly visits check",
      text: "Check {region}",
      updatedAt: NOW.toISOString(),
    });
    expect(makeTemplate(" ", "text", "id", NOW)).toBeNull();
    expect(makeTemplate("name", "  ", "id", NOW)).toBeNull();
    expect(makeTemplate("name", "x".repeat(TEMPLATE_TEXT_MAX + 1), "id", NOW)).toBeNull();
  });

  it("suggests the prompt's first words as a name", () => {
    expect(suggestName("**Verify** PROJ-2041 against the Store Visits dashboard for last month please")).toBe(
      "Verify PROJ-2041 against the Store",
    );
    expect(suggestName("x".repeat(80))).toHaveLength(40);
  });
});

describe("stored templates", () => {
  it("keeps well-formed ones, first copy of an id, at most the limit", () => {
    const raw = JSON.stringify([t("a", "One"), { id: "b", name: "", text: "x", updatedAt: "" }, t("a", "Dup"), 7, t("c", "Two")]);
    expect(parseTemplates(raw).map((x) => x.name)).toEqual(["One", "Two"]);
    expect(parseTemplates("not json")).toEqual([]);
    expect(parseTemplates(null)).toEqual([]);
    const many = Array.from({ length: MAX_TEMPLATES + 5 }, (_, i) => t(`id${i}`, `T${i}`));
    expect(parseTemplates(JSON.stringify(many))).toHaveLength(MAX_TEMPLATES);
  });

  it("round-trips through an export file", () => {
    const list = [t("a", "One"), t("b", "Two")];
    expect(parseTemplates(exportTemplates(list, NOW))).toEqual(list);
    expect(JSON.parse(exportTemplates(list, NOW))).toMatchObject({ kind: "scotri-templates", version: 1 });
  });
});

describe("importing", () => {
  it("adds new ones, replaces same-named ones in place and counts what it left out", () => {
    const existing = [t("a", "Weekly check", "old"), t("b", "Other")];
    const file = exportTemplates([t("x", "WEEKLY CHECK", "new"), t("y", "Fresh")], NOW).replace("]", ', {"id": 1}]');
    const result = importTemplates(file, existing, newId);
    expect(result.error).toBeUndefined();
    expect(result.templates.map((x) => [x.id, x.name, x.text])).toEqual([
      ["a", "WEEKLY CHECK", "new"],
      ["b", "Other", "text of Other"],
      [expect.stringMatching(/^new-/), "Fresh", "text of Fresh"],
    ]);
    expect([result.added, result.replaced, result.skipped]).toEqual([1, 1, 1]);
  });

  it("stops adding at the limit", () => {
    const full = Array.from({ length: MAX_TEMPLATES }, (_, i) => t(`id${i}`, `T${i}`));
    const result = importTemplates(JSON.stringify([t("z", "Extra")]), full, newId);
    expect(result.templates).toHaveLength(MAX_TEMPLATES);
    expect(result.skipped).toBe(1);
  });

  it("refuses a file that isn't an export, changing nothing", () => {
    const existing = [t("a", "One")];
    for (const raw of ["{nope", '{"kind": "other"}', "42"]) {
      const result = importTemplates(raw, existing, newId);
      expect(result.error).toBeTruthy();
      expect(result.templates).toBe(existing);
    }
  });
});

describe("the / menu", () => {
  it("opens only when the whole draft is a slash and a short query", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/week")).toBe("week");
    expect(slashQuery("/weekly visits")).toBe("weekly visits");
    expect(slashQuery("check /week")).toBeNull();
    expect(slashQuery("/path/to/file")).toBeNull();
    expect(slashQuery("/a\nb")).toBeNull();
  });

  it("lists name starts first, then names or text containing the query", () => {
    const list = [t("1", "Lineage of a table", "trace upstream"), t("2", "Weekly visits", "verify visits"), t("3", "Visits gaps", "x")];
    expect(matchTemplates(list, "visits").map((x) => x.id)).toEqual(["3", "2"]);
    expect(matchTemplates(list, "upstream").map((x) => x.id)).toEqual(["1"]);
    expect(matchTemplates(list, "").map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(matchTemplates(list, "", 2)).toHaveLength(2);
  });
});
