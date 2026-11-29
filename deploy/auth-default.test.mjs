// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// An omitted SCOTRI_UI_AUTH_MODE must give local sign-in, never the shared dev token; SCOTRI_UI_APP_NAME
// and SCOTRI_UI_LOGO_URL reach /config.json as the UI's display name and logo.
// Plain .mjs outside src/ so the app's type check doesn't see node:* modules.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))
const hasSh = spawnSync('sh', ['-c', 'exit 0']).status === 0
const hasJq = spawnSync('jq', ['--version']).status === 0

describe('Dockerfile', () => {
  it('does not bake in dev sign-in', () => {
    const dockerfile = readFileSync(here('../Dockerfile'), 'utf8')
    expect(dockerfile).not.toMatch(/SCOTRI_UI_AUTH_MODE\s*=\s*dev/)
  })
})

describe('40-scotri-config.sh', () => {
  it('defaults the mode to local in the script text', () => {
    const script = readFileSync(here('./40-scotri-config.sh'), 'utf8')
    expect(script).toContain('${SCOTRI_UI_AUTH_MODE:-local}')
    expect(script).not.toContain('${SCOTRI_UI_AUTH_MODE:-dev}')
  })

  describe.skipIf(!hasSh || !hasJq)('run', () => {
    /** Runs the script with `vars` as its environment and returns the /config.json it wrote. */
    function config(vars = {}) {
      // The script writes to /tmp/scotri; run a copy that targets a temp dir instead.
      const dir = mkdtempSync(join(tmpdir(), 'scotri-ui-'))
      const body = readFileSync(here('./40-scotri-config.sh'), 'utf8').split('/tmp/scotri').join(dir.replaceAll(String.fromCharCode(92), '/'))
      const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, ...vars }
      const run = spawnSync('sh', ['-c', body], { env, encoding: 'utf8' })
      expect(run.status).toBe(0)
      return JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8'))
    }
    const mode = (value) => config(value === undefined ? {} : { SCOTRI_UI_AUTH_MODE: value }).authMode

    it('writes local when unset or empty', () => {
      expect(mode(undefined)).toBe('local')
      expect(mode('')).toBe('local')
    })
    it('keeps an explicit dev', () => {
      expect(mode('dev')).toBe('dev')
    })
    it('writes the display name and logo, and empty strings (the UI default) when unset', () => {
      expect(config({ SCOTRI_UI_APP_NAME: 'Contoso Data Desk', SCOTRI_UI_LOGO_URL: '/brand/logo' })).toEqual({
        authMode: 'local', appName: 'Contoso Data Desk', logoUrl: '/brand/logo' })
      expect(config()).toEqual({ authMode: 'local', appName: '', logoUrl: '' })
    })
    it('escapes a name with quotes and backslashes instead of breaking the file', () => {
      expect(config({ SCOTRI_UI_APP_NAME: 'Data "Desk" \\ Co' }).appName).toBe('Data "Desk" \\ Co')
    })
  })
})

describe('edge config for local sign-in', () => {
  const nginx = readFileSync(here('./nginx.conf.template'), 'utf8')
  const headers = readFileSync(here('./security-headers.conf'), 'utf8')

  it('no longer allows Microsoft sign-in in the CSP', () => {
    expect(nginx).not.toMatch(/microsoftonline/i)
    expect(headers).not.toMatch(/microsoftonline/i)
  })

  it('forwards /v1/auth to the API, as part of /v1', () => {
    const location = /location ~ \^\/\(v1\|health\)\(\/\|\$\) \{/
    expect(nginx).toMatch(location)
    // the regex covers every path under /v1: login, logout, set-password, password and config
    for (const path of ['/v1/auth/login', '/v1/auth/logout', '/v1/auth/logout-all', '/v1/auth/password', '/v1/auth/set-password', '/v1/auth/config']) {
      expect(/^\/(v1|health)(\/|$)/.test(path)).toBe(true)
    }
  })

  it('forwards the logo route to the API, so SCOTRI_UI_LOGO_URL=/brand/logo stays same-origin', () => {
    expect(nginx).toMatch(/location = \/brand\/logo \{[^}]*proxy_pass \$scotri_api;/)
  })

  it('serves /login and /set-password from the single-page app', () => {
    expect(nginx).toContain('try_files $uri $uri/ /index.html;')
  })
})
