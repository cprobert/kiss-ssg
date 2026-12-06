import { describe, it, expect } from 'vitest'
import {
  movedNames,
  removedDeclarations,
} from '../../.claude/skills/docs-sweep/scripts/moved-names.mjs'

// A function that leaves a lib/ file leaves every doc naming its old home
// stale, and nothing fails: five such lines survived a branch's per-slice
// sweeps until a review found them (2026-12-05). The scanner lists them.
const diff = [
  'diff --git a/lib/build-finish.js b/lib/build-finish.js',
  '--- a/lib/build-finish.js',
  '+++ b/lib/build-finish.js',
  '@@ -1,9 +1,3 @@',
  '-function writeAliasRedirects(state) {',
  '-export async function warnStale(state, what) {',
  '-const helper = () => 1',
  '+const helper = () => 2',
  '   function stays() {',
  'diff --git a/lib/hosting.js b/lib/hosting.js',
  '--- a/lib/hosting.js',
  '+++ b/lib/hosting.js',
  '+function writeAliasRedirects(state) {',
  '+function warnStale(state, what) {',
  'diff --git a/test/unit/x.test.js b/test/unit/x.test.js',
  '-function notLib() {',
  'diff --git a/lib/config.js b/lib/config.js',
  '-export function assertGone(x) {',
  '-  const inner = 1',
].join('\n')

describe('removedDeclarations', () => {
  it('lists the top-level names a lib file stopped declaring', () => {
    expect(removedDeclarations(diff)).toEqual([
      { file: 'lib/build-finish.js', name: 'writeAliasRedirects' },
      { file: 'lib/build-finish.js', name: 'warnStale' },
      { file: 'lib/config.js', name: 'assertGone' },
    ])
  })
})

describe('movedNames', () => {
  const lib = {
    'lib/build-finish.js': 'function stays() {}\nconst helper = () => 2\n',
    'lib/hosting.js':
      'function writeAliasRedirects(state) {}\nfunction warnStale(s) {}\n',
    'lib/config.js': 'export const other = 1\n',
  }

  it('names where each removed name lives now, and the doc lines left at its old home', () => {
    const docs = {
      'AIKB/redirects.md': [
        'The writer runs from `writeAliasRedirects(state)` in `lib/build-finish.js`.',
        'Now `writeAliasRedirects` in `lib/hosting.js`, moved from `lib/build-finish.js`.',
        'Nothing about it here.',
      ].join('\n'),
      'AIKB/config.md': 'assertGone in config.js checked the format.',
      'lib/build-finish.js':
        '// writeAliasRedirects lived here, build-finish.js',
    }
    const removed = removedDeclarations(diff)
    expect(movedNames({ removed, lib, docs })).toEqual([
      {
        name: 'writeAliasRedirects',
        from: 'lib/build-finish.js',
        now: ['lib/hosting.js'],
        // The line naming the new home too is left to the reader: it says
        // where the name went.
        lines: [
          'AIKB/redirects.md:1: The writer runs from `writeAliasRedirects(state)` in `lib/build-finish.js`.',
        ],
      },
      {
        name: 'warnStale',
        from: 'lib/build-finish.js',
        now: ['lib/hosting.js'],
        lines: [],
      },
      {
        name: 'assertGone',
        from: 'lib/config.js',
        now: [],
        lines: [
          'AIKB/config.md:1: assertGone in config.js checked the format.',
        ],
      },
    ])
  })

  it('leaves out a name its file still declares', () => {
    const removed = [{ file: 'lib/build-finish.js', name: 'stays' }]
    expect(movedNames({ removed, lib, docs: {} })).toEqual([])
  })

  it('finds the old home named by its AIKB doc, and not inside a longer file name', () => {
    const removed = [{ file: 'lib/build-finish.js', name: 'warnStale' }]
    const docs = {
      'AIKB/kiss.md': 'the step (`warnStale()`, `AIKB/build-finish.md`)',
      'lib/host-writers.js': 'warnStale reads build-finish.json, a fixture',
    }
    expect(movedNames({ removed, lib, docs })[0].lines).toEqual([
      'AIKB/kiss.md:1: the step (`warnStale()`, `AIKB/build-finish.md`)',
    ])
  })

  it('finds the old home at the end of a sentence, but not inside .json or .js.map', () => {
    const removed = [{ file: 'lib/build-finish.js', name: 'warnStale' }]
    const docs = {
      'AIKB/a.md': '`warnStale` runs in lib/build-finish.js.',
      'AIKB/b.md': '`warnStale` reads build-finish.json',
      'AIKB/c.md': '`warnStale` is mapped in build-finish.js.map',
    }
    expect(movedNames({ removed, lib, docs })[0].lines).toEqual([
      'AIKB/a.md:1: `warnStale` runs in lib/build-finish.js.',
    ])
  })

  it('matches the whole name, not a longer one that contains it', () => {
    const removed = [{ file: 'lib/build-finish.js', name: 'warnStale' }]
    const docs = { 'AIKB/x.md': '`warnStaleSoon` in build-finish.js' }
    expect(movedNames({ removed, lib, docs })[0].lines).toEqual([])
  })
})
