// The docs-sweep skill's scope script resolves the base branch first, and
// `base-branch.mjs` throws `BaseBranchError` when there is nothing to diff
// against (a branch with no commit yet). gates.mjs and the base-branch CLI
// report that in one line; the scope script crashed with a stack trace
// (code review, round 12).
import { describe, it, expect, afterAll } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(
  new URL('../../.claude/skills/docs-sweep/scripts/scope.mjs', import.meta.url),
)

describe('docs-sweep scope', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kiss-scope-'))
  const emptyConfig = path.join(root, 'empty.gitconfig')
  fs.writeFileSync(emptyConfig, '')
  // KISS_BASE_BRANCH too: the scope script resolves the base, and a caller
  // that sets it would name a base these repositories do not have.
  const env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) => !key.startsWith('GIT_') && key !== 'KISS_BASE_BRANCH',
      ),
    ),
    GIT_CONFIG_GLOBAL: emptyConfig,
    GIT_CONFIG_NOSYSTEM: '1',
  }
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

  // Round 21: git quotes a non-ASCII path unless asked not to, and the quoted
  // name matched no rule, so its doc obligation never fired.
  it('fires the rule for a changed file whose path has an accent', () => {
    const repo = path.join(root, 'accent')
    fs.mkdirSync(path.join(repo, 'lib'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# x\n')
    const git = (...args) =>
      execFileSync('git', args, { cwd: repo, env, stdio: 'ignore' })
    const commit = (m) =>
      git('-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '-m', m)
    git('init', '-q', '-b', 'main')
    git('add', '.')
    commit('base')
    git('checkout', '-q', '-b', 'feat')
    const skill = path.join(repo, '.claude/skills/café/SKILL.md')
    fs.mkdirSync(path.dirname(skill), { recursive: true })
    fs.writeFileSync(skill, '# café\n')
    git('add', '.')
    commit('a skill')
    const result = spawnSync('node', [script], {
      cwd: repo,
      env,
      encoding: 'utf8',
    })
    expect(result.stdout).toContain('▶ Skills  (.claude/skills/café/SKILL.md)')
  })

  // Copilot on PR #120: a whole-module rename showed only as a rename, with
  // no removed line, so nothing was found; the repository's own skills were
  // not searched; and a sentence ending on the file name did not match.
  it('lists a name moved by a whole-file rename, in a repository skill, at a sentence end', () => {
    const repo = path.join(root, 'renamed')
    fs.mkdirSync(path.join(repo, 'lib'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# x\n')
    fs.writeFileSync(
      path.join(repo, 'lib/old-home.js'),
      'export function moveMe() {\n  return 1\n}\n',
    )
    const skill = path.join(repo, '.claude/skills/ritual/SKILL.md')
    fs.mkdirSync(path.dirname(skill), { recursive: true })
    fs.writeFileSync(skill, '# ritual\n\nCall `moveMe`, in lib/old-home.js.\n')
    const git = (...args) =>
      execFileSync('git', args, { cwd: repo, env, stdio: 'ignore' })
    const commit = (m) =>
      git('-c', 'user.name=t', '-c', 'user.email=t@e', 'commit', '-q', '-m', m)
    git('init', '-q', '-b', 'main')
    git('add', '.')
    commit('base')
    git('checkout', '-q', '-b', 'feat')
    git('mv', 'lib/old-home.js', 'lib/new-home.js')
    commit('the whole module moves')
    const result = spawnSync('node', [script], {
      cwd: repo,
      env,
      encoding: 'utf8',
    })
    expect(result.stdout).toContain('moveMe: lib/old-home.js → lib/new-home.js')
    expect(result.stdout).toContain(
      '.claude/skills/ritual/SKILL.md:3: Call `moveMe`, in lib/old-home.js.',
    )
  })

  it('says in one line that a base with no commit has nothing to diff', () => {
    const repo = path.join(root, 'unborn')
    fs.mkdirSync(path.join(repo, 'lib'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# x\n')
    execFileSync('git', ['init', '-q', '-b', 'main'], {
      cwd: repo,
      env,
      stdio: 'ignore',
    })
    const result = spawnSync('node', [script], {
      cwd: repo,
      env,
      encoding: 'utf8',
    })
    expect(result.status).toBe(2)
    expect(result.stderr).toBe(
      'docs-sweep: base-branch: main has no commit here or on origin yet, so there is nothing to diff against\n',
    )
  })
})
