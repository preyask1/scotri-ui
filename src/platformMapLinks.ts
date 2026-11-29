// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { PLATFORM_MAP_PAGE_URL } from "./api/scotriClient";

/**
 * Links from an answer's inline code to the backend's platform map (Scotri `/platform-map`),
 * which opens any object in its lineage explorer from `#lineage/<kind>/<id>`.
 *
 * Only names that can only mean one table are linked: a Unity Catalog name `<prefix>_<env>.<schema>.<table>`, where the catalog ends in `_prod` or `_dev`,
 * and the lineage ids Scotri's own `lineage-trace` prints (`gold_table:x`, `gold_column:x.col`). The map
 * keys a table as `<schema>_table:<name>` (lower-case) and shows Dev objects under `?env=dev`. A name the
 * map doesn't know opens the explorer with nothing centred, which is harmless.
 */

const UC_NAME = /^`?(\w+_(?:prod|dev))`?\.`?(\w+)`?\.`?(\w+)`?$/i;
const LINEAGE_ID = /^(\w+)_(table|column):(\w+)(?:\.\w+)?$/i;

function href(schema: string, table: string, env?: "dev"): string {
  const id = `${schema.toLowerCase()}_table:${table.toLowerCase()}`;
  return `${PLATFORM_MAP_PAGE_URL}#lineage/table/${encodeURIComponent(id)}${env ? `?env=${env}` : ""}`;
}

/** The platform-map address for an inline code span's text, or null when it names no table. */
export function platformMapHref(text: string): string | null {
  const s = text.trim();
  const uc = UC_NAME.exec(s);
  if (uc) {
    const [, catalog, schema, table] = uc;
    return href(schema, table, /_dev$/i.test(catalog) ? "dev" : undefined);
  }
  const lineage = LINEAGE_ID.exec(s);
  if (lineage) return href(lineage[1], lineage[3]);
  return null;
}
