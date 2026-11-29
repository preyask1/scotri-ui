// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { describe, expect, it } from "vitest";
import { platformMapHref } from "./platformMapLinks";

describe("platformMapHref", () => {
  it("links a Unity Catalog table to its node in the lineage explorer", () => {
    expect(platformMapHref("acme_prod.gold.visit_summary")).toBe("/platform-map#lineage/table/gold_table%3Avisit_summary");
    expect(platformMapHref("ACME_PROD.Slvr.Some_Table")).toBe("/platform-map#lineage/table/slvr_table%3Asome_table");
    expect(platformMapHref("`acme_prod`.`gold`.`x`")).toBe("/platform-map#lineage/table/gold_table%3Ax");
  });

  it("shows a Dev table in the Dev environment", () => {
    expect(platformMapHref("acme_dev.gold.x")).toBe("/platform-map#lineage/table/gold_table%3Ax?env=dev");
  });

  it("links lineage-trace ids, a column to its table", () => {
    expect(platformMapHref("gold_table:visit_summary")).toBe("/platform-map#lineage/table/gold_table%3Avisit_summary");
    expect(platformMapHref("gold_column:visit_summary.visitdatetime")).toBe(
      "/platform-map#lineage/table/gold_table%3Avisit_summary",
    );
  });

  it("leaves anything else alone", () => {
    for (const text of ["visit_summary", "gold.visit_summary", "SELECT * FROM acme_prod.gold.x", "acme_prod.gold", "a.b.c",
      "measure:x", "Gold_Notebooks/FWS.ipynb"]) {
      expect(platformMapHref(text)).toBeNull();
    }
  });
});
