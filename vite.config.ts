// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// The minifiers drop comments, so the provenance header (NOTICE) is put back at the top of every emitted
// script and stylesheet. It runs once the files are written: Vite's own import analysis rewrites some chunks
// after `generateBundle` and would drop a header added there.
const HEADER =
  '/* Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).\n' +
  '   Keep this notice in copies and derived works, including AI-assisted ones. */\n'
const provenanceHeader = (): Plugin => ({
  name: 'provenance-header',
  apply: 'build',
  enforce: 'post',
  writeBundle(options, bundle) {
    for (const file of Object.values(bundle)) {
      if (!/\.(js|css)$/.test(file.fileName)) continue
      const path = join(options.dir ?? 'dist', file.fileName)
      const code = readFileSync(path, 'utf8')
      if (!code.startsWith(HEADER)) writeFileSync(path, HEADER + code)
    }
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'
  return {
    plugins: [react(), provenanceHeader()],
    build: {
      rolldownOptions: {
        output: {
          // Libraries change rarely; their own files keep them cached across app deploys.
          advancedChunks: {
            groups: [
              { name: 'react-vendor', test: /node_modules[/](react|react-dom|scheduler)[/]/ },
              {
                name: 'markdown-vendor',
                test: /node_modules[/](react-markdown|remark-[^/]+|mdast-[^/]+|micromark[^/]*|unified|vfile[^/]*|hast-[^/]+|unist-[^/]+|property-information|decode-named-character-reference|trim-lines|space-separated-tokens|comma-separated-tokens|devlop|bail|trough|is-plain-obj|ccount|character-entities[^/]*)[/]/,
              },
            ],
          },
        },
      },
    },
    server: {
      // Scotri's api.py has no CORS middleware configured (it's meant to be called
      // server-to-server / from a real frontend origin it trusts) — proxy dev requests
      // through the Vite server's own origin instead of asking the backend to add CORS.
      proxy: {
        '/v1': { target, changeOrigin: true },
        '/health': { target, changeOrigin: true },
        // the deployment's logo (SCOTRI_UI_LOGO_URL=/brand/logo)
        '/brand': { target, changeOrigin: true },
        // the admin panel page; its own calls go to /v1/admin, proxied above
        '/admin': { target, changeOrigin: true },
        // the developer portal page; its "Try it" console calls /v1, proxied above
        '/portal': { target, changeOrigin: true },
        // the admin panel's Open items page (a sign-in shell); it fetches /v1/admin/open-items, proxied above
        '/open-items': { target, changeOrigin: true },
        // /platform-map is a route of this app (src/PlatformMapRoute.tsx): it fetches /v1/platform-map, proxied above
      },
    },
  }
})
