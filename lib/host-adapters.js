import {
  renderFirebaseRedirects,
  renderHtaccessRedirects,
  renderRedirects,
  renderVercelRedirects,
} from './redirects.js'

// Which hosts and formats exist, and which file each writes: one adapter per
// host (and per format that is not a host), from which every table the
// config, the writers and the audit read is derived. Pure data and pure
// functions over it, no I/O (the contract plan's move 3, 2026-12-04). A host
// that reuses an encoding kiss already writes is one adapter here, plus its
// name in the site-facing unions in `lib/config.js` (`KissHost` and the format
// types); a new kind of file also needs its renderer and the writer's branch
// for it in `lib/host-writers.js`.

/**
 * How one host, or one format that is not a host, encodes each concern.
 *
 * A concern is an object when kiss writes it, with the format name the report
 * and the config's messages use (an adapter may reuse another's encoding:
 * Cloudflare Pages reads Netlify's `_redirects`, so its redirects report
 * `'netlify'`). It is `'none'` when the host cannot be configured at all (a
 * fact, and silent), `null` when kiss has no encoding for it there yet (the
 * writer warns), and absent on an adapter that is not a host.
 *
 * @typedef {Object} HostAdapter
 * @property {boolean} host whether `config.host` accepts this name
 * @property {{ format: string, file: string, render: (rules: import('./redirects.js').RedirectRule[]) => string }|{ format: string }|'none'|null} [redirects]
 * a format of its own (`file` and `render`), or another adapter's (`format`
 * alone)
 * @property {{ format: string, file: string, kind: 'headers-file'|'firebase' }|{ format: string }|'none'|null} [cacheHeaders]
 * @property {{ file: string, kind: 'headers-file'|'firebase', notice?: string }|'none'|null} [securityHeaders]
 * `notice`, when set, is logged after the file is written: what a person still
 * has to do with it
 */

const HEADERS_FILE = {
  file: '_headers',
  kind: /** @type {const} */ ('headers-file'),
}

// The order here is the order every derived table, and so every config
// message, lists its names in.
/** @type {Readonly<Record<string, HostAdapter>>} */
export const ADAPTERS = Object.freeze({
  netlify: {
    host: true,
    redirects: {
      format: 'netlify',
      file: '_redirects',
      render: renderRedirects,
    },
    cacheHeaders: { format: 'netlify', ...HEADERS_FILE },
    securityHeaders: HEADERS_FILE,
  },
  cloudflare: {
    host: true,
    redirects: { format: 'netlify' },
    cacheHeaders: { format: 'cloudflare', ...HEADERS_FILE },
    securityHeaders: HEADERS_FILE,
  },
  firebase: {
    host: true,
    redirects: {
      format: 'firebase',
      file: 'redirects.firebase.json',
      render: renderFirebaseRedirects,
    },
    cacheHeaders: {
      format: 'firebase',
      file: 'cache-headers.firebase.json',
      kind: 'firebase',
    },
    securityHeaders: {
      file: 'security-headers.firebase.json',
      kind: 'firebase',
      notice:
        'security headers: merge security-headers.firebase.json into firebase.json. Firebase replaces HSTS on *.web.app; only a custom domain serves it',
    },
  },
  vercel: {
    host: true,
    redirects: {
      format: 'vercel',
      file: 'redirects.vercel.json',
      render: renderVercelRedirects,
    },
    cacheHeaders: null,
    securityHeaders: null,
  },
  // A redirects format with no host behind it: Apache, kiss's fragment for a
  // site to include. Not a `config.host` value.
  htaccess: {
    host: false,
    redirects: {
      format: 'htaccess',
      file: 'redirects.htaccess',
      render: renderHtaccessRedirects,
    },
  },
  'github-pages': {
    host: true,
    redirects: 'none',
    cacheHeaders: 'none',
    securityHeaders: 'none',
  },
})

const entries = Object.entries(ADAPTERS)

/**
 * Whether an adapter writes a concern (rather than `'none'`, `null` or
 * nothing).
 *
 * @template T
 * @param {T|'none'|null|undefined} concern
 * @returns {concern is T}
 */
const encoded = (concern) => typeof concern === 'object' && concern !== null

/** @type {Record<string, { file: string, render: (rules: import('./redirects.js').RedirectRule[]) => string }>} */
const hostFormats = {}
for (const [name, { redirects }] of entries)
  // A format an adapter encodes itself, rather than reusing another's.
  if (encoded(redirects) && 'file' in redirects)
    hostFormats[name] = { file: redirects.file, render: redirects.render }

/**
 * The redirect formats, each with the file it writes beside `redirects.json`
 * and its renderer. `'none'` has no row on purpose: the writer reads a missing
 * row as "no host file", so it writes the IR alone.
 */
export const HOST_FORMATS = Object.freeze(hostFormats)

/**
 * Every host encoding this build should emit, as a list.
 *
 * The IR is the baseline and is written whatever this returns, including for
 * an empty list — `redirects.json` is the portable fact and `format` only ever
 * says which *vendor encodings* to put beside it. So the list is allowed to be
 * empty and that is the default: a site states its hosts, rather than
 * inheriting one.
 *
 * A list rather than a single value because a site can legitimately deploy to
 * more than one host — Netlify previews and Firebase production is a real
 * shape — and picking one at build time would mean building twice. A bare
 * string and a bare function are each a list of one, the way `aliases` takes
 * either. `'none'` is kept as a readable spelling of `[]` and is dropped from
 * the list rather than dispatched, which is why `HOST_FORMATS` has no row for
 * it.
 *
 * Duplicates collapse: two entries naming one format would render the same
 * file twice, and the second write would be the one on disk.
 *
 * @param {*} format `config.redirects.format`
 * @returns {(string|Function)[]} the encodings to emit, in order, each either a
 * `HOST_FORMATS` key or a writer function
 */
