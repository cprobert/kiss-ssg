import { describe, it, expect, vi } from 'vitest'
import { audit } from '../../lib/launch-audit.js'
import { resolveConfig } from '../../lib/config.js'
import { extractPageFacts } from '../../lib/audit.js'

// The audit as a built-in extension (move 2). What it finds is tested in
// test/unit/audit*.test.js and pinned whole by
// test/integration/audit-pin.test.js; this file tests the extension's own
// decisions: the config fills, when the step runs and logs, and the two
// report sections.

describe('the config slot', () => {
  it('fills the block from the shorthand and from an object', () => {
    expect(resolveConfig({}).audit).toEqual({
      check: true,
      ignore: [],
      privacyPage: null,
    })
    expect(resolveConfig({ audit: true }).audit).toEqual({
      check: true,
      ignore: [],
      privacyPage: null,
    })
    expect(resolveConfig({ audit: false }).audit).toEqual({
      check: false,
      ignore: [],
      privacyPage: null,
    })
    expect(
      resolveConfig({
        audit: { ignore: ['h1-count'], privacyPage: 'legal' },
      }).audit,
    ).toEqual({ check: true, ignore: ['h1-count'], privacyPage: 'legal' })
  })

  it('takes undefined as the default inside the block', () => {
    expect(resolveConfig({ audit: { ignore: undefined } }).audit).toEqual({
      check: true,
      ignore: [],
      privacyPage: null,
    })
  })
})

/** A build state the step can run over: one HTML page, written. */
const stateWith = ({
  check = true,
  dev = false,
  failures = [],
  inFlight = null,
  latched = null,
} = {}) => {
  const html =
    '<!doctype html><html><head><title>T</title></head><body><h1>H</h1></body></html>'
  const entry = {
    id: 'index',
    explicit: false,
    buildTo: '/out/index.html',
    page: {
      hash: 'h',
      options: {},
      slug: 'index',
      audit: extractPageFacts(html, '/out/index.html'),
    },
  }
  const info = vi.fn()
  const notice = vi.fn()
  return {
    info,
    notice,
    entry,
    state: /** @type {any} */ ({
      site: {
        config: {
          dev,
          audit: { check, ignore: [], privacyPage: null },
          siteUrl: null,
        },
        logger: { info, notice },
        ownsFolder: false,
        checkMode: false,
      },
      failures: { list: failures },
      build: {
        results: { audit: latched, cacheHeaders: null },
        debugWritten: false,
        redirectsUnset: false,
      },
      watch: { inFlight },
    }),
  }
}

const context = /** @type {any} */ ({
  stackForRecord: (/** @type {any} */ state) => state.stack,
  writeRoot: () => '/nonexistent-kiss-build',
  idSlugMismatch: () => null,
  toReportedPath: (/** @type {any} */ _state, /** @type {any} */ page) => page,
  auditLines: () => ['a line'],
  auditContributions: () => [],
})

const step = audit.steps?.[0]
/** @param {any} state @param {any} [options] */
const run = (state, options) => step?.run(state, context, options)

describe('the audit step', () => {
  it('runs on a settled build and logs its line', () => {
    const { state, entry, info, notice } = stateWith()
    state.stack = [entry]
    run(state)
    expect(state.build.results.audit.checked).toBe(1)
    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0][0]).toMatch(/^Audit: 1 page, /)
    expect(notice).toHaveBeenCalledWith('a line')
  })

  it('does not run in dev, with check off, or on a failed build', () => {
    for (const options of [
      { dev: true },
      { check: false },
      { failures: [{ view: 'x.hbs' }] },
    ]) {
      const { state, entry } = stateWith(options)
      state.stack = [entry]
      run(state)
      expect(state.build.results.audit).toBe(null)
    }
  })

  it('keeps a result already latched', () => {
    const latched = { checked: 9, ignored: [], skipped: [], findings: [] }
    const { state, entry, info } = stateWith({ latched })
    state.stack = [entry]
    run(state)
    expect(state.build.results.audit).toBe(latched)
    expect(info).not.toHaveBeenCalled()
  })

  it('is quiet while a watch rebuild is in flight, unless told otherwise', () => {
    const quiet = stateWith({ inFlight: Promise.resolve() })
    quiet.state.stack = [quiet.entry]
    run(quiet.state)
    expect(quiet.state.build.results.audit.checked).toBe(1)
    expect(quiet.info).not.toHaveBeenCalled()

    const told = stateWith({ inFlight: Promise.resolve() })
    told.state.stack = [told.entry]
    run(told.state, { quiet: false })
    expect(told.info).toHaveBeenCalledTimes(1)
  })
})

describe('the report sections', () => {
  const sections = [audit.report ?? []].flat()
  const collect = (/** @type {string} */ key) =>
    sections.find((s) => s.key === key)?.collect

  it('fills audit from the settle and thirdParty from the parked facts', () => {
    const result = { checked: 1, ignored: [], skipped: [], findings: [] }
    const { state, entry } = stateWith({ latched: result })
    entry.page.audit = extractPageFacts(
      '<html><body><script src="https://cdn.example.org/a.js"></script></body></html>',
      '/out/index.html',
    )
    state.stack = [entry]
    expect(collect('audit')?.(state, context)).toBe(result)
    const thirdParty = /** @type {any} */ (
      collect('thirdParty')?.(state, context)
    )
    expect(thirdParty.origins).toEqual(['https://cdn.example.org'])
  })
})
