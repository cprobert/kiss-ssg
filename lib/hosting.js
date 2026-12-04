/**
 * Hosting as a built-in extension (the contract plan's move 3, 2026-12-04):
 * how the four hosting keys, `host`, `redirects`, `cacheHeaders` and
 * `securityHeaders`, are resolved, and the formats `host` implies for a
 * concern the site left unset. `lib/host-adapters.js` says which hosts and
 * formats exist; this file checks a site's config against it.
 *
 * Not here, and core's: the keys' places and their defaults
 * (`DEFAULT_REDIRECTS`, `DEFAULT_CACHE_HEADERS` and `securityHeaders: false`
 * in `lib/config.js`), where each resolver is called (`host` where the config
 * literal is built, the other three after `fetch`, so a site with two bad keys
 * hears about the same one it did before), and the site-facing type unions
 * (`KissHost`, `RedirectFormat`, `CacheHeaderFormat`).
 *
 * An extension file: it imports only leaf modules, and what it needs of core
 * arrives in its resolvers' tools.
 */
import {
  CACHE_HEADER_FORMAT_NAMES,
  HOSTS,
  REDIRECT_FORMATS,
} from './host-adapters.js'
import { schemaOf, throwFirst, validateSync } from './validation.js'

/** @typedef {import('./config.js').KissHost} KissHost */
/** @typedef {import('./config.js').KissRedirects} KissRedirects */
/** @typedef {import('./config.js').KissCacheHeaders} KissCacheHeaders */
/** @typedef {import('./extensions.js').ConfigTools} ConfigTools */

const quoted = (names) => names.map((name) => `'${name}'`).join(', ')

// `host` as a list. A name kiss does not know is refused with every known one
// listed: `'netlfy'` would otherwise derive no format and write no host file,
// silently. `htaccess` is a redirects format, not a host, and `HOSTS` has no
// row for it.
const hostSchema = schemaOf((/** @type {*} */ host) => {
  if (host === undefined || host === null) return null
  for (const entry of Array.isArray(host) ? host : [host])
    if (typeof entry !== 'string' || !Object.hasOwn(HOSTS, entry))
      return `config.host must be one of ${quoted(Object.keys(HOSTS))}, or an array of those (received ${JSON.stringify(entry)})`
  return null
})

/**
 * `config.host` as given, checked, as a list with each host once.
 *
 * @param {*} host the `host` key as supplied
 * @returns {KissHost[]|null}
 */
function resolveHost(host) {
  throwFirst(validateSync(hostSchema, host, 'config.host'))
  if (host === undefined || host === null) return null
  return [...new Set(Array.isArray(host) ? host : [host])]
}

// A misspelled format is the exact failure these keys exist to end:
// `'firbase'` would write no host file at all, report success, and leave every
// old URL 404ing. Refused here with the offending value in the message, the
// way `cleanBuild` is, rather than discovered on the deployed site. Every
// entry of a list is checked, so one typo in an array of four is named rather
// than quietly dropped. `null` and `undefined` are legal: they mean "no host
// format", the default, which writes the list alone.
/**
 * @param {'redirects'|'cacheHeaders'} key
 * @param {readonly string[]} names the accepted format names
 */
const formatSchema = (key, names) =>
  schemaOf((/** @type {*} */ format) => {
    if (format === undefined || format === null) return null
    for (const entry of Array.isArray(format) ? format : [format]) {
      if (typeof entry === 'function') continue
      if (names.includes(entry)) continue
      return `config.${key}.format must be one of ${quoted(names)}, a writer function, or an array of those (received ${JSON.stringify(entry)})`
    }
    return null
  })

const redirectsSchema = formatSchema('redirects', REDIRECT_FORMATS)
const cacheHeadersSchema = formatSchema(
  'cacheHeaders',
  CACHE_HEADER_FORMAT_NAMES,
)

/**
 * A concern's formats as `host` implies them: one entry per host that has an
 * encoding, in the hosts' order. A host with none (`null` in `HOSTS`) adds
 * nothing; the writer names it.
 *
 * @param {KissHost[]} hosts
 * @param {'redirects'|'cacheHeaders'} concern
 * @returns {string[]}
 */
function formatsForHosts(hosts, concern) {
  const out = []
  for (const host of hosts) {
    const format = HOSTS[host][concern]
    if (format !== null && !out.includes(format)) out.push(format)
  }
  return out
}

/**
 * A `redirects` or `cacheHeaders` block: merged one level deep over core's
 * default, its format checked, then, when the site left the format unset and
 * named a host, the formats that host implies. Implied formats come from
 * `HOSTS` and are not checked again. A derived empty list is a decision, not
 * an omission, so a `github-pages` site hears no "set a format" warning.
 *
 * @param {'redirects'|'cacheHeaders'} concern
 * @param {import('./validation.js').StandardSchema} schema
 * @returns {(supplied: any, tools: ConfigTools) => { format: any }}
 */
const resolveBlock = (concern, schema) => (supplied, tools) => {
  const withoutUndefined =
    /** @type {NonNullable<ConfigTools['withoutUndefined']>} */ (
      tools.withoutUndefined
    )
  const block = { ...tools.defaults, ...withoutUndefined(supplied || {}) }
  throwFirst(validateSync(schema, block.format, `config.${concern}.format`))
  const host = tools.resolved?.host
  if (host && block.format === null)
    block.format = formatsForHosts(host, concern)
  return block
}

const securityHeadersSchema = schemaOf((value) =>
  typeof value === 'boolean'
    ? null
    : `config.securityHeaders must be true or false (received ${JSON.stringify(value)})`,
)

/**
 * `config.securityHeaders` over core's default, checked: `null` is a value
 * given, and refused.
 *
 * @param {*} value the merged `securityHeaders`
 * @returns {boolean}
 */
function resolveSecurityHeaders(value) {
  throwFirst(
    validateSync(securityHeadersSchema, value, 'config.securityHeaders'),
  )
  return value
}

/** @type {import('./extensions.js').Extension} */
export const hosting = {
  name: 'hosting',
  config: [
    { key: 'host', resolve: (supplied) => resolveHost(supplied) },
    // Against the resolved `host`, for the formats it implies.
    { key: 'redirects', resolve: resolveBlock('redirects', redirectsSchema) },
    {
      key: 'cacheHeaders',
      resolve: resolveBlock('cacheHeaders', cacheHeadersSchema),
    },
    {
      key: 'securityHeaders',
      resolve: (supplied) => resolveSecurityHeaders(supplied),
    },
  ],
}
