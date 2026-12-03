import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import Kiss from '../lib/kiss.js'
import { resolveConfig } from '../lib/config.js'

const root = path.resolve(import.meta.dirname, '..')
const strip = (ext) => (f) =>
  f.endsWith(ext) && f.replace(new RegExp(`\\${ext}$`), '')
const modules = fs
  .readdirSync(path.join(root, 'lib'))
  .map(strip('.js'))
  .filter(Boolean)
const docs = fs
  .readdirSync(path.join(root, 'AIKB'))
  .map(strip('.md'))
  .filter(Boolean)
const claudeMd = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8')
const llmsTxt = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8')
const guideMd = fs.readFileSync(path.join(root, 'GUIDE.md'), 'utf8')

// Pulls the object literal out of the first ```js fenced block found after
// `marker`, and evaluates it. Doc-block extraction, not a general parser —
// good enough for the one config-defaults block each doc ships.
function extractDefaultsBlock(text, marker) {
  const markerIndex = text.indexOf(marker)
  if (markerIndex === -1) throw new Error(`marker not found: "${marker}"`)
  const fenceStart = text.indexOf('```js', markerIndex)
  if (fenceStart === -1) throw new Error(`no \`\`\`js fence after "${marker}"`)
  const codeStart = text.indexOf('\n', fenceStart) + 1
  const fenceEnd = text.indexOf('```', codeStart)
  const code = text.slice(codeStart, fenceEnd)
  return new Function(`return (${code})`)()
}
// Every method that is not underscore-prefixed is part of the published
// contract, so llms.txt (which ships in the tarball) has to name it.
const publicMethods = Object.getOwnPropertyNames(Kiss.prototype).filter(
  (name) =>
    name !== 'constructor' &&
    !name.startsWith('_') &&
    typeof Kiss.prototype[name] === 'function',
)
// Docs that describe the repo rather than one `lib/` module, so they have no
// module to be orphaned against and no public interface to template. Named as
// a set rather than inline: `testing` was special-cased by name in three
// places, and the second cross-cutting doc is the point at which that stops
// scaling.
const CROSS_CUTTING = new Set(['testing', 'design', 'upstream'])

const HEADINGS = [
  '## Responsibility',
  '## Public interface',
  '## Depends on',
  '## Depended on by',
  '## Non-obvious behavior',
]

describe('AIKB stays in sync with lib/', () => {
  it.each(modules)('lib/%s.js has AIKB/%s.md', (m) => {
    expect(docs).toContain(m)
  })

  it.each(docs)('AIKB/%s.md is listed in the CLAUDE.md lookup table', (d) => {
    expect(claudeMd).toContain(`AIKB/${d}.md`)
  })

  it.each(docs.filter((d) => !CROSS_CUTTING.has(d)))(
    'AIKB/%s.md has a matching lib/%s.js',
    (d) => {
      expect(modules).toContain(d)
    },
  )

  it.each(docs.filter((d) => !CROSS_CUTTING.has(d)))(
    'AIKB/%s.md follows the module template',
    (d) => {
      const text = fs.readFileSync(path.join(root, 'AIKB', `${d}.md`), 'utf8')
      let last = -1
      for (const h of HEADINGS) {
        const at = text.indexOf(h)
        expect(at, `${d}.md missing "${h}"`).toBeGreaterThan(last)
        last = at
      }
    },
  )
})

// `kiss-ssg init` writes `@node_modules/kiss-ssg/llms.txt` into a site's
// CLAUDE.md, so every character here is loaded into every session of every
// site. It grew from 5.7k to 130k in five weeks, one API passage at a time,
// until a site's instruction files ran past Claude Code's 150k budget. It is
// an index: the detail lives in GUIDE.md and the skills, and llms.txt links to
// them. Raise this cap only by cutting something else.
const LLMS_TXT_MAX_CHARS = 16_000

