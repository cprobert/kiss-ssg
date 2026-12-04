import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { makeSite } from '../helpers/site.js'
import {
  HOSTING_SCENARIOS,
  RENDERERS,
  buildScenario,
  rendered,
  scenarioFiles,
  siteFacingTypes,
} from '../helpers/hosting-pin-site.js'

// The builds are about the host files, not serving: no dev server here.
vi.mock('../../lib/dev-server.js', () => ({
  startDevServer: () => ({
    ready: Promise.resolve(),
    close: async () => {},
    refresh: () => {},
  }),
}))
const kissModule = await import('../../lib/kiss.js')
const Kiss = kissModule.default

// What a site sees of hosting, whole: the eight public renderers, the types a
// site can name, and one build per host adapter (plus a list of two, 'none',
// custom writers, the unset warning, security headers and consent's client
// under Firebase), with every host file byte for byte, the `redirects` and
// `cacheHeaders` report sections and the hosting log lines. Moving hosting
// behind the extension contract (the contract plan's move 3, 2026-12-04) must
// leave every byte of it as it was. The expected value was recorded from the
// code before the move.
const EXPECTED = JSON.parse(
  fs.readFileSync(
    path.resolve(import.meta.dirname, '../fixtures/hosting-pin.json'),
    'utf8',
  ),
)

describe('the public renderers', () => {
  it.each(RENDERERS)(
    '%s is the same function as a static and a named export',
    (name) => {
      expect(typeof kissModule[name]).toBe('function')
      expect(Kiss[name]).toBe(kissModule[name])
    },
  )

  it('render the same text', () => {
    expect(rendered(Kiss)).toEqual(EXPECTED.renderers)
  })
})

describe('the types a site can name', () => {
  it('keep their emitted text, in the file that holds each', () => {
    expect(
      siteFacingTypes(path.resolve(import.meta.dirname, '../../types')),
    ).toEqual(EXPECTED.types)
  })
})

describe('one build per host and format', () => {
  it.each(Object.keys(HOSTING_SCENARIOS))(
    '%s writes the same files, report sections and log lines',
    async (name) => {
      const scenario = HOSTING_SCENARIOS[name]
      const site = await makeSite(scenarioFiles(scenario))
      try {
        expect(await buildScenario(Kiss, site, scenario)).toEqual(
          EXPECTED.builds[name],
        )
      } finally {
        await site.cleanup()
      }
    },
  )
})
