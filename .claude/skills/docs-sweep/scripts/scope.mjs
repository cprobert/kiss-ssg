#!/usr/bin/env node
// Scope scanner for the docs-sweep skill.
//
// GATHER half: diff the branch against its base, map each changed file to the
// documentation surfaces it puts at risk, and print a checklist. The JUDGE half
// — open each triggered doc, decide whether it is actually stale, edit it —
// stays in SKILL.md. "Which docs does this diff endanger" is mechanical and easy
// to do incompletely by hand; "is this prose still true" is not scriptable.
//
// This script is the single source of truth for the trigger map. Exits 0 with
// its checklist, or 2 when it cannot run: not at the repo root, or a base with
// nothing to diff against.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  BaseBranchError,
  resolveBaseBranch,
} from '../../../../scripts/base-branch.mjs'
import { movedNames, removedDeclarations } from './moved-names.mjs'

const ROOT = process.cwd()
if (!existsSync(join(ROOT, 'CLAUDE.md')) || !existsSync(join(ROOT, 'lib'))) {
  console.error(
    'docs-sweep: run from the repo root (CLAUDE.md + lib/ expected).',
  )
  process.exit(2)
}

const git = (args) => {
  try {
    return execFileSync('git', args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

// A base with nothing to diff against (a branch with no commit yet) is one
// line, as in gates.mjs, never a stack trace (round 12).
let BASE
try {
  BASE = resolveBaseBranch(ROOT)
} catch (error) {
  if (!(error instanceof BaseBranchError)) throw error
  console.error(`docs-sweep: ${error.message}`)
  process.exit(2)
}
const commits = git(['log', `${BASE}..HEAD`, '--oneline'])
// -z: git quotes a non-ASCII path otherwise, and a quoted name matched no rule
// (round 21). Fields are NUL-separated: a status, then one path, or two for a
// rename or a copy (`R100`, `C75`), of which the second is the new name.
const changed = []
{
  const fields = git(['diff', `${BASE}...HEAD`, '--name-status', '-z'])
    .split('\0')
    .filter(Boolean)
  for (let i = 0; i < fields.length;) {
    const status = fields[i++]
    if (/^[RC]/.test(status)) i++
    changed.push({ status: status[0], file: fields[i++].replace(/\\/g, '/') })
  }
}

const libModule = (f) => (/^lib\/([\w-]+)\.js$/.exec(f) ?? [])[1]

// The trigger map. `test(file, status)` decides whether a changed file fires an
// obligation; `docs(files)` returns what to review — lines prefixed "ACTION:"
// are commands to run rather than docs to read.
const RULES = [
  {
    label: 'Engine module changed',
    test: (f) => Boolean(libModule(f)),
    docs: (files) =>
      files.map((f) => `AIKB/${libModule(f)}.md — the module's own notes`),
  },
  {
    label: 'Engine module added or removed',
    test: (f, status) =>
      Boolean(libModule(f)) && (status === 'A' || status === 'D'),
    docs: () => [
      'CLAUDE.md → the AIKB lookup table (one row per lib/ module)',
      'ACTION: npx vitest run test/aikb.test.js — it fails on a missing doc, an orphaned doc, an unlisted doc, or a dropped template heading',
    ],
  },
  {
    label: 'Public API surface (lib/kiss.js)',
    test: (f) => f === 'lib/kiss.js',
    docs: () => [
      "GUIDE.md → the method's section (the rules; it ships in the npm package)",
      'llms.txt → ## API (one index line per method — the 16k cap in test/aikb.test.js holds it to that)',
      'README.md → usage docs',
      'CLAUDE.md → ## Pipeline in one paragraph',
      'plugins/*/skills/*/SKILL.md → the skills an agent follows; test/unit/skill-coverage.test.js pins which skill must name which feature — add a row for a new one',
    ],
  },
  {
    label: 'Config shape (lib/config.js)',
    test: (f) => f === 'lib/config.js',
    docs: () => [
      'llms.txt and GUIDE.md → the config defaults block (test/aikb.test.js checks both)',
      "GUIDE.md → the options table and the key's own section",
      'README.md → config docs',
      // A new config key is a feature an agent should reach for, so the same
      // obligation applies as for a `lib/kiss.js` change. Added after
      // `folders.helpers` shipped and two skills kept teaching the placement
      // it exists to correct: the key arrived through config.js alone, and
      // this rule said nothing about skills.
      'plugins/*/skills/*/SKILL.md → a new or changed config key is a feature a skill must teach; check none of them still describes the shape it replaced',
    ],
  },
  {
    label: 'Built-in Handlebars helpers',
    test: (f) => f === 'lib/handlebars-helpers.js',
    docs: () => [
      'llms.txt → ## Helpers (one line per helper) and the `kiss.handlebars` roster',
      'GUIDE.md → ### Helpers (the rules)',
      'README.md → helpers section',
    ],
  },
  {
    label: 'Sitemap behaviour',
    test: (f) => f === 'lib/sitemap.js',
    docs: () => [
      'GUIDE.md → ### .sitemap() (per-page opt-out and override options)',
      'README.md → sitemap section',
      'examples/6-sitemap.js — still representative?',
    ],
  },
  {
    label: 'Test suite / conventions',
    test: (f) => f.startsWith('test/'),
    docs: () => ['AIKB/testing.md — layout, conventions, gotchas'],
  },
  {
    label: 'Package manifest',
    test: (f) => f === 'package.json',
    docs: () => [
      'CLAUDE.md → ## What this is (the `files` whitelist) and ## Commands',
      'README.md → ## Requirements (if `engines.node` moved)',
      'ACTION: npm run gates — the pack gate proves llms.txt and AIKB/ still ship',
    ],
  },
  {
    label: 'Examples',
    test: (f) => /^examples\/[\w-]+\.js$/.test(f),
    docs: () => [
      'package.json → the eg1…egN scripts',
      'README.md, llms.txt § Docs and GUIDE.md § Building more than one site → the examples list and its count',
      'CLAUDE.md → ## Commands',
    ],
  },
  {
    label: 'Dev tooling scripts',
    test: (f) => /^scripts\/[\w-]+\.mjs$/.test(f),
    docs: () => ['CLAUDE.md → ## Commands'],
  },
  {
    label: 'Skills',
    test: (f) => f.startsWith('.claude/skills/'),
    docs: () => ['CLAUDE.md → ## Git workflow (the skill it describes)'],
  },
  {
    label: 'Docs-site source',
    test: (f) => f.startsWith('src/'),
    docs: () => [
      'ACTION: `node docs` to regenerate docs/ — it builds and exits; `--dev` is the live preview, built into .preview/, which does not exit',
    ],
  },
  {
    label: 'Build output committed by hand',
    test: (f) => f.startsWith('docs/'),
    docs: () => [
      'ACTION: docs/ is build output (docs.js empties it every run) — hand edits belong in src/, specs and plans in planning/',
    ],
  },
]

const fired = []
for (const rule of RULES) {
  const files = changed
    .filter((c) => rule.test(c.file, c.status))
    .map((c) => c.file)
  if (files.length)
    fired.push({ label: rule.label, files, docs: rule.docs(files) })
}
const triggeredFiles = new Set(fired.flatMap((r) => r.files))
const untriggered = changed.filter((c) => !triggeredFiles.has(c.file))

console.log('DOCS-SWEEP SCOPE')
console.log(`base branch: ${BASE}`)
console.log(
  commits
    ? `commits since ${BASE}:\n${commits}`
    : `no commits since ${BASE} (nothing to sweep)`,
)
console.log('')
if (fired.length === 0) {
  console.log('✓ No documentation obligations fired for this diff.')
} else {
  console.log(
    'Triggered obligations — review each, then judge whether it is actually stale:',
  )
  for (const r of fired) {
    console.log(`\n▶ ${r.label}  (${r.files.join(', ')})`)
    for (const d of r.docs)
      console.log(`    ${d.startsWith('ACTION:') ? d : '→ ' + d}`)
  }
}
console.log('')
if (untriggered.length) {
  console.log('Changed files with no doc obligation (informational):')
  for (const c of untriggered) console.log(`    ${c.status} ${c.file}`)
  console.log('')
}
// Moved names: each function the branch took out of a lib/ file, where it
// lives now, and every line in the docs (and lib/ comments) that still names
// it beside the file it left. A retired CLAUDE.md rule asked for this grep by
// hand and the lesson still recurred, so it is mechanical here.
{
  // `--no-renames`: a whole module moved shows as a rename with no removed
  // line, and its every function would be missed (Copilot, PR #120).
  const removed = removedDeclarations(
    git(['diff', '--no-renames', `${BASE}...HEAD`, '--', 'lib']),
  )
  if (removed.length) {
    const read = (path) => readFileSync(join(ROOT, path), 'utf8')
    const under = (dir, test) =>
      existsSync(join(ROOT, dir))
        ? readdirSync(join(ROOT, dir), { recursive: true })
            .map((name) => `${dir}/${String(name).replace(/\\/g, '/')}`)
            .filter(test)
        : []
    const libFiles = under('lib', (p) => /^lib\/[^/]+\.js$/.test(p))
    const lib = Object.fromEntries(libFiles.map((p) => [p, read(p)]))
    const docPaths = [
      ...under('AIKB', (p) => p.endsWith('.md')),
      ...under('plugins', (p) => p.endsWith('.md')),
      // The repository's own ritual skills, as SKILL.md promises.
      ...under('.claude/skills', (p) => p.endsWith('.md')),
      ...['GUIDE.md', 'llms.txt', 'README.md', 'CLAUDE.md', 'CONTRIBUTING.md'],
      ...libFiles,
    ].filter((p) => existsSync(join(ROOT, p)))
    const docs = Object.fromEntries(docPaths.map((p) => [p, read(p)]))
    const moved = movedNames({ removed, lib, docs })
    if (moved.length) {
      console.log(
        'Moved names — a function this branch took out of a lib/ file, and each line that still names it beside its old home (judge each: a line may name it there on purpose):',
      )
      for (const { name, from, now, lines } of moved) {
        console.log(
          `    ${name}: ${from} → ${now.length ? now.join(', ') : 'no lib/ file (removed)'}`,
        )
        for (const line of lines) console.log(`        ${line}`)
      }
      console.log('')
    }
  }
}

console.log(
  'Next: open each triggered doc and judge staleness (the scope is mechanical; staleness is not). ' +
    'Then prettier-check only the files you edit — do NOT re-run the suite here (`npm run gates` owns that, ' +
    'and doc edits are Markdown-only).',
)
