// The published types are generated, not written, so they can go stale in two
// directions: a JSDoc edit nobody regenerated, and a declaration that no longer
// says what a consumer needs. Both are checked here — the first by regenerating
// and byte-comparing, the second by type-checking a plain-JS fixture site
// against the checked-in declarations exactly as a consumer would.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { emitTypes } from '../../scripts/emit-types.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const checkedIn = path.join(root, 'types')
const declarations = (dir) =>
  fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.d.ts'))
    .sort()

describe('types/ is what `npm run types` emits', () => {
  let temp
  let fresh

  beforeAll(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kiss-types-'))
    fresh = emitTypes({ outDir: temp })
  })

  afterAll(() => fs.rmSync(temp, { recursive: true, force: true }))

  it('emits one declaration per lib module', () => {
    const modules = fs
      .readdirSync(path.join(root, 'lib'))
      .filter((f) => f.endsWith('.js'))
      .map((f) => f.replace(/\.js$/, '.d.ts'))
      .sort()
    expect(fresh.files).toEqual(modules)
    expect(declarations(checkedIn)).toEqual(modules)
  })

  it.each(declarations(checkedIn))(
    'types/%s is byte-identical to a fresh emit',
    (file) => {
      expect(
        fs.readFileSync(path.join(checkedIn, file), 'utf8'),
        `types/${file} is stale: run \`npm run types\` and commit the result`,
      ).toBe(fs.readFileSync(path.join(temp, file), 'utf8'))
    },
  )
})