export function resolveRedirectFormats(format) {
  if (format === undefined || format === null) return []
  const list = Array.isArray(format) ? format : [format]
  const seen = new Set()
  const resolved = []
  for (const entry of list) {
    if (typeof entry === 'function') {
      // Two references to one function are one writer; two different functions
      // are two, even if they write the same file — that collision is the
      // site's to notice, not this module's to guess at.
      if (seen.has(entry)) continue
      seen.add(entry)
      resolved.push(entry)
      continue
    }
    if (entry === 'none' || entry === undefined || entry === null) continue
    if (seen.has(entry)) continue
    seen.add(entry)
    resolved.push(entry)
  }
  return resolved
}

/** @type {Record<string, { file: string, kind: 'headers-file'|'firebase' }>} */
const cacheHeaderFormats = {}
for (const [name, { cacheHeaders }] of entries)
  if (encoded(cacheHeaders) && 'file' in cacheHeaders)
    cacheHeaderFormats[name] = {
      file: cacheHeaders.file,
      kind: cacheHeaders.kind,
    }

/** The cache-header formats, each with the file it writes and how. */
export const CACHE_HEADER_FORMATS = Object.freeze(cacheHeaderFormats)

/**
 * The formats to run, as a list: `[]` for `undefined`, `null` and `'none'`; a
 * bare name or function as a list of one; duplicates collapsed, so `netlify`
 * and `cloudflare` together write `_headers` once.
 *
 * @param {*} format `config.cacheHeaders.format`
 * @returns {Array<string|Function>}
 */
export function resolveCacheHeaderFormats(format) {
  if (format === undefined || format === null) return []
  const list = Array.isArray(format) ? format : [format]
  const out = []
  const files = new Set()
  for (const entry of list) {
    if (entry === 'none') continue
    if (typeof entry === 'function') {
      if (!out.includes(entry)) out.push(entry)
      continue
    }
    const file = CACHE_HEADER_FORMATS[entry]?.file
    if (file && files.has(file)) continue
    if (file) files.add(file)
    if (!out.includes(entry)) out.push(entry)
  }
  return out
}

const hosts = entries.filter(([, adapter]) => adapter.host)

// A host whose concern kiss has no encoding for yet (`null`), which the
// writer reports as uncovered. `'none'` (GitHub Pages) is not one: its
// headers cannot be configured at all, a fact, and silent.
/** @param {'cacheHeaders'|'securityHeaders'} concern */
const uncovered = (concern) =>
  new Set(
    hosts.filter(([, adapter]) => adapter[concern] === null).map(([n]) => n),
  )

/** The hosts with no cache-header encoding yet (`vercel`). */
export const HOST_NO_CACHE_HEADERS = uncovered('cacheHeaders')

/** The hosts with no security-header encoding yet (`vercel`). */
export const HOST_NO_SECURITY_HEADERS = uncovered('securityHeaders')

/** @type {Record<string, { file: string, kind: 'headers-file'|'firebase' }>} */
const securityHeaderFormats = {}
/** @type {Record<string, string>} */
const securityHeaderNotices = {}
for (const [name, { securityHeaders }] of hosts)
  if (encoded(securityHeaders)) {
    securityHeaderFormats[name] = {
      file: securityHeaders.file,
      kind: securityHeaders.kind,
    }
    if (securityHeaders.notice)
      securityHeaderNotices[name] = securityHeaders.notice
  }

/** The security headers' encoding per host that has one. */
export const SECURITY_HEADER_FORMATS = Object.freeze(securityHeaderFormats)

/**
 * What a person still has to do with a host's security-header file, by the
 * format that wrote it (`firebase`: merge the fragment), logged as a notice.
 */
export const SECURITY_HEADER_NOTICES = Object.freeze(securityHeaderNotices)

// The accepted format names: each table's names plus `'none'`, derived and
// never repeated, so a name cannot be accepted by the config's check and
// dispatch to nothing in the writer. `test/unit/host-writers.test.js` asserts
// every accepted redirect name writes a host file.
export const REDIRECT_FORMATS = Object.freeze([
  ...Object.keys(HOST_FORMATS),
  'none',
])
export const CACHE_HEADER_FORMAT_NAMES = Object.freeze([
  ...Object.keys(CACHE_HEADER_FORMATS),
  'none',
])

// The format a concern's cell names for one host: its format, `'none'`, or
// `null` for no encoding yet.
const cell = (concern) =>
  typeof concern === 'object' && concern !== null ? concern.format : concern

// Where a site is deployed, said once. Each host implies the encoding of each
// concern that has one, and a concern's own `format` still wins, so a site
// that writes its cache headers into `netlify.toml` by hand keeps
// `host: 'netlify'` and sets `cacheHeaders: { format: 'none' }`.
//
// `host` is never read for `links.trailingSlash`: Firebase's slash policy is
// set in `firebase.json`, not by the host's name, so the two stay separate
// statements.
export const HOSTS = Object.freeze(
  Object.fromEntries(
    hosts.map(([name, adapter]) => [
      name,
      {
        redirects: cell(adapter.redirects),
        cacheHeaders: cell(adapter.cacheHeaders),
      },
    ]),
  ),
)
