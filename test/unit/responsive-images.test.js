import { describe, it, expect } from 'vitest'
import Handlebars from 'handlebars'
import { images } from '../../lib/responsive-images.js'
import { resolveExtensionConfig, SETTLE_ORDER } from '../../lib/extensions.js'
import { DEFAULT_ASSETS, resolveConfig } from '../../lib/config.js'
import { DEFAULT_IMAGES } from '../../lib/images.js'

// The slots of the images extension, each on its own. A build drives the step
// in test/integration/images.test.js.
describe('images', () => {
  const tools = {
    defaults: DEFAULT_ASSETS.images,
    withoutUndefined: (o) => o,
  }

  it('owns the nested key assets.images, reached by its dotted path', () => {
    expect(images.config?.key).toBe('assets.images')
    expect(resolveExtensionConfig('assets.images', undefined, tools)).toEqual(
      resolveExtensionConfig('assets.images', null, tools),
    )
    expect(
      resolveExtensionConfig('assets.images', undefined, tools).widths,
    ).toEqual(DEFAULT_IMAGES.widths)
  })

  it('keeps the message a site sees for a bad value, through resolveConfig', () => {
    expect(() =>
      resolveConfig({ assets: { images: { widths: 'wide' } } }),
    ).toThrow(/assets\.images/)
  })

  // `imageMarkup` is provided once and called by `{{image}}` and by an
  // embed's poster. A caller with no build (no `context.images`) gets a
  // provider that locates nothing, so every call fails the way an unknown
  // path does, with the label the caller passed.
  const helperContext = {
    config: /** @type {any} */ ({ dev: false }),
    logger: /** @type {any} */ ({ warn: () => {} }),
    askedBy: () => 'x.hbs / /x',
    lookupPage: () => null,
    assets: /** @type {any} */ ({ lookup: () => null }),
  }

  it('provides imageMarkup, which fails a path no copy emitted under the caller’s label', () => {
    const imageMarkup = /** @type {any} */ (
      images.provides?.imageMarkup(Handlebars.create(), helperContext)
    )
    expect(() =>
      imageMarkup('img/x.jpg', { alt: '', sizes: '100vw' }, {}, 'image'),
    ).toThrow(/^image: 'img\/x\.jpg' is not in the build/)
    expect(() =>
      imageMarkup(
        'img/x.jpg',
        { alt: '', sizes: '100vw' },
        {},
        'embed "youtube" poster=',
      ),
    ).toThrow(/^embed "youtube" poster=: 'img\/x\.jpg' is not in the build/)
  })

  it('returns {{image}}, which calls the provided imageMarkup with its own label', () => {
    const calls = []
    const helpers = images.helpers?.(Handlebars.create(), {
      ...helperContext,
      state: {},
      provided: {
        imageMarkup: (...args) => {
          calls.push(args[3])
          return '<picture></picture>'
        },
      },
    })
    expect(Object.keys(helpers ?? {})).toEqual(['image'])
    const hbs = Handlebars.create()
    hbs.registerHelper(helpers ?? {})
    expect(hbs.compile('{{image "img/x.jpg" alt="" sizes="1px"}}')({})).toBe(
      '<picture></picture>',
    )
    expect(calls).toEqual(['image'])
  })

  it('collects the report’s images section from its build state', () => {
    expect(images.report?.key).toBe('images')
    const state = /** @type {any} */ ({
      build: { extensions: { images: { result: { requested: 2 } } } },
    })
    expect(images.report?.collect(state, { stackForRecord: () => [] })).toEqual(
      { requested: 2 },
    )
  })

  it('declares the one settle step SETTLE_ORDER puts second', () => {
    expect(images.steps?.map((s) => [s.name, s.stage])).toEqual([
      ['images', 'finalise'],
    ])
    expect(SETTLE_ORDER[1]).toBe('images')
  })

  it('keeps its encode outputs as instance state, a new set per instance', () => {
    const a = /** @type {any} */ (images.state?.instance?.())
    const b = /** @type {any} */ (images.state?.instance?.())
    expect(a).toEqual({ outputs: new Set() })
    expect(a.outputs).not.toBe(b.outputs)
  })

  const state = (overrides = {}) => ({
    site: {
      config: { dev: false, assets: { images: DEFAULT_IMAGES } },
      run: {},
      logger: { info: () => {}, error: () => {}, warn: () => {} },
    },
    failures: { list: [] },
    build: { extensions: { images: { run: null, result: null } } },
    extensions: { images: { outputs: new Set() } },
    render: { imageIndex: { variants: () => [], pagesUsing: () => [] } },
    assets: {},
    staging: {},
    ...overrides,
  })
  const context = { writeRoot: () => '/nowhere' }
  const step = /** @type {any} */ (images.steps)[0]
  const run = (s) => step.run(s, context)

  it('latches one run per build, so the nested complete() encodes once', async () => {
    const s = state({ failures: { list: [{}] } })
    const first = run(s)
    expect(run(s)).toBe(first)
    await first
    expect(s.build.extensions.images.result).toBeNull()
  })

  it('skips in dev and on a failed build, touching nothing', async () => {
    for (const s of [
      state({
        site: {
          ...state().site,
          config: { ...state().site.config, dev: true },
        },
      }),
      state({ failures: { list: [{}] } }),
    ]) {
      await run(s)
      expect(s.build.extensions.images.result).toBeNull()
      expect(s.extensions.images.outputs.size).toBe(0)
    }
  })
})
