// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
//
// Fails when the build dropped the provenance: every emitted script and stylesheet must start with the
// copyright header, and dist/index.html must carry the engine generator tag (NOTICE, AGENTS.md).
//
//   npm run build && node scripts/check-dist-provenance.mjs
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const HEADER = "Copyright (c) 2026 Preyas Kulshrestha.";

let files;
try {
  files = readdirSync(dist, { recursive: true }).filter((f) => /\.(js|css)$/.test(f));
} catch {
  console.error(`No build found at ${dist}. Run "npm run build" first.`);
  process.exit(1);
}

const missing = files.filter((f) => !readFileSync(join(dist, f), "utf8").slice(0, 300).includes(HEADER));
const meta = /<meta name="generator" content="scotri-engine\/[0-9a-f]{8}"/.test(readFileSync(join(dist, "index.html"), "utf8"));
if (missing.length > 0 || !meta) {
  if (missing.length > 0) console.error(`No copyright header at the top of: ${missing.join(", ")}`);
  if (!meta) console.error("dist/index.html has no <meta name=\"generator\" content=\"scotri-engine/...\"> tag.");
  process.exit(1);
}
console.log(`ok   ${files.length} scripts and stylesheets carry the header; index.html carries the generator tag`);
