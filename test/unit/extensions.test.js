import { describe, it, expect } from 'vitest'
import Handlebars from 'handlebars'
import {
  BUILT_IN_EXTENSIONS,
  HELPER_ORDER,
  SETTLE_ORDER,
  collectReportSection,
  extensionSteps,
  freshExtensionBuildState,
  freshExtensionInstanceState,
  immutableFiles,
  outputFacts,
  pageCheckProblem,
  pageOptionProblem,
  registerExtensionHelpers,
  resolveExtensionConfig,
  wantedPageFacts,
} from '../../lib/extensions.js'
import { SETTLE_STEPS } from '../../lib/build-finish.js'
import { extractPageFacts } from '../../lib/audit.js'

// The one per-page read (move 2): exactly one extension fills it, or the
// audit, thirdParty and the consent record would be silently empty.
describe('outputFacts', () => {
  it('is filled by exactly one extension, the audit', () => {
    expect(
      BUILT_IN_EXTENSIONS.filter((ext) => ext.outputFacts).map((e) => e.name),
    ).toEqual(['audit'])
  })

  it("gives the audit's read, for HTML and for any other output", () => {
    const html = '<html><head><title>T</title></head><body></body></html>'
    expect(outputFacts(html, 'a/index.html')).toEqual(
      extractPageFacts(html, 'a/index.html'),
    )
    expect(outputFacts('{"a":1}', 'data.json')).toEqual(
      extractPageFacts('{"a":1}', 'data.json'),
    )
  })
})

