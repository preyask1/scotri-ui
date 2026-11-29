// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

// .github/workflows/deploy.yml, the only copy of this workflow (the full setup is in the Scotri engine's docs/azure/infra-handover.md).
// - The image address comes from the registry itself (az acr show loginServer), never built from the registry's
//   name: a registry with a domain-name-label scope has a hashed login server.
// - Supply chain: actions pinned by commit SHA, the OIDC token only for the deploy job, and only a
//   commit already on main deployed. The guard step itself runs here against a throwaway git repository.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

const workflow = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const code = workflow.split('\n').filter((line) => !line.trimStart().startsWith('#')).join('\n')
const GUARD = "Refuse a commit that isn't on main"

/** The `run: |` block of the step named `name`, dedented. */
function stepScript(name) {
  const lines = workflow.split('\n')
  const at = lines.findIndex((line) => line.trim() === `- name: ${name}`)
  expect(at, `step "${name}"`).toBeGreaterThan(-1)
  const run = lines.findIndex((line, i) => i > at && line.trim() === 'run: |')
  const indent = (line) => line.length - line.trimStart().length
  const body = []
  for (const line of lines.slice(run + 1)) {
    if (line.trim() && indent(line) <= indent(lines[run])) break
    body.push(line)
  }
  const margin = Math.min(...body.filter((l) => l.trim()).map(indent))
  return body.map((l) => l.slice(margin)).join('\n')
}

/** The deploy job's text: from `  deploy:` to the end (it is the last job). */
const deployJob = workflow.slice(workflow.indexOf('\n  deploy:\n'))

describe('deploy workflow image address', () => {
  it('reads the login server from the registry', () => {
    expect(code).toContain('az acr show --name "$ACR" --query loginServer --output tsv')
    expect(code).toContain('--image "$LOGIN_SERVER/scotri-ui:$SHA"')
  })

  it('never builds the address from the registry name', () => {
    expect(code).not.toMatch(/\.azurecr\.\w/)
  })
})

describe('deploy workflow supply chain', () => {
  it('pins every action by commit SHA', () => {
    const uses = [...code.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1])
    expect(uses.length).toBeGreaterThan(0)
    for (const action of uses) expect(action).toMatch(/@[0-9a-f]{40}$/)
  })

  it('gives the OIDC token to the deploy job only', () => {
    expect(code.match(/id-token:\s*write/g)).toHaveLength(1)
    expect(deployJob).toMatch(/id-token:\s*write/)
    expect(code).toMatch(/^permissions:\n {2}contents: read/m)
  })

  it('checks the commit is on main, with full history, before signing in to Azure', () => {
    const checkout = deployJob.indexOf('actions/checkout@')
    const guard = deployJob.indexOf(`- name: ${GUARD}`)
    const login = deployJob.indexOf('azure/login@')
    expect(checkout).toBeGreaterThan(-1)
    expect(guard).toBeGreaterThan(checkout)
    expect(login).toBeGreaterThan(guard)
    expect(deployJob.slice(checkout, guard)).toMatch(/fetch-depth: 0/)
  })
})

const hasGitAndSh = spawnSync('git', ['--version']).status === 0 && spawnSync('sh', ['-c', 'exit 0']).status === 0

describe.skipIf(!hasGitAndSh)('the main-only guard, run', () => {
  const root = mkdtempSync(join(tmpdir(), 'scotri-ui-guard-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: join(root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' }
  writeFileSync(join(root, 'gitconfig'), '[init]\n\tdefaultBranch = main\n')
  const git = (cwd, ...args) => {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
    return r.stdout.trim()
  }

  // origin: one commit on main, one on a side branch that main doesn't contain.
  const origin = join(root, 'origin')
  git(root, 'init', '-q', origin)
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'on main')
  const onMain = git(origin, 'rev-parse', 'HEAD')
  git(origin, 'switch', '-q', '-c', 'feature')
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'not on main')
  const offMain = git(origin, 'rev-parse', 'HEAD')
  git(origin, 'switch', '-q', 'main')

  function guard(commit) {
    const work = join(root, `work-${commit.slice(0, 7)}`)
    git(root, 'clone', '-q', '--no-checkout', origin, work)
    git(work, 'checkout', '-q', commit)
    const run = spawnSync('sh', ['-e', '-c', stepScript(GUARD)], { cwd: work, env: { ...env, REF: commit }, encoding: 'utf8' })
    return { status: run.status, out: run.stdout + run.stderr }
  }

  // Real git clones: slow on Windows while the rest of the suite runs in parallel.
  const GIT_TIMEOUT_MS = 30_000

  it('lets a commit on main through', () => {
    expect(guard(onMain).status).toBe(0)
  }, GIT_TIMEOUT_MS)

  it('refuses a commit main does not contain', () => {
    const { status, out } = guard(offMain)
    expect(status).not.toBe(0)
    expect(out).toContain('is not on main')
  }, GIT_TIMEOUT_MS)
})
