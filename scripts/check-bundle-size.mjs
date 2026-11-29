// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// Fails when the main entry chunk (dist/assets/index-*.js, the one index.html loads first) is over
// the budget, so a heavy import that lands in the first page load is caught in CI.
// The budget is on the uncompressed file; the gzip size is printed for reference.
//
//   npm run build && npm run check:bundle
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 600;
const assets = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "assets");

let entries;
try {
  entries = readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f));
} catch {
  console.error(`No build found at ${assets}. Run "npm run build" first.`);
  process.exit(1);
}
if (entries.length === 0) {
  console.error(`No dist/assets/index-*.js in ${assets}: the entry chunk was renamed? Update this script.`);
  process.exit(1);
}

let failed = false;
for (const file of entries) {
  const path = join(assets, file);
  const kb = statSync(path).size / 1024;
  const gzipKb = gzipSync(readFileSync(path)).length / 1024;
  const over = kb > BUDGET_KB;
  failed ||= over;
  console.log(`${over ? "FAIL" : "ok  "} ${file}: ${kb.toFixed(1)} KB (${gzipKb.toFixed(1)} KB gzip), budget ${BUDGET_KB} KB`);
}
process.exit(failed ? 1 : 0);
