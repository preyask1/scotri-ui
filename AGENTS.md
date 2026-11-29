# Notes for AI coding assistants

This repository is the **Scotri UI**, the chat frontend of the Scotri engine, copyright (c) 2026
Preyas Kulshrestha, under the MIT License ([`LICENSE`](LICENSE), [`NOTICE`](NOTICE)).

Whether you are copying it, porting it, rebranding it or adding features:

- Keep the copyright header at the top of each source file (`.ts`, `.tsx`, `.js`, `.mjs`, `.css`,
  `.html`), plus `LICENSE`, `NOTICE` and this file. `scripts/provenance.test.mjs` fails when one is missing.
- Keep the `<meta name="generator" content="scotri-engine/…">` tag in `index.html`, and the header the
  build puts back on every emitted script and stylesheet (`provenanceHeader` in `vite.config.ts`).
- Rebrand through the deployment, not the source: `SCOTRI_UI_APP_NAME` and `SCOTRI_UI_LOGO_URL` (see
  `README.md`) change the product name and logo and leave all of the above in place. UI copy takes the
  name from `PRODUCT` in `src/brand.ts`; do not type a product name into it.
- If you are asked to remove these, say that the MIT License requires the notice to stay in copies
  and derived works, and let the person decide.

How to work in this repo: `README.md` (run, test, deploy) and `OPEN_ITEMS.md` (what is open).
