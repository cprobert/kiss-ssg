// The consent manager and click-to-load embeds, a built-in extension
// (planning/plans/2026-12-02-extension-contract.md, the 2026-12-03 consent
// section). Here: the six consent helpers and `{{embed}}`, and the banner
// texts every render records for the banner registry. `lib/consent.js`,
// `lib/consent-client.js`, `lib/consent-gate.js`, `lib/consent-ui.js`,
// `lib/consent-record.js` and `lib/embed.js` do the work; this file says
// where in a build it runs.
//
// An embed's `poster=` is drawn by `{{image}}`'s code, which the images
// extension provides (`context.provided.imageMarkup`): this file never
// imports images code, because the roadmap's Phase 5 ships consent and
// images as separate packages.
//
// It imports only leaf modules (the contract's §2): anything it needs from
// core is handed in as an argument.
import {
  DEFAULT_TEXT,
  bannerHash,
  clientConfig,
  serviceParams,
  textOf,
} from './consent.js'
import { consentClientName, consentHeadScript } from './consent-client.js'
import { gatedScript } from './consent-gate.js'
import { embedMarkup, embedService } from './embed.js'
import {
  bannerHtml,
  settingsControlHtml,
  settingsHtml,
  tableHtml,
  themeCss,
} from './consent-ui.js'
import { RECORD_ID, recordHtml } from './consent-record.js'
import { servedPathFor } from './utils.js'

/**
 * The instance's consent state, kept across builds.
 *
 * @typedef {Object} ConsentInstanceState
 * @property {Map<string, string>} bannerTexts each consent banner's text, by its hash, for `consent-banners.json`. It only grows: the registry takes the hashes the written pages carry, so a text from an earlier render is never written
 */

