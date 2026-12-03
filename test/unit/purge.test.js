import { describe, it, expect } from 'vitest'
import { purge } from '../../lib/purge.js'
import { resolveExtensionConfig, SETTLE_ORDER } from '../../lib/extensions.js'
import { DEFAULT_ASSETS, resolveConfig } from '../../lib/config.js'

// The slots of the purge extension, each on its own. A build drives the step
// in test/integration/css-purge.test.js.
describe('purge', () => {
  const tools = {
    defaults: DEFAULT_ASSETS.purge,
    withoutUndefined: (o) => o,
  }

  it('owns the nested key assets.purge, reached by its dotted path', () => {
    expect(purge.config?.key).toBe('assets.purge')
    expect(resolveExtensionConfig('assets.purge', undefined, tools)).toBeNull()
    expect(resolveExtensionConfig('assets.purge', false, tools)).toBeNull()
    expect(
      resolveExtensionConfig(
        'assets.purge',
        { files: ['css/site.css'] },
        tools,
      ),
    ).toMatchObject({ files: ['css/site.css'] })
  })

  it('keeps the message a site sees for a bad value, through resolveConfig', () => {
    expect(() => resolveConfig({ assets: { purge: { files: [] } } })).toThrow(
      /assets\.purge/,
    )
  })

  it('declares the one settle step SETTLE_ORDER puts first', () => {
    expect(purge.steps?.map((s) => [s.name, s.stage])).toEqual([
      ['purge', 'finalise'],
    ])
    expect(SETTLE_ORDER[0]).toBe('purge')
  })

  const state = (overrides = {}) => ({
    site: {
      config: { assets: { purge: { files: ['css/site.css'] } }, dev: false },
      logger: { info: () => {}, error: () => {}, warn: () => {} },
    },
    failures: { list: [] },
    build: { stack: [], extensions: { purge: { run: null, result: null } } },
    assets: {},
    staging: {},
    ...overrides,
  })
  const context = { writeRoot: () => '/nowhere' }
  const step = /** @type {any} */ (purge.steps)[0]
  const run = (s) => step.run(s, context)

  it('latches one run per build, so the nested complete() purges once', async () => {
    const s = state({
      failures: { list: [{ view: 'x', buildTo: null, error: new Error() }] },
    })
    const first = run(s)
    expect(run(s)).toBe(first)
    await first
    expect(s.build.extensions.purge.result).toBeNull()
  })

  it('skips in dev, on a failed build and with no purge configured', async () => {
    for (const s of [
      state({
        site: {
          ...state().site,
          config: { ...state().site.config, dev: true },
        },
      }),
      state({ failures: { list: [{}] } }),
      state({ site: { ...state().site, config: { assets: {}, dev: false } } }),
    ]) {
      await run(s)
      expect(s.build.extensions.purge.result).toBeNull()
    }
  })
})
