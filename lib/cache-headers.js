import { HASH_LENGTH } from './asset-manifest.js'

// Cache headers for the files kiss content-hashed: their bytes are their name,
// so a host can keep them for a year and never be wrong. Everything else is
// left to the host's default, because the right lifetime of an unhashed file
// is the owner's call, and HTML is left alone on every host: a page answers at
// several URLs (`/about`, `/about.html`, `/courses/index.html`), so a rule
// written for one of them misses the others.
//
// Pure functions, like `lib/redirects.js`, whose shape this follows on
// purpose: a host-neutral list (`cache-headers.json`), then one encoding per
// format. Which file each format writes is `lib/host-adapters.js`', and the
// writing is `lib/host-writers.js`' (the contract plan's move 3, 2026-12-04).

/** The value every hashed file is served with. */
export const IMMUTABLE = 'public, max-age=31536000, immutable'

/** How many hex characters the consent client's name carries. */
export const CONSENT_HASH_LENGTH = 10

/**
 * The block kiss appends to a `_headers` the site keeps in its assets. Between
 * these two lines is kiss's; everything else is the site's, kept byte for
 * byte.
 */
export const BLOCK_START =
  '# kiss-ssg: cache headers for hashed files (generated, do not edit)'
export const BLOCK_END = '# kiss-ssg: end of cache headers'

/**
 * One cache-header rule: an exact path (Netlify, Cloudflare Pages) or a
 * pattern (Firebase), and the headers it sets.
 *
 * @typedef {Object} CacheHeaderRule
 * @property {string} [path] a build-relative URL path, `/`-rooted
 * @property {string} [regex] an RE2 pattern over the request path (Firebase)
 * @property {Record<string, string>} headers
 */

// The image extensions are `{{image}}`'s variants (`img/hero-960.<hash>.avif`).
const FIREBASE_HASHED = `^/(?:.*/)?[^/]+\\.[0-9a-f]{${HASH_LENGTH}}\\.(?:css|js|avif|webp|jpg|png)$`
const FIREBASE_CONSENT = `^/(?:.*/)?kiss-consent\\.[0-9a-f]{${CONSENT_HASH_LENGTH}}\\.js$`

/**
 * @param {string[]} files from `hashedFiles`
 * @returns {CacheHeaderRule[]}
 */
export function cacheHeaderRules(files) {
  return files.map((file) => ({
    path: file,
    headers: { 'Cache-Control': IMMUTABLE },
  }))
}

/**
 * The host-neutral list: `{ version, rules }`, sorted and newline-terminated,
 * so two identical builds write identical bytes.
 *
 * @param {CacheHeaderRule[]} rules
 * @returns {string}
 */
export function renderCacheHeadersJson(rules) {
  return `${JSON.stringify({ version: 1, rules }, null, 2)}\n`
}

/**
 * kiss's block for a `_headers` file (Netlify and Cloudflare Pages): one path
 * per hashed file, its header indented below it, between the two marker lines.
 *
 * @param {CacheHeaderRule[]} rules
 * @returns {string}
 */
export function renderHeadersBlock(rules) {
  const lines = [BLOCK_START]
  for (const rule of rules) {
    lines.push(rule.path)
    for (const [key, value] of Object.entries(rule.headers))
      lines.push(`  ${key}: ${value}`)
  }
  lines.push(BLOCK_END)
  return `${lines.join('\n')}\n`
}

/**
 * The site's own `_headers` with kiss's block appended. A block an earlier
 * build left (under `cleanBuild: false`) is replaced, never repeated. With no
 * site file, kiss's block is the whole file. `markers` names the block's two
 * lines, so the security headers (`lib/security-headers.js`) keep a block of
 * their own beside this one.
 *
 * @param {string|null} existing the site's file, or `null` when it has none
 * @param {string} block from `renderHeadersBlock`
 * @param {{ start: string, end: string }} [markers]
 * @returns {string}
 */
export function mergeHeadersFile(
  existing,
  block,
  markers = { start: BLOCK_START, end: BLOCK_END },
) {
  if (existing === null) return block
  const site = removeHeadersBlock(existing, markers)
  if (site.length === 0) return block
  const separator = site.endsWith('\n') ? '\n' : '\n\n'
  return `${site}${separator}${block}`
}

/**
 * A `_headers` file with kiss's block taken out, and the blank line
 * `mergeHeadersFile` put before it, so a merge and a removal undo each other.
 *
 * @param {string} existing
 * @param {{ start: string, end: string }} [markers]
 * @returns {string}
 */
export function removeHeadersBlock(
  existing,
  markers = { start: BLOCK_START, end: BLOCK_END },
) {
  const start = existing.indexOf(markers.start)
  if (start === -1) return existing
  const end = existing.indexOf(markers.end, start)
  const after = end === -1 ? existing.length : end + markers.end.length
  return (
    existing.slice(0, start).replace(/(\r?\n)\r?\n$/, '$1') +
    existing.slice(after).replace(/^\r?\n/, '')
  )
}

/**
 * The Firebase fragment: patterns, never paths, because a person merges it
 * into `firebase.json` once and a hashed name changes on every edit. One
 * pattern for kiss's hash shape, one for the consent client when the site has
 * one.
 *
 * @param {{ consent: boolean }} options
 * @returns {string}
 */
export function renderFirebaseCacheHeaders({ consent }) {
  return renderFirebasePatterns(consent ? [FIREBASE_CONSENT] : [])
}

/**
 * The Firebase fragment for kiss's hash shape and one pattern per other file
 * a host may cache for a year, in the order given: what the writer renders
 * from each extension's declared `immutableFiles`. Internal; a site renders
 * through `renderFirebaseCacheHeaders`.
 *
 * @param {string[]} patterns
 * @returns {string}
 */
export function renderFirebasePatterns(patterns) {
  const value = [{ key: 'Cache-Control', value: IMMUTABLE }]
  const headers = [FIREBASE_HASHED, ...patterns].map((regex) => ({
    regex,
    headers: value,
  }))
  return `${JSON.stringify({ headers }, null, 2)}\n`
}

/**
 * The files in the build folder that the Firebase pattern matches but kiss did
 * not hash: a host would cache each for a year, with no way to change it.
 *
 * @param {string[]} built every file under the build folder, `/`-rooted
 * @param {string[]} hashed from `hashedFiles`
 * @returns {string[]} sorted
 */
export function firebaseLookalikes(built, hashed) {
  const hashedSet = new Set(hashed)
  const pattern = new RegExp(FIREBASE_HASHED)
  return built.filter((file) => pattern.test(file) && !hashedSet.has(file))
}