describe('llms.txt stays an index', () => {
  it(`is at most ${LLMS_TXT_MAX_CHARS} characters`, () => {
    expect(llmsTxt.length).toBeLessThanOrEqual(LLMS_TXT_MAX_CHARS)
  })
})

describe('llms.txt documents the public API', () => {
  it.each(publicMethods)('llms.txt names .%s()', (name) => {
    expect(llmsTxt).toContain(`\`.${name}(`)
  })
})

// The same net one file over: a helper is a published surface too, and the two
// docs that enumerate the roster (llms.txt § Helpers and the AIKB doc) are the
// ones a new helper is quietly left out of. Read off
// `registerHelper('<name>'` rather than a hand-kept list, so the source is the
// only place the roster lives. The built-in extensions register theirs from
// their own files (`lib/extensions.js` imports each), so those are read too.
const extensionFiles = [
  ...fs
    .readFileSync(path.join(root, 'lib', 'extensions.js'), 'utf8')
    .matchAll(/^import .* from '\.\/([^']+\.js)'/gm),
].map((match) => match[1])
const helperNames = ['handlebars-helpers.js', ...extensionFiles].flatMap(
  (file) =>
    [
      ...fs
        .readFileSync(path.join(root, 'lib', file), 'utf8')
        .matchAll(/registerHelper\('([^']+)'/g),
    ].map((match) => match[1]),
)
const helpersDoc = fs.readFileSync(
  path.join(root, 'AIKB', 'handlebars-helpers.md'),
  'utf8',
)

describe('every built-in helper is documented', () => {
  const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // The heading itself, anchored to its own line — llms.txt also mentions
  // `## Helpers` inline, and slicing from that mention cuts the section off
  // before it starts.
  const section = (text, heading) => {
    const at = text.indexOf(`\n${heading}\n`)
    expect(at, `no "${heading}" section`).toBeGreaterThan(-1)
    const next = text.indexOf('\n## ', at + heading.length + 1)
    return text.slice(at, next === -1 ? text.length : next)
  }
  // § Helpers is llms.txt's one roster. A second, one-line copy on the
  // `kiss.handlebars` bullet was cut for the 16,000-character cap (2026-11-01).
  const llmsHelpers = section(llmsTxt, '## Helpers')

  it('finds the roster in lib/handlebars-helpers.js', () => {
    expect(helperNames.length).toBeGreaterThan(5)
  })

  it('finds the extensions’ helpers in their own files', () => {
    expect(extensionFiles).toContain('learning-packages.js')
    expect(helperNames).toContain('scormBridge')
  })

  it.each(helperNames)('llms.txt § Helpers documents %s', (name) => {
    expect(llmsHelpers).toMatch(new RegExp(`^- \`${escaped(name)}`, 'm'))
  })

  it.each(helperNames)('AIKB/handlebars-helpers.md documents %s', (name) => {
    expect(helpersDoc).toMatch(new RegExp(`^\\s*- \`${escaped(name)}`, 'm'))
  })
})

// D-10: the shipped config docs are a strictly smaller object than
// DEFAULT_CONFIG/DEFAULT_FOLDERS unless something re-checks them against the
// resolver every time a default changes. `.toEqual` (not `.toStrictEqual`)
// is deliberate: `resolveConfig({})` never has a `siteUrl` key at all, while
// llms.txt documents it inline as `siteUrl: undefined` for discoverability —
// an explicit `undefined` and an absent key are the same shape to a consumer.
describe('shipped config defaults match resolveConfig({})', () => {
  const defaults = resolveConfig({})

  it('llms.txt § Config matches resolveConfig({})', () => {
    const documented = extractDefaultsBlock(llmsTxt, '## Config')
    expect(documented).toEqual(defaults)
  })

  it('GUIDE.md default config block matches resolveConfig({})', () => {
    const documented = extractDefaultsBlock(
      guideMd,
      'The default config options are:',
    )
    expect(documented).toEqual(defaults)
  })
})