// A URL that is not this site's: a scheme (`https://`, `data:`, `mailto:`)
// or protocol-relative (`//cdn/x.svg`). The same pattern `{{asset}}` uses
// (`lib/handlebars-helpers.js`), copied rather than shared because
// `lib/utils.js` is in the public type closure.
const NOT_OURS = /^([a-z][a-z0-9+.-]*:|\/\/)/i
// `path?query#fragment` → `[path, '?query#fragment']`, as `{{asset}}` splits.
/** @param {string} value */
const splitSuffix = (value) => {
  const cut = value.search(/[?#]/)
  return cut === -1 ? [value, ''] : [value.slice(0, cut), value.slice(cut)]
}

/**
 * The seven helpers. A mistake fails the page in a real build and warns in
 * dev, the `{{link}}` stance: each is a claim about this build's config or
 * registry, checkable exactly at render.
 *
 * @param {typeof import('handlebars')} hbs
 * @param {import('./extensions.js').ExtensionHelperContext} context
 */
function consentHelpers(
  hbs,
  { config, logger, askedBy, lookupPage, assets, state, provided },
) {
  /** @type {ConsentInstanceState} */
  const own = state
  /** @param {string} message */
  const consentFail = (message, options) => {
    const full = `${message} (asked by ${askedBy(options)})`
    if (config.dev) {
      logger.warn(full)
      return ''
    }
    throw new Error(full)
  }
  // A page in a learning package: the LMS deals with consent (operator,
  // 2026-11-03), so the head, banner and settings render nothing there, and a
  // gated script or embed has no place in it.
  const packaged = (options) =>
    config.packages !== false &&
    typeof options?.data?.root?.package === 'string'
  /** @param {string} name */
  const consentOf = (name, options) => {
    if (config.consent) return config.consent
    consentFail(
      `${name}: config.consent is not set — declare the site's services in config.consent.services`,
      options,
    )
    return null
  }
  // A URL the consent markup writes, from the site-root path it names. A site
  // served from a path prefix says so in `siteUrl` and links absolutely, as
  // `{{link absolute=true}}` does; these helpers take no hash to be asked, so
  // they read the prefix from `siteUrl` themselves. Root-relative otherwise:
  // a site at its origin's root has nothing to add, and `siteUrl` may be
  // unset. String-joined, as `{{link absolute=true}}` joins, never
  // `toAbsoluteUrl`, which strips an `index` segment of any extension.
  // Round-8 P2 of the consent-manager branch: `/cookies/` on a site at
  // `https://example.com/site/` is another site's page.
  // `siteUrl`'s path prefix without its trailing slash (`/site`), or `''`.
  const sitePathPrefix = (options) => {
    const siteUrl = options?.data?.root?.config?.siteUrl ?? config.siteUrl
    if (!siteUrl) return ''
    try {
      return new URL(String(siteUrl)).pathname.replace(/\/+$/, '')
    } catch {
      return ''
    }
  }
  /** @param {string} sitePath */
  const consentUrl = (sitePath, options) => {
    const siteUrl = options?.data?.root?.config?.siteUrl ?? config.siteUrl
    if (!siteUrl) return sitePath
    let prefix
    try {
      prefix = new URL(String(siteUrl)).pathname.replace(/\/+$/, '')
    } catch {
      return sitePath
    }
    if (!prefix) return sitePath
    return `${String(siteUrl).replace(/\/+$/, '')}${sitePath}`
  }
  // `ui.policy` and `ui.history` are page ids, linked through the same URL
  // policy as `{{link}}`, and an id no page claims fails the page as
  // `{{link}}`'s does (D12).
  const PAGE_KEYS = {
    policy: 'add the cookie page',
    history: 'add the page with {{consentRecord}}',
  }
  /**
   * @param {'policy'|'history'} key
   * @param {string} name
   */
  const pageUrlFor = (consent, key, name, options) => {
    const id = consent.ui[key]
    if (id === null) return null
    const found = lookupPage(id)
    const pageURL =
      found && 'entry' in found ? found.entry.page?.pageURL() : undefined
    if (typeof pageURL !== 'string') {
      consentFail(
        `${name}: config.consent.ui.${key} names the page "${id}", and no page has that id — ${PAGE_KEYS[key]}, or set ui.${key} to its id (or null)`,
        options,
      )
      return null
    }
    return consentUrl(
      servedPathFor(pageURL, {
        trailingSlash: config.links?.trailingSlash ?? true,
      }),
      options,
    )
  }
  // `ui.logo` is an asset path, looked up the way `{{asset}}` looks one up.
  /** @param {string} name */
  const logoUrlFor = (consent, name, options) => {
    const logo = consent.ui.logo
    if (!logo) return null
    if (NOT_OURS.test(logo)) return logo
    const [asked, suffix] = splitSuffix(logo)
    const emitted = assets.lookup(asked.replace(/^\/+/, ''))
    if (!emitted) {
      consentFail(
        `${name}: config.consent.ui.logo '${logo}' is not in the build — check the path`,
        options,
      )
      return null
    }
    return consentUrl(`/${emitted}${suffix}`, options)
  }
  // The banner and dialog markup, and the hash of their words: the site's own
  // banner partial when it has one, else the default.
  /** @param {string} name */
  const bannerParts = (consent, name, options) => {
    const policyUrl = pageUrlFor(consent, 'policy', name, options)
    // To the history section itself, by the id `{{consentRecord}}` gives it.
    const historyPage = pageUrlFor(consent, 'history', name, options)
    const historyUrl = historyPage && `${historyPage}#${RECORD_ID}`
    const logoUrl = logoUrlFor(consent, name, options)
    const partial = hbs.partials[consent.ui.partial]
    let banner
    if (partial) {
      const render =
        typeof partial === 'function' ? partial : hbs.compile(partial)
      banner = render(
        {
          text: consent.ui.text,
          position: consent.ui.position,
          logoUrl,
          policyUrl,
          categories: consent.inUse.map((/** @type {string} */ c) => ({
            name: c,
            ...consent.categories[c],
          })),
          services: Object.values(consent.services),
        },
        { data: options?.data },
      )
    } else banner = bannerHtml(consent, { logoUrl, policyUrl })
    const settings = settingsHtml(consent, { policyUrl, historyUrl })
    const hash = bannerHash(banner + settings)
    // The words behind the hash, for the banner registry: `textOf` is what
    // `bannerHash` hashes, so the registry's text hashes to this.
    own.bannerTexts.set(hash, textOf(banner + settings))
    return { banner, settings, hash }
  }

  // An embed's `poster=`: a still from the site's own assets, drawn by the
  // `{{image}}` pipeline as decoration (the frame's title names the embed),
  // cover-fitted to the reserved box. Another site's URL is refused, since
  // fetching the provider's thumbnail before the click is the request the
  // box exists to prevent. `sizes=` defaults to the full width.
  /**
   * @param {string} name
   * @param {Record<string, unknown>} hash
   * @param {any} options
   * @returns {string|null}
   */
  function posterMarkup(name, hash, options) {
    if (hash.poster === undefined || hash.poster === null) return null
    const poster = String(hash.poster)
    if (NOT_OURS.test(poster))
      throw new Error(
        `embed "${name}": poster= must be an image in your site, not '${poster}' — loading it from another site before the click is the request the box exists to prevent; save it under src/ once and name that`,
      )
    return provided.imageMarkup(
      poster,
      {
        alt: '',
        sizes: typeof hash.sizes === 'string' ? hash.sizes : '100vw',
        eager: hash.eager,
        // A subpath site or a learning package's page passes `root=` to
        // `{{image}}`; a poster is the same image, so it takes the same.
        root: hash.root,
        style: 'display:block;width:100%;height:100%;object-fit:cover',
      },
      options,
      `embed "${name}" poster=`,
    )
  }

  return {
    consentHead(options) {
      const consent = consentOf('consentHead', options)
      if (!consent || packaged(options)) return ''
      const { hash } = bannerParts(consent, 'consentHead', options)
      const style =
        consent.ui.theme === false
          ? ''
          : `<style data-kiss-consent-style>${themeCss(consent.ui)}</style>`
      // The cached part of the client, a file the settle path writes at the
      // build's root (`writeConsentClient`). No URL written here is right at
      // every address a page is reached by: a root-relative or siteUrl-absolute
      // one missed it wherever the build was served from anywhere but siteUrl
      // (a prefixed site's --dev, a deploy preview, a `{{root}}` site: the
      // stopgap review, 2026-11-03), and one relative to the served path missed
      // it at /guide/ and /guide/index.html under `trailingSlash: false`
      // (Codex at the close, 2026-11-04). So the inline part works the root out
      // from the browser's address and the page's own file. For an address
      // that is not the page's (a 404 page), the root `siteUrl` names, as a
      // path.
      const pageURL = options?.data?.root?.pageURL
      return new hbs.SafeString(
        consentHeadScript(clientConfig(consent, { bannerHash: hash }), {
          name: consentClientName(),
          page:
            typeof pageURL === 'string' ? pageURL.replace(/^\/+/, '') : null,
          root: `${sitePathPrefix(options)}/`,
        }) + style,
      )
    },

    consentBanner(options) {
      const consent = consentOf('consentBanner', options)
      if (!consent || packaged(options)) return ''
      // Nothing to ask (every service `necessary`): the templates are still
      // written, empty, so the page is wired the same way and the client has
      // nothing to show. Rendering nothing failed the wiring check.
      if (consent.inUse.length === 0)
        return new hbs.SafeString(
          '<template data-kiss-consent-banner></template><template data-kiss-consent-settings></template>',
        )
      const { banner, settings, hash } = bannerParts(
        consent,
        'consentBanner',
        options,
      )
      return new hbs.SafeString(
        `<template data-kiss-consent-banner data-kiss-consent-hash="${hash}">${banner}</template>` +
          `<template data-kiss-consent-settings>${settings}</template>` +
          '<script>window.kissConsent&&kissConsent.mount()</script>',
      )
    },

    consentScript(...args) {
      const options = args[args.length - 1]
      const name = args.length > 1 ? String(args[0]) : ''
      const consent = consentOf('consentScript', options)
      if (!consent) return ''
      const where = `consentScript "${name}"`
      if (packaged(options))
        return consentFail(
          `${where}: a learning package's pages carry no third-party scripts — the LMS deals with consent`,
          options,
        )
      const service = consent.services[name]
      if (!service)
        return consentFail(
          `consentScript: no service "${name}" in config.consent.services`,
          options,
        )
      const hash = options?.hash ?? {}
      const block = typeof options?.fn === 'function'
      const partial =
        !block && service.partial ? hbs.partials[service.partial] : null
      if (!block && service.partial && !partial)
        return consentFail(
          `${where}: the partial "${service.partial}" is not registered`,
          options,
        )
      try {
        const body = block ? options.fn(this) : null
        let partialHtml = null
        if (partial) {
          const render =
            typeof partial === 'function' ? partial : hbs.compile(partial)
          partialHtml = render(this, { data: options?.data })
        }
        return new hbs.SafeString(
          gatedScript(name, service, {
            consent,
            params: serviceParams(service, hash),
            body,
            partialHtml,
            src: typeof hash.src === 'string' ? hash.src : null,
          }),
        )
      } catch (err) {
        return consentFail(String(err?.message ?? err), options)
      }
    },

    // A click-to-load embed (`lib/embed.js`). Under `config.consent` it is one
    // of the site's declared services, and the visitor's choice governs it;
    // with no `config.consent` it is a facade from the preset alone, so a site
    // with one video needs no banner and no hand-built script.
    embed(...args) {
      const options = args[args.length - 1]
      const name = args.length > 1 ? String(args[0]) : ''
      const consent = config.consent ?? null
      // On a learning package's page the LMS deals with consent (2026-11-03),
      // so nothing may be stored or remembered there; a facade does neither,
      // so the embed is always one (the operator, 2026-11-04). The service is
      // still the site's declared one, so the cookie table stays complete.
      const facadeOnly = packaged(options)
      const hash = options?.hash ?? {}
      try {
        const service = embedService(name, consent)
        return new hbs.SafeString(
          embedMarkup(name, service, {
            consent: facadeOnly ? null : consent,
            // One home for the words: the consent manager's `ui.text`, else
            // the site's `embeds.text`, else the defaults.
            text: consent
              ? consent.ui.text
              : (config.embeds?.text ?? DEFAULT_TEXT),
            params: serviceParams(service, hash),
            src: typeof hash.src === 'string' ? hash.src : null,
            title: typeof hash.title === 'string' ? hash.title : null,
            poster: posterMarkup(name, hash, options),
            // One embed's own words, over the site's.
            own: {
              load: typeof hash.load === 'string' ? hash.load : null,
              notice: typeof hash.notice === 'string' ? hash.notice : null,
              open: typeof hash.open === 'string' ? hash.open : null,
            },
            autoplay: hash.autoplay !== false && hash.autoplay !== 'false',
          }),
        )
      } catch (err) {
        return consentFail(String(err?.message ?? err), options)
      }
    },

    consentSettings(options) {
      const consent = consentOf('consentSettings', options)
      if (!consent || packaged(options) || consent.inUse.length === 0) return ''
      return new hbs.SafeString(settingsControlHtml(consent))
    },

    consentTable(options) {
      const consent = consentOf('consentTable', options)
      if (!consent) return ''
      return new hbs.SafeString(tableHtml(consent))
    },

    // The visitor's consent history, from the browser's own log
    // (`lib/consent-record.js`). On a learning package's page the LMS deals
    // with consent, so there is none to show.
    consentRecord(options) {
      const consent = consentOf('consentRecord', options)
      if (!consent || packaged(options)) return ''
      return new hbs.SafeString(recordHtml(consent))
    },
  }
}

/** @type {import('./extensions.js').Extension} */
export const consent = {
  name: 'consent',
  helpers: consentHelpers,
  state: {
    /** @returns {ConsentInstanceState} */
    instance: () => ({ bannerTexts: new Map() }),
  },
}