// The declarations a consuming site's editor reads: every file reachable from
// the entry by an `import("./…")` or `from './…'`. The extension moves hold
// this list as it is (planning/plans/2026-12-02-extension-contract.md §5 and
// §9), so it is pinned here rather than re-counted by hand at each move. A
// module joining or leaving it is a public-surface change to decide, not a
// count to update. The files' contents may change where they declare engine
// internals: the hosting move took its tables and writers out of three of
// them, and what a site can name in them is pinned by its emitted text in
// test/integration/hosting-pin.test.js instead.
describe('the public type closure', () => {
  const closure = () => {
    const seen = new Set()
    const queue = ['kiss.d.ts']
    while (queue.length > 0) {
      const file = /** @type {string} */ (queue.pop())
      if (seen.has(file)) continue
      seen.add(file)
      const text = fs.readFileSync(path.join(checkedIn, file), 'utf8')
      for (const match of text.matchAll(
        /(?:import\(|from )['"]\.\/([^'"]+?)(?:\.js)?['"]/g,
      ))
        queue.push(`${match[1]}.d.ts`)
    }
    return [...seen].sort()
  }

  // web-scripts.d.ts joined at move 2 (2026-12-04): consent.d.ts re-exports
  // the four names moved to lib/web-scripts.js, so its declaration is reached.
  it('is the entry and the eighteen declarations it reaches', () => {
    expect(closure()).toEqual([
      'aikb.d.ts',
      'audit.d.ts',
      'build-report.d.ts',
      'cache-headers.d.ts',
      'config.d.ts',
      'consent.d.ts',
      'css-purge.d.ts',
      'dependency-graph.d.ts',
      'html-split.d.ts',
      'images.d.ts',
      'kiss.d.ts',
      'output-registry.d.ts',
      'packages.d.ts',
      'partials.d.ts',
      'pipeline.d.ts',
      'redirects.d.ts',
      'robots.d.ts',
      'utils.d.ts',
      'web-scripts.d.ts',
    ])
  })
})

describe('the entry declaration keeps its load-bearing exports', () => {
  const entry = fs.readFileSync(path.join(checkedIn, 'kiss.d.ts'), 'utf8')

  it('keeps the default export', () => {
    expect(entry).toContain('export default Kiss;')
  })

  // tsc drops the quotes when it emits this from a .js source, which is a
  // syntax error — see `quoteStringExportNames` in scripts/emit-types.mjs. It
  // is the line that makes `require('kiss-ssg')` return the class.
  it("keeps the quoted 'module.exports' export, and the utils re-export", () => {
    expect(entry).toContain("export { Kiss as 'module.exports', utils")
    expect(entry).toContain("import utils from './utils.js';")
  })

  // The `exports` map has one entry, so anything public has to be reachable
  // from `'kiss-ssg'` itself — llms.txt says so in as many words. A renderer
  // that a custom `redirects.format` writer is meant to build on is public by
  // that rule, and it has to be in the *declarations* too or a typed consumer
  // gets `has no exported member` against a function that is really there.
  it.each([
    'renderRedirects',
    'renderRedirectsJson',
    'renderFirebaseRedirects',
    'renderVercelRedirects',
    'renderHtaccessRedirects',
  ])('re-exports %s for a custom redirects.format writer', (name) => {
    expect(entry).toContain(name)
  })

  it.each([
    'KissConfig',
    'KissConfigInput',
    'KissFolders',
    'PageOptions',
    'PagesOptions',
    'PageOptionsPatch',
    'KissController',
    'BuildData',
    'BuildFailure',
    'BuildError',
    'SitemapOptions',
    'WatchOptions',
  ])('exports %s as a named type', (name) => {
    expect(entry).toContain(`export type ${name} `)
  })

  // A `@returns` that is not the JSDoc block directly above its definition is
  // not that method's at all. Inserting `_loadHelpers` between this block and
  // `registerPartials()` silently downgraded a documented `string[]` to
  // `any[]` in the published declarations — the same displacement hazard
  // CLAUDE.md names for `@private @type` fields, and the byte-identity check
  // above cannot see it, because a fresh emit is wrong in the same way.
  it('keeps registerPartials typed, rather than orphaning its JSDoc', () => {
    expect(entry).toContain('registerPartials(): string[];')
  })

  // The same hazard, one file over: describeEngine was inserted between
  // parseArgs and its JSDoc, and the published signature went from
  // `argv?: string[]` to `argv?: any[]`. Codex, on the close's review.
  it('keeps parseArgs typed in check.d.ts, rather than orphaning its JSDoc', () => {
    const check = fs.readFileSync(
      new URL('../../types/check.d.ts', import.meta.url),
      'utf8',
    )
    expect(check).toContain('parseArgs(argv?: string[]): CheckArgs;')
  })

  it('keeps every private member out of the documented surface', () => {
    expect(entry).not.toMatch(/^ {4}_[A-Za-z]+[:(]/m)
  })
})

const typeCheck = (project) =>
  spawnSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
      '-p',
      path.join(root, project),
    ],
    { cwd: root, encoding: 'utf8' },
  )

// `file.js(12,6): error TS2339: Property 'buildIt' does not exist …`
const reported = (result) =>
  [
    ...`${result.stdout ?? ''}`.matchAll(
      /([\w.-]+\.js)\((\d+),\d+\): error (TS\d+): ([^\n]*)/g,
    ),
  ].map(([, file, line, code, message]) => ({
    file,
    line: Number(line),
    code,
    message,
  }))

describe('a plain-JS consumer type-checks against the shipped declarations', () => {
  it('site.js is clean', () => {
    const result = typeCheck('test/fixtures/consumer/tsconfig.json')
    expect(reported(result)).toEqual([])
    expect(result.status).toBe(0)
  })

  it('bad.js reports exactly the three deliberate mistakes', () => {
    const errors = reported(
      typeCheck('test/fixtures/consumer/tsconfig.bad.json'),
    )
    expect(errors.map(({ line, code }) => `${line}:${code}`)).toEqual([
      '8:TS2322', // cleanBuild: 1
      '9:TS2561', // folders: { biuld }
      '12:TS2339', // kiss.buildIt()
    ])
    expect(errors[0].message).toContain(
      `not assignable to type 'boolean | "atomic"`,
    )
    expect(errors[1].message).toContain("'biuld' does not exist")
    expect(errors[2].message).toContain("Property 'buildIt' does not exist")
  })
})
