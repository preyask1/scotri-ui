// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// deploy/15-scotri-env.envsh, as the nginx image's entrypoint sources it: SCOTRI_API_URL must be given
// and is reduced to scheme and host, so nginx's proxy_pass keeps each request's own path.
// Plain .mjs outside src/ so the app's type check (browser types only) doesn't see node:child_process.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./15-scotri-env.envsh', import.meta.url)).replace(/\\/g, '/')
const hasSh = spawnSync('sh', ['-c', 'exit 0']).status === 0

/** Source the script the way /docker-entrypoint.sh does, then print what it exported. */
function source(value) {
  const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT }
  if (value !== undefined) env.SCOTRI_API_URL = value
  const run = spawnSync('sh', ['-c', `. "${script}" && printf '%s' "$SCOTRI_API_URL"`], { env, encoding: 'utf8' })
  return { status: run.status, url: run.stdout, error: run.stderr }
}

describe.skipIf(!hasSh)('15-scotri-env.envsh', () => {
  it.each([
    ['https://scotri-api.internal.example-env-123.westeurope.azurecontainerapps.io',
      'https://scotri-api.internal.example-env-123.westeurope.azurecontainerapps.io'],
    ['http://api-custom', 'http://api-custom'],
    ['http://api-custom:8000', 'http://api-custom:8000'],
    ['https://api.internal.example/', 'https://api.internal.example'],
    ['https://api.internal.example///', 'https://api.internal.example'],
  ])('accepts %s as %s', (given, expected) => {
    expect(source(given)).toMatchObject({ status: 0, url: expected })
  })

  it.each([undefined, ''])('refuses to start without an address (%s)', (given) => {
    const { status, error } = source(given)
    expect(status).not.toBe(0)
    expect(error).toContain('SCOTRI_API_URL is not set')
  })

  it.each(['scotri-api', 'ftp://api', 'https://', 'https:///'])('refuses %s: no http(s) scheme and host', (given) => {
    const { status, error } = source(given)
    expect(status).not.toBe(0)
    expect(error).toContain('must start with http:// or https://')
  })

  it.each(['https://api.internal.example/v1', 'http://api/x/', 'http://api?x=1', 'http://api#a', 'http://a pi'])(
    'refuses %s: a path, query or space would replace every request path', (given) => {
      const { status, error } = source(given)
      expect(status).not.toBe(0)
      expect(error).toContain('scheme and host only')
    })

  it('no longer names a default API app', async () => {
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(script.replace(/^\/([a-z])\//i, '$1:/'), 'utf8')).not.toMatch(/:-http/)
  })
})
