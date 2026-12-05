import { describe, it, expect } from 'vitest'
import { hosting } from '../../lib/hosting.js'
import { BUILT_IN_EXTENSIONS } from '../../lib/extensions.js'
import { auditBuild } from '../../lib/audit.js'

// The hosting extension's resolvers, called as `lib/config.js` calls them.
// Their sentences and the order they throw in, through `resolveConfig`, are
// `test/unit/hosting-config-messages.test.js`'.
const resolver = (key) => {
  const entry = [hosting.config].flat().find((e) => e?.key === key)
  if (!entry) throw new Error(`no resolver for ${key}`)
  return entry.resolve
}
const withoutUndefined = (o) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))
const block = (key, supplied, resolved) =>
  resolver(key)(supplied, {
    defaults: Object.freeze({ format: null }),
    withoutUndefined,
    resolved,
  })

describe('the hosting extension', () => {
  it('is registered, and resolves the four hosting keys', () => {
    expect(BUILT_IN_EXTENSIONS).toContain(hosting)
    expect([hosting.config].flat().map((e) => e?.key)).toEqual([
      'host',
      'redirects',
      'cacheHeaders',
      'securityHeaders',
    ])
  })

  it('reads host as a list with each host once', () => {
    expect(resolver('host')(undefined, {})).toBeNull()
    expect(resolver('host')('netlify', {})).toEqual(['netlify'])
    expect(resolver('host')(['vercel', 'vercel'], {})).toEqual(['vercel'])
  })

  it("implies a block's format from the resolved host, only when unset", () => {
    expect(block('redirects', undefined, { host: ['cloudflare'] })).toEqual({
      format: ['netlify'],
    })
    expect(block('cacheHeaders', undefined, { host: ['vercel'] })).toEqual({
      format: [],
    })
    expect(
      block('cacheHeaders', { format: 'none' }, { host: ['netlify'] }),
    ).toEqual({ format: 'none' })
    expect(block('redirects', undefined, { host: null })).toEqual({
      format: null,
    })
  })

  it('never writes into the defaults it is handed', () => {
    const defaults = { format: null }
    resolver('redirects')(undefined, {
      defaults,
      withoutUndefined,
      resolved: { host: ['netlify'] },
    })
    expect(defaults).toEqual({ format: null })
  })

  it('takes securityHeaders as a boolean and nothing else', () => {
    expect(resolver('securityHeaders')(false, {})).toBe(false)
    expect(resolver('securityHeaders')(true, {})).toBe(true)
    expect(() => resolver('securityHeaders')(null, {})).toThrow(
      'config.securityHeaders must be true or false (received null)',
    )
  })
})

// Each writer runs once per build: the nested complete() pattern settles a
// build twice, and the second run must hand back the first's promise rather
// than write into a staging folder the first has swapped in. The build-level
// nested test (atomic-build.test.js) passes with these latches removed, so
// this is the pin that holds them.
describe('the steps latch per build', () => {
  const step = (name) => {
    const found = hosting.steps?.find((s) => s.name === name)
    if (!found) throw new Error(`no step ${name}`)
    return found.run
  }
  const state = () =>
    /** @type {any} */ ({
      site: {
        config: { dev: true, redirects: { format: null } },
        logger: { warn() {}, notice() {}, error() {} },
      },
      failures: { list: [] },
      assets: { outputs: { claim() {}, kind: () => null } },
      build: {
        stack: [],
        paths: {},
        extensions: {
          hosting: {
            runs: { redirects: null, cacheHeaders: null },
            cacheHeaders: null,
            redirectsUnset: false,
          },
        },
      },
    })
  const context = /** @type {any} */ ({
    writeRoot: () => 'no-such-build',
    writeConfig: (s) => s.site.config,
    immutableFiles: () => [],
  })

  it('hands back the same promise on a second run in one build', () => {
    for (const name of ['redirects', 'cacheHeaders']) {
      const one = state()
      const first = step(name)(one, context)
      expect(first, name).toBeInstanceOf(Promise)
      expect(step(name)(one, context), name).toBe(first)
    }
  })
})

// `host-unset`, hosting's contribution to the audit (it was core's until the
// contract plan's move 3, slice 5): read from the build's hosting state, which
// the audit hands every contribution as `extensions`.
describe('host-unset', () => {
  const audit = (extensions, options = {}) =>
    auditBuild({
      pages: [],
      buildDir: 'no-such-build',
      contributions: [hosting.auditChecks],
      extensions,
      ...options,
    })
  const only = (result) =>
    result.findings.filter((f) => f.check === 'host-unset')
  const state = (cacheUnset, redirectsUnset) => ({
    hosting: {
      runs: { redirects: null, cacheHeaders: null },
      cacheHeaders: cacheUnset === null ? null : { unset: cacheUnset },
      redirectsUnset,
    },
  })

  it('names the concerns with no host file chosen, once, for the whole site', () => {
    expect(only(audit(state(true, true)))).toEqual([
      { check: 'host-unset', page: null, detail: 'cache headers, redirects' },
    ])
    expect(only(audit(state(null, true)))).toEqual([
      { check: 'host-unset', page: null, detail: 'redirects' },
    ])
  })

  it('is silent when every concern was decided, or nothing was handed in', () => {
    expect(only(audit(state(false, false)))).toEqual([])
    expect(only(audit(state(null, false)))).toEqual([])
    expect(only(audit(undefined))).toEqual([])
    expect(only(audit({}))).toEqual([])
  })

  it('can be ignored', () => {
    const result = audit(state(true, false), { ignore: ['host-unset'] })
    expect(only(result)).toEqual([])
    expect(result.ignored).toEqual(['host-unset'])
  })
})
