import { describe, it, expect } from 'vitest'
import Handlebars from 'handlebars'
import { consent } from '../../lib/consent-manager.js'
import { createAssetManifest } from '../../lib/asset-manifest.js'
import { CONSENT_CONFIG } from '../helpers/consent-site.js'
import { renderFirebaseCacheHeaders } from '../../lib/cache-headers.js'
import { consentClientName } from '../../lib/consent-client.js'

// The client's file, declared for the cache headers (`immutableFiles`), with
// the pattern a host names it by. The public renderer keeps its own copy of
// that pattern, so the two are held equal here.
describe('consent immutableFiles', () => {
  const declared = (clientName) =>
    consent.immutableFiles?.(
      /** @type {any} */ ({
        build: {
          extensions: {
            consent: { registry: null, client: null, clientName },
          },
        },
      }),
    )

  it('declares the client once the client step has named it, and nothing before', () => {
    expect(declared(null)).toEqual([])
    const [file] = declared(consentClientName()) ?? []
    expect(file.path).toBe(consentClientName())
    expect(new RegExp(file.pattern).test(`/${consentClientName()}`)).toBe(true)
  })

  it('declares the very pattern renderFirebaseCacheHeaders writes for it', () => {
    const [file] = declared(consentClientName()) ?? []
    const { headers } = JSON.parse(
      renderFirebaseCacheHeaders({ consent: true }),
    )
    expect(headers.map((rule) => rule.regex)).toContain(file.pattern)
    expect(headers[1].regex).toBe(file.pattern)
  })
})

// The slots of the consent extension, each on its own. A build drives them
// together in test/integration/consent.test.js and
// test/integration/extension-pins.test.js.
describe('consent', () => {
  const keys = /** @type {import('../../lib/extensions.js').ConfigKey[]} */ (
    [consent.config].flat()
  )
  const resolver = (key) => {
    const found = keys.find((entry) => entry.key === key)
    if (!found) throw new Error(`no ${key}`)
    return found.resolve
  }

  it('resolves two config keys, consent first, then embeds', () => {
    expect(keys.map((entry) => entry.key)).toEqual(['consent', 'embeds'])
  })

  it('resolves config.consent, switched off by undefined, null or false', () => {
    const resolve = resolver('consent')
    expect(resolve(undefined, {})).toBeNull()
    expect(resolve(null, {})).toBeNull()
    expect(resolve(false, {})).toBeNull()
    expect(resolve(CONSENT_CONFIG, {})?.services.gtm).toBeTruthy()
  })

  // `embeds` is the wording of a site with no consent manager, so it is
  // decided against the consent resolved just before it: a site with consent
  // words its embeds in consent.ui.text, and `consent: false` is off.
  it('resolves config.embeds against the consent resolved so far', () => {
    const resolve = resolver('embeds')
    const words = { text: { embedLoad: 'Load it' } }
    expect(
      resolve(words, { resolved: { consent: null } })?.text.embedLoad,
    ).toBe('Load it')
    expect(resolve(undefined, { resolved: { consent: null } })).toBeNull()
    expect(() =>
      resolve(words, {
        resolved: { consent: resolver('consent')(CONSENT_CONFIG, {}) },
      }),
    ).toThrow(/this site has config\.consent/)
  })

  it('returns its seven helpers, by name', () => {
    const helpers = consent.helpers?.(Handlebars.create(), {
      config: /** @type {any} */ ({}),
      logger: /** @type {any} */ ({ warn: () => {} }),
      askedBy: () => 'x.hbs / /x',
      lookupPage: () => null,
      assets: createAssetManifest(),
      state: { bannerTexts: new Map() },
      provided: { imageMarkup: () => '' },
    })
    expect(Object.keys(helpers ?? {}).sort()).toEqual([
      'consentBanner',
      'consentHead',
      'consentRecord',
      'consentScript',
      'consentSettings',
      'consentTable',
      'embed',
    ])
  })

  it('checks a rendered page for consent wiring, with or without config.consent', () => {
    const [check] = consent.pageChecks ?? []
    expect(check('<p>no consent markup</p>')).toBeNull()
    expect(
      check(
        '<script type="text/plain" data-kiss-service="maps" data-src="https://m.example/x.js"></script>',
      ),
    ).toBe(
      'consent: the page gates maps but has no {{consentHead}} — put it in <head>, after <meta charset>',
    )
  })

  it('declares the two settle steps SETTLE_ORDER places after the redirects', () => {
    expect(
      (consent.steps ?? []).map(({ name, stage }) => ({ name, stage })),
    ).toEqual([
      { name: 'bannerRegistry', stage: 'finalise' },
      { name: 'consentClient', stage: 'finalise' },
    ])
  })

  it('starts each build and each instance with fresh state', () => {
    const build = consent.state?.build?.()
    expect(build).toEqual({ registry: null, client: null, clientName: null })
    expect(consent.state?.build?.()).not.toBe(build)
    const one = consent.state?.instance?.()
    expect(one).toEqual({ bannerTexts: new Map() })
    // Each instance its own map: two sites in one process never share words.
    const two = /** @type {any} */ (consent.state?.instance?.())
    expect(two.bannerTexts).not.toBe(/** @type {any} */ (one).bannerTexts)
  })

  it('collects no report section without config.consent', () => {
    expect(consent.report?.key).toBe('consent')
    const state = /** @type {any} */ ({ site: { config: { consent: null } } })
    expect(
      consent.report?.collect(state, { stackForRecord: () => [] }),
    ).toBeNull()
  })

  it('collects the consent record from the written pages’ parked facts', () => {
    const resolved = keys[0].resolve(CONSENT_CONFIG, {})
    const page = (buildTo, facts) => ({
      buildTo,
      page: { hash: 'h', audit: { html: true, consent: facts } },
    })
    const state = /** @type {any} */ ({
      site: { config: { consent: resolved } },
    })
    const section = consent.report?.collect(state, {
      stackForRecord: () => [
        page('public/a.html', { head: true, banner: 'abc', gated: false }),
        page('public/b.html', { head: false, banner: null, gated: true }),
      ],
    })
    expect(section).toMatchObject({
      version: resolved.version,
      pagesWithoutHead: ['public/b.html'],
    })
  })
})