// Nothing in the registry is validated at module load (the contract's §3):
// these are its checks.
describe('the registry', () => {
  it('names each extension once', () => {
    const names = BUILT_IN_EXTENSIONS.map((ext) => ext.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('orders every settle step, core and extension alike, exactly once', () => {
    expect(SETTLE_STEPS.map((step) => step.name)).toEqual([...SETTLE_ORDER])
    expect(new Set(SETTLE_ORDER).size).toBe(SETTLE_ORDER.length)
  })

  it('puts every extension step in SETTLE_ORDER', () => {
    for (const step of extensionSteps())
      expect(SETTLE_ORDER).toContain(step.name)
  })
})

describe('resolveExtensionConfig', () => {
  const tools = {
    defaults: {
      format: 'imscp',
      dir: 'packages',
      title: null,
      only: null,
      schemas: false,
    },
    withoutUndefined: (o) =>
      Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)),
  }

  it('resolves the key through the extension that owns it', () => {
    expect(resolveExtensionConfig('packages', false, tools)).toBe(false)
    expect(resolveExtensionConfig('packages', { dir: 'z' }, tools)).toEqual({
      ...tools.defaults,
      dir: 'z',
    })
  })

  it('refuses a key no extension owns', () => {
    expect(() => resolveExtensionConfig('nope', {}, tools)).toThrow(
      'no extension resolves config.nope',
    )
  })
})

describe('pageOptionProblem', () => {
  it('is null for options every extension accepts', () => {
    expect(pageOptionProblem({})).toBeNull()
    expect(pageOptionProblem({ package: 'a-1' })).toBeNull()
  })

  it('is the first extension problem, without the view core appends', () => {
    expect(pageOptionProblem({ package: 'A' })).toBe(
      "package must be a slug (lower-case letters, digits and hyphens), got 'A'",
    )
  })
})

describe('wantedPageFacts', () => {
  it('asks for a fact only where its extension wants it', () => {
    const names = (page) => wantedPageFacts(page).map((fact) => fact.name)
    expect(names({ dev: false, options: { package: 'a' } })).toEqual([
      'references',
    ])
    expect(names({ dev: true, options: { package: 'a' } })).toEqual([])
    expect(names({ dev: false, options: {} })).toEqual([])
    expect(names({ dev: false, options: undefined })).toEqual([])
  })
})

describe('a config slot with two keys', () => {
  it('resolves each key, the second from the config resolved so far', () => {
    expect(resolveExtensionConfig('consent', undefined, {})).toBeNull()
    // The site's words, merged over the defaults.
    expect(
      resolveExtensionConfig(
        'embeds',
        { text: { embedLoad: 'Load it' } },
        { resolved: { consent: null } },
      )?.text.embedLoad,
    ).toBe('Load it')
  })
})

describe('pageCheckProblem', () => {
  it('is null for a page with nothing an extension checks', () => {
    expect(pageCheckProblem('<p>hi</p>')).toBeNull()
  })

  it('is the first problem, without the view core appends', () => {
    expect(
      pageCheckProblem(
        '<script type="text/plain" data-kiss-service="maps" data-src="https://m.example/x.js"></script>',
      ),
    ).toMatch(/^consent: the page gates maps but has no \{\{consentHead\}\}/)
  })
})

describe('collectReportSection', () => {
  const context = { stackForRecord: () => [] }

  // The report slot may be a list (move 2): the audit fills two keys.
  it('names each report key once', () => {
    const keys = BUILT_IN_EXTENSIONS.flatMap((ext) =>
      ext.report === undefined ? [] : [ext.report].flat().map((s) => s.key),
    )
    expect(keys).toEqual([
      'images',
      'cacheHeaders',
      'packages',
      'consent',
      'audit',
      'thirdParty',
    ])
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('reads the section from the extension that fills the key', () => {
    const state = /** @type {any} */ ({
      build: {
        extensions: {
          packages: { result: [{ id: 'l1' }] },
          images: { result: { requested: 1 } },
        },
      },
    })
    expect(collectReportSection('packages', state, context)).toEqual([
      { id: 'l1' },
    ])
    expect(collectReportSection('images', state, context)).toEqual({
      requested: 1,
    })
  })

  it('refuses a key no extension fills', () => {
    expect(() =>
      collectReportSection('links', /** @type {any} */ ({}), context),
    ).toThrow('no extension fills report.links')
  })
})

describe('registerExtensionHelpers', () => {
  const context = {
    config: /** @type {any} */ ({}),
    logger: /** @type {any} */ ({ error: () => {}, warn: () => {} }),
    askedBy: () => 'x.hbs / /x',
    lookupPage: () => null,
    assets: /** @type {any} */ ({ lookup: () => null }),
  }
  const returned = () => {
    const hbs = Handlebars.create()
    const provided = Object.fromEntries(
      BUILT_IN_EXTENSIONS.flatMap((ext) =>
        Object.entries(ext.provides ?? {}).map(([name, make]) => [
          name,
          make(hbs, context),
        ]),
      ),
    )
    return BUILT_IN_EXTENSIONS.flatMap((ext) =>
      Object.keys(
        ext.helpers?.(hbs, { ...context, state: {}, provided }) ?? {},
      ),
    )
  }

  it('registers every extension helper, in HELPER_ORDER', () => {
    const hbs = Handlebars.create()
    const before = Object.keys(hbs.helpers)
    registerExtensionHelpers(hbs, context)
    expect(
      Object.keys(hbs.helpers).filter((name) => !before.includes(name)),
    ).toEqual([...HELPER_ORDER])
  })

  // The order list and what the extensions return must name the same
  // helpers, each once: a helper missing from the list would never be
  // registered, and a name in it no extension returns is a stale entry.
  it('names in HELPER_ORDER exactly the helpers the extensions return, each once', () => {
    expect([...returned()].sort()).toEqual([...HELPER_ORDER].sort())
    expect(new Set(HELPER_ORDER).size).toBe(HELPER_ORDER.length)
  })

  it('names each provided capability once', () => {
    const names = BUILT_IN_EXTENSIONS.flatMap((ext) =>
      Object.keys(ext.provides ?? {}),
    )
    expect(names).toEqual(['imageMarkup'])
  })
})

describe('immutableFiles', () => {
  it("gathers each extension's declared files: the consent client, once named", () => {
    const state = (clientName) =>
      /** @type {any} */ ({
        build: { extensions: { consent: { clientName } } },
      })
    expect(immutableFiles(state(null))).toEqual([])
    expect(
      immutableFiles(state('kiss-consent.0123456789.js')).map((f) => f.path),
    ).toEqual(['kiss-consent.0123456789.js'])
  })
})

describe('extension state', () => {
  it('builds a fresh object per call, by extension name', () => {
    const a = freshExtensionBuildState()
    const b = freshExtensionBuildState()
    expect(a).toEqual({
      purge: { run: null, result: null },
      images: { run: null, result: null },
      hosting: {
        runs: { redirects: null, cacheHeaders: null },
        cacheHeaders: null,
        redirectsUnset: false,
      },
      packages: { run: null, result: null },
      consent: { registry: null, client: null, clientName: null },
    })
    expect(a.purge).not.toBe(b.purge)
    expect(a.hosting.runs).not.toBe(b.hosting.runs)
    expect(a.images).not.toBe(b.images)
    expect(a.packages).not.toBe(b.packages)
    const one = freshExtensionInstanceState()
    expect(one).toEqual({
      images: { outputs: new Set() },
      packages: { devNoticed: false },
      consent: { bannerTexts: new Map() },
    })
    // Each instance its own set: two sites in one process never remove each
    // other's variants.
    expect(freshExtensionInstanceState().images.outputs).not.toBe(
      one.images.outputs,
    )
  })
})
