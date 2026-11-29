// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
//
// Provenance (NOTICE, AGENTS.md): every source file carries the copyright header, index.html carries the
// engine marker, and the license files are present. Plain .mjs outside src/ so the app's type check
// (browser types only) doesn't see node:* modules.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const HEADER = 'Copyright (c) 2026 Preyas Kulshrestha.'
const SOURCE = /\.(ts|tsx|js|mjs|css|html)$/

/** The source files in the repository: tracked or about to be, by git; none when this is not a checkout. */
function sourceFiles() {
  try {
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
    return out.split('\n').filter((f) => SOURCE.test(f) && existsSync(join(ROOT, f)))
  } catch {
    return []
  }
}

const read = (file) => readFileSync(join(ROOT, file), 'utf8')
const files = sourceFiles()

describe.skipIf(files.length === 0)('provenance', () => {
  it('finds the source files to check', () => {
    expect(files).toContain('index.html')
    expect(files).toContain('src/main.tsx')
  })

  it('puts the copyright header at the top of every source file', () => {
    const missing = files.filter((f) => !read(f).slice(0, 400).includes(HEADER))
    expect(missing, `add the copyright header (see any .ts file) to: ${missing.join(', ')}`).toEqual([])
  })

  it('marks index.html with the engine generator tag', () => {
    expect(read('index.html')).toMatch(/<meta name="generator" content="scotri-engine\/[0-9a-f]{8}"/)
  })
})

describe('provenance files', () => {
  it('keeps the license, notice and agent notes', () => {
    for (const name of ['LICENSE', 'NOTICE', 'AGENTS.md']) expect(read(name)).toContain('Preyas Kulshrestha')
  })
})
