import {
  renderFirebaseRedirects,
  renderHtaccessRedirects,
  renderRedirects,
  renderVercelRedirects,
} from './redirects.js'

// Which hosts and formats exist, and which file each writes: the tables the
// config, the writers and the audit read, in one leaf. Pure data and pure
// functions over it, no I/O (the contract plan's move 3, 2026-12-04, M2: the
// tables moved out of `lib/config.js` and the three host modules outright,
// since no site can import them).

// The file each built-in format writes beside `redirects.json`, and what goes
// in it. `'none'` is absent on purpose rather than mapped to `null`: the
// dispatch below reads a missing entry as "no host file", so adding a format
// is one row here and nothing else.
//
// **This table is the single source of truth for which format names exist.**
// `lib/config.js` derives `REDIRECT_FORMATS` from its keys rather than
// repeating them, because the two lists drifting apart has a silent failure
// mode and only one direction of it is loud: a name the validator accepts and
// this table does not know passes validation, matches nothing below, writes
// only the IR, and reports success — the exact silent no-op the format block
// was built to abolish, moved from the user's path into the maintainer's.
export const HOST_FORMATS = Object.freeze({
  netlify: { file: '_redirects', render: renderRedirects },
  firebase: {
    file: 'redirects.firebase.json',
    render: renderFirebaseRedirects,
  },
  vercel: { file: 'redirects.vercel.json', render: renderVercelRedirects },
  htaccess: { file: 'redirects.htaccess', render: renderHtaccessRedirects },
})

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

// The file each built-in format writes, and how. The single table of which
// cache-header formats exist: `lib/config.js` derives its accepted names from
// it, so a name cannot be accepted there and dispatch to nothing here.
export const CACHE_HEADER_FORMATS = Object.freeze({
  netlify: { file: '_headers', kind: 'headers-file' },
  cloudflare: { file: '_headers', kind: 'headers-file' },
  firebase: { file: 'cache-headers.firebase.json', kind: 'firebase' },
})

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

// The hosts kiss has no cache-header encoding for yet. Not `github-pages`,
// whose headers cannot be configured at all: that one is a fact, not a gap.
export const HOST_NO_CACHE_HEADERS = new Set(['vercel'])

// Each host's encoding, keyed by the cache-header format names in
// `lib/config.js` HOSTS, so the two can never disagree about a host.
export const SECURITY_HEADER_FORMATS = Object.freeze({
  netlify: { file: '_headers', kind: 'headers-file' },
  cloudflare: { file: '_headers', kind: 'headers-file' },
  firebase: { file: 'security-headers.firebase.json', kind: 'firebase' },
})

// Derived, never repeated: `lib/redirects.js`'s `HOST_FORMATS` is the one
// table that says which formats exist, and `'none'` is the only name here that
// deliberately has no row in it (it writes the IR and no host file). Listing
// the names again in this file would let a format be accepted here and
// dispatch to nothing there — validating cleanly, writing no host file, and
// reporting success. `test/unit/redirects.test.js` asserts every accepted name
// actually writes one, so the derivation is checked rather than assumed.
export const REDIRECT_FORMATS = Object.freeze([
  ...Object.keys(HOST_FORMATS),
  'none',
])

// The cache-header names, derived from the one table above in the same way.
export const CACHE_HEADER_FORMAT_NAMES = Object.freeze([
  ...Object.keys(CACHE_HEADER_FORMATS),
  'none',
])

// Where a site is deployed, said once. Each host implies the encoding of each
// concern that has one, and a concern's own `format` still wins, so a site
// that writes its cache headers into `netlify.toml` by hand keeps
// `host: 'netlify'` and sets `cacheHeaders: { format: 'none' }`.
//
// `null` in a cell means kiss has no encoding for that concern on that host
// yet: the writer warns rather than passing silently. `'none'` means the host
// cannot be configured at all (GitHub Pages), which is a fact, and silent.
//
// `host` is never read for `links.trailingSlash`: Firebase's slash policy is
// set in `firebase.json`, not by the host's name, so the two stay separate
// statements.
export const HOSTS = Object.freeze({
  netlify: { redirects: 'netlify', cacheHeaders: 'netlify' },
  cloudflare: { redirects: 'netlify', cacheHeaders: 'cloudflare' },
  firebase: { redirects: 'firebase', cacheHeaders: 'firebase' },
  vercel: { redirects: 'vercel', cacheHeaders: null },
  'github-pages': { redirects: 'none', cacheHeaders: 'none' },
})
