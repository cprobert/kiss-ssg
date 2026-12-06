import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import {
  SETTLE_STEPS,
  lastBuildRecord,
  refreshReport,
  reportInputs,
  rerunStep,
  runLinkCheck,
} from '../../lib/build-finish.js'

let temp
afterEach(async () => {
  if (temp) await fs.remove(temp)
  temp = null
})

const logger = () => ({ debug: vi.fn(), info: vi.fn(), notice: vi.fn() })

describe('SETTLE_STEPS', () => {
  it('is the settle sequence in the order complete() has always run it', () => {
    expect(SETTLE_STEPS.map((step) => step.name)).toEqual([
      'purge',
      'images',
      'redirects',
      'bannerRegistry',
      'consentClient',
      'cacheHeaders',
      'integrity',
      'packages',
      'links',
      'audit',
    ])
  })
})

describe('reportInputs', () => {
  const instance = ({ checkMode = false, ...staging } = {}) => ({
    site: { checkMode, config: { folders: { build: 'public' } } },
    staging,
    failures: { list: [] },
    assets: { manifest: {}, outputs: { snapshot: () => [] } },
    // One default id withdrawn, so the stack as recorded differs from the
    // stack itself: the record must go through `stackForRecord`.
    build: {
      stack: [
        { view: 'a.hbs', id: 'a', explicit: false },
        { view: 'b.hbs', id: 'b', explicit: true },
      ],
      idIndex: {
        byId: new Map(),
        withdrawn: new Map([['a', ['a.hbs', 'other/a.hbs']]]),
      },
      paths: {},
      results: {},
      extensions: { purge: {}, images: {}, hosting: {}, packages: {} },
    },
  })

  it('names the folder the author asked for, and the staging folder a promotion left', () => {
    const state = instance({
      buildTarget: 'out',
      stagingDir: null,
      promotedFrom: 'out.kiss-staging-1-a',
    })
    const inputs = reportInputs(state)
    expect(inputs.buildDir).toBe('out')
    expect(inputs.stagingDir).toBe('out.kiss-staging-1-a')
    expect(inputs.stack).toEqual([
      { view: 'a.hbs', id: null, explicit: false },
      { view: 'b.hbs', id: 'b', explicit: true },
    ])
    expect(state.build.stack[0].id).toBe('a')
  })

  it('falls back to config.folders.build and says which mode ran', () => {
    const inputs = reportInputs(instance({ checkMode: true }))
    expect(inputs.buildDir).toBe('public')
    expect(inputs.mode).toBe('check')
  })
})

describe('refreshReport', () => {
  it('does nothing before a build has settled', () => {
    // Only the `build` part: past the guard, `reportInputs` would read the
    // parts this state does not have and throw.
    const state = { build: { report: null } }
    expect(() => refreshReport(state)).not.toThrow()
    expect(state.build.report).toBe(null)
  })
})

describe('runLinkCheck', () => {
  it('is skipped in dev and when config.links.check is off', () => {
    expect(
      runLinkCheck({
        site: { config: { dev: true, links: { check: true } } },
        build: { results: { links: null } },
      }),
    ).toBe(null)
    expect(
      runLinkCheck({
        site: { config: { dev: false, links: { check: false } } },
        build: { results: { links: null } },
      }),
    ).toBe(null)
  })

  it('returns the latched result rather than scanning twice', () => {
    const settled = { checked: 3, broken: [] }
    expect(
      runLinkCheck({
        site: { config: {} },
        build: { results: { links: settled } },
      }),
    ).toBe(settled)
  })
})

// The audit's step is the audit extension's (lib/launch-audit.js, move 2),
// reached by name.
describe('the audit step', () => {
  it('does not audit a failed build', () => {
    const state = {
      site: { config: { dev: false, audit: { check: true } } },
      failures: { list: [{ view: 'x.hbs' }] },
      build: { results: { audit: null } },
      watch: { inFlight: null },
    }
    rerunStep(/** @type {any} */ (state), 'audit', { quiet: true })
    expect(state.build.results.audit).toBe(null)
  })

  it('refuses a step no one names', () => {
    expect(() => rerunStep(/** @type {any} */ ({}), 'nope')).toThrow(
      'no settle step is named nope',
    )
  })
})

describe('lastBuildRecord', () => {
  it('is null with no knowledge-base folder, and with no record in it', async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-build-finish-'))
    expect(
      lastBuildRecord({
        site: { config: { folders: { aikb: null } }, logger: logger() },
      }),
    ).toBe(null)
    expect(
      lastBuildRecord({
        site: { config: { folders: { aikb: temp } }, logger: logger() },
      }),
    ).toBe(null)
  })

  it('is no baseline, rather than a failure, when the record cannot be read', async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-build-finish-'))
    await fs.outputFile(path.join(temp, 'last-build.json'), '{ not json')
    const state = {
      site: { config: { folders: { aikb: temp } }, logger: logger() },
    }
    expect(lastBuildRecord(state)).toBe(null)
    expect(state.site.logger.debug).toHaveBeenCalledWith(
      expect.stringMatching(/^Unreadable .*last-build\.json: /),
    )
  })

  it('reads the record the last aikb run wrote', async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-build-finish-'))
    const record = { ok: true, buildDir: 'public', pages: [] }
    await fs.outputJson(path.join(temp, 'last-build.json'), record)
    expect(
      lastBuildRecord({
        site: { config: { folders: { aikb: temp } }, logger: logger() },
      }),
    ).toEqual(record)
  })
})
