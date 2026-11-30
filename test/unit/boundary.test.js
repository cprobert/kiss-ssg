// The boundary a rename cannot satisfy (planning/plans/2026-11-29-phase-3-
// build-state.md § 6). `Kiss` keeps no private member, and the satellites
// reach the build state only through a parameter typed as the parts they
// read: a `state` with no `Pick` is `any` under the repo's non-strict
// typecheck, so a bare rename of `kiss` to `state` would type-check and
// prove nothing.
import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

const lib = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../lib',
)
const read = (name) => fs.readFileSync(path.join(lib, name), 'utf8')

const SATELLITES = [
  'staging.js',
  'asset-copy.js',
  'page-registry.js',
  'build-finish.js',
  'rebuild.js',
  'site-helpers.js',
  'run-state.js',
]

// Each function declaration's name, its parameter list's top-level names and
// the JSDoc block that ends on the line directly above it, if any.
const functionsOf = (text) => {
  const found = []
  const pattern = /^(export )?(?:async )?function\s*\*?\s*(\w+)\s*\(/gm
  for (const match of text.matchAll(pattern)) {
    let depth = 1
    let i = match.index + match[0].length
    const start = i
    while (depth > 0 && i < text.length) {
      if ('([{'.includes(text[i])) depth++
      else if (')]}'.includes(text[i])) depth--
      i++
    }
    const list = text.slice(start, i - 1)
    const names = []
    let level = 0
    let current = ''
    for (const char of list) {
      if ('([{'.includes(char)) level++
      if (')]}'.includes(char)) level--
      if (char === ',' && level === 0) {
        names.push(current)
        current = ''
      } else current += char
    }
    names.push(current)
    const params = names
      .map((name) => name.trim().split('=')[0].trim())
      .filter((name) => /^\w+$/.test(name))
    // Only the block comment that ends directly above, and only if that block
    // is itself a `/**`: searching back for any `/**` would borrow an earlier
    // function's JSDoc across a plain `/* … */` in between.
    // The block starts at the first `/*` after the previous block's `*/`, not
    // at the last `/*`, which a glob in the text (`lib/*.js`) would supply.
    const above = text.slice(0, match.index).trimEnd()
    const previousEnd = above.lastIndexOf('*/', above.length - 3)
    const block = above.endsWith('*/')
      ? above.slice(
          above.indexOf('/*', previousEnd === -1 ? 0 : previousEnd + 2),
        )
      : ''
    const jsdoc = block.startsWith('/**') ? block : null
    found.push({ exported: !!match[1], name: match[2], params, jsdoc })
  }
  return found
}

describe('Kiss keeps no private member', () => {
  let site, kiss
  afterEach(async () => {
    if (kiss) await kiss.close()
    if (site) await site.cleanup()
    kiss = site = null
  })

  it('on the prototype or on a built instance', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .scan()
      .generate()
    await kiss.complete()
    const underscored = (object) =>
      Object.getOwnPropertyNames(object).filter((name) => name.startsWith('_'))
    expect(underscored(Kiss.prototype)).toEqual([])
    expect(underscored(kiss)).toEqual([])
  })
})

describe.each(SATELLITES)('%s takes the state, typed', (file) => {
  const text = read(file)

  it('reaches no private member on any receiver', () => {
    expect(text.match(/[\w$)\]]\._[A-Za-z]/g) ?? []).toEqual([])
  })

  it('types every exported state parameter as the parts it reads', () => {
    const untyped = functionsOf(text)
      .filter((fn) => fn.exported && fn.params[0] === 'state')
      .filter(
        (fn) =>
          !fn.jsdoc ||
          !/@param \{(Pick<BuildState, [^}]+>|BuildState)\} state\b/.test(
            fn.jsdoc,
          ),
      )
      .map((fn) => fn.name)
    expect(untyped).toEqual([])
  })

  it('has no parameter named kiss, and no state typed loosely', () => {
    const named = functionsOf(text)
      .filter((fn) => fn.params.includes('kiss'))
      .map((fn) => fn.name)
    expect(named).toEqual([])
    expect(
      text.match(/@param \{(any|\*|\?|Object|object)\} state\b/g) ?? [],
    ).toEqual([])
  })
})

describe('the state is found by instance only in its two homes', () => {
  it('names stateOf( and bindState( in lib/kiss.js and lib/build-state.js alone', () => {
    const users = fs
      .readdirSync(lib)
      .filter((name) => name.endsWith('.js'))
      .filter((name) => /\b(stateOf|bindState)\(/.test(read(name)))
      .sort()
    expect(users).toEqual(['build-state.js', 'kiss.js'])
  })
})
