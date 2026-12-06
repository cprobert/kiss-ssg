import fs from 'node:fs'
import path from 'node:path'
import { posixPath, servedPathFor } from './utils.js'

// The elements whose attributes name a file a browser will actually go and
// fetch. `form[action]` is in the list because a form posting at a path that
// does not exist is the same class of mistake as a dead `href`; `video`/`audio`
// carry `src` directly as well as through a nested `<source>`.
const ELEMENTS = [
  'a',
  'link',
  'script',
  'img',
  'source',
  'video',
  'audio',
  'iframe',
  'form',
]

// One tolerant pass over opening tags, not a parser: kiss has no HTML parser
// dependency and is not about to grow one for a build-time lint. `[^>]*` is the
// whole compromise — an attribute value containing a literal `>` ends the tag
// early and whatever follows it is not scanned. That is a false negative (a
// reference missed), never a false positive (a reference invented), which is
// the right way round for an advisory finding.
const TAG = new RegExp(`<(?:${ELEMENTS.join('|')})\\b([^>]*)>`, 'gi')

// Anchored on whitespace rather than `\b`, or `src` would also match the `src`
// inside `data-src` — `-` is a non-word character, so `\b` sits between them.
// `src` cannot match `srcset` because the character after it must be `=`.
/**
 * A matcher for one attribute's value inside an opening tag's attribute text.
 * Shared with `lib/audit.js`, so both modules read a tag the same way.
 *
 * @param {string} name the attribute name, used verbatim in the pattern
 * @returns {RegExp} case-insensitive; the value is in group 1 (double-quoted),
 * 2 (single-quoted) or 3 (unquoted), raw and still entity-encoded
 */
export const attribute = (name) =>
  new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'\`=<>]+))`,
    'i',
  )
const HREF = attribute('href')
const SRC = attribute('src')
const SRCSET = attribute('srcset')
const ACTION = attribute('action')
const PLAIN = [HREF, SRC, ACTION]

// Schemes that can never name a file in the build folder, dropped at extraction
// rather than at classification: they are not references to anything this
// engine wrote, so carrying them further only gives `classifyReference` more to
// say no to. Everything else with a scheme survives — `https:` may be this
// site's own origin, which is the whole point of finding 7.
const IGNORED_SCHEME = /^(?:data|javascript|mailto|tel):/i
const ABSOLUTE = /^[a-z][a-z0-9+.-]*:/i

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

// A deliberately small subset: `&amp;` is what Handlebars emits into a query
// string and the numeric forms are what it emits for `=` and `/` when a helper
// did not hand back a SafeString. Anything exotic is left as written — an
// undecoded entity resolves to nothing and is reported, which is a visible
// wrong answer rather than a silent one.
/**
 * Decodes the entity subset Handlebars emits into attribute values and text:
 * `&amp;` `&lt;` `&gt;` `&quot;` `&apos;` and the numeric forms. Shared with
 * `lib/audit.js`, so a title and an href are decoded alike.
 *
 * @param {string} value raw text as written to the page
 * @returns {string} the text with that subset decoded; any other entity, and
 * any numeric one outside Unicode, is left as written
 */
export function decodeEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (whole, hex) =>
      codePoint(whole, parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (whole, dec) => codePoint(whole, Number(dec)))
    .replace(/&(amp|lt|gt|quot|apos);/gi, (whole, name) =>
      name ? NAMED_ENTITIES[name.toLowerCase()] : whole,
    )
}

function codePoint(whole, value) {
  if (!Number.isInteger(value) || value < 0 || value > 0x10ffff) return whole
  try {
    return String.fromCodePoint(value)
  } catch {
    return whole
  }
}

function attributeValue(match) {
  return match[1] ?? match[2] ?? match[3] ?? ''
}

/**
 * The URLs of a `srcset`, read as the HTML standard's algorithm reads them:
 * skip whitespace and commas, take the URL up to the next whitespace (commas
 * inside it are part of it: `images/crop,large.png`, a `data:` URL), and if it
 * ends in commas they end the candidate; otherwise skip its descriptors up to
 * the next comma outside brackets. The one reading: the broken-link check and
 * `lib/packages.js` both take it from here, so a page is never packed by one
 * reading and checked by another.
 *
 * @param {string} srcset
 * @returns {string[]}
 */
export function srcsetUrls(srcset) {
  const urls = []
  const text = String(srcset)
  let at = 0
  while (at < text.length) {
    while (at < text.length && /[\s,]/.test(text[at])) at++
    if (at >= text.length) break
    let end = at
    while (end < text.length && !/\s/.test(text[end])) end++
    const token = text.slice(at, end)
    const url = token.replace(/,+$/, '')
    if (url) urls.push(url)
    at = end
    if (url !== token) continue
    // Descriptors (`2x`, `800w`, a future `(…)` one): up to the next top-level comma.
    let depth = 0
    while (at < text.length) {
      const char = text[at]
      if (char === '(') depth++
      else if (char === ')') depth = Math.max(0, depth - 1)
      else if (char === ',' && depth === 0) break
      at++
    }
  }
  return urls
}

/**
 * Every reference the rendered HTML asks a browser to fetch, as written.
 *
 * @param {string} html one page's output, exactly as it was written to disk
 * @returns {string[]} sorted and deduplicated raw reference strings; empties,
 * bare `#fragment`s and the `data:`/`javascript:`/`mailto:`/`tel:` schemes are
 * dropped here, because none of them can name a file this build wrote
 */
export function extractReferences(html) {
  const text = String(html ?? '')
    // Comments first: a reference a comment carries is not one the browser
    // fetches. Production output has none (the minifier strips them), so this
    // only matters for HTML that reached here some other way.
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // A script *body* is code, not markup: a string inside it that looks like
    // `src="/x"` is not a reference, and the dev livereload snippet builds its
    // own URL in JavaScript rather than carrying one in an attribute. The
    // opening tag is kept, so `<script src>` is still seen.
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
  /** @type {Set<string>} */
  const found = new Set()
  const keep = (raw) => {
    const value = decodeEntities(String(raw).trim())
    if (!value) return
    if (value.startsWith('#')) return
    if (IGNORED_SCHEME.test(value)) return
    found.add(value)
  }
  for (const tag of text.matchAll(TAG)) {
    const attrs = tag[1] ?? ''
    for (const pattern of PLAIN) {
      const match = attrs.match(pattern)
      if (match) keep(attributeValue(match))
    }
    const srcset = attrs.match(SRCSET)
    if (srcset)
      for (const candidate of srcsetUrls(attributeValue(srcset)))
        keep(candidate)
  }
  // Sorted so the finding is byte-stable: two builds of the same site must
  // produce the same report, whatever order the attributes happened to be in.
  return [...found].sort()
}

function parseUrl(value) {
  if (typeof value !== 'string' || !value) return null
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function decodePath(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * A reference as a browser's URL parser reads it on an http(s) page, before it
 * resolves anything: leading and trailing C0 controls and spaces are dropped,
 * every ASCII tab and newline is dropped, and a backslash is a slash, so
 * `assets\x.png` names `assets/x.png` and `\\cdn\x.png` is another host. The
 * one reading: the link check and `lib/packages.js` both start from it.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function browserReference(value) {
  const text = String(value ?? '')
  // A C0 control or a space is a code unit of 0x20 or below.
  const blank = (i) => text.charCodeAt(i) <= 0x20
  let start = 0
  let end = text.length
  while (start < end && blank(start)) start++
  while (end > start && blank(end - 1)) end--
  return text
    .slice(start, end)
    .replace(/[\t\n\r]/g, '')
    .replace(/\\/g, '/')
}

// `path?query#fragment` → `path`. The fragment goes first: a fragment may
// itself contain a `?`, and cutting on the query first would leave half of it.
function stripQueryAndFragment(value) {
  const hash = value.indexOf('#')
  const withoutFragment = hash === -1 ? value : value.slice(0, hash)
  const query = withoutFragment.indexOf('?')
  return query === -1 ? withoutFragment : withoutFragment.slice(0, query)
}

/**
 * Whether a reference names something this build was supposed to write.
 *
 * An absolute URL on the site's own origin is **internal**: `{{canonical}}` and
 * `{{absUrl}}` emit one on every page, so treating every scheme as external
 * would miss exactly the slug rename this exists to catch.
 *
 * @param {string} ref a reference as `extractReferences` returned it
 * @param {{ siteUrl?: string|null }} [options] the site's `config.siteUrl`
 * @returns {{ kind: 'external'|'internal'|'outside', path: string|null }}
 * `path` is the reference with its query and fragment removed — root-relative
 * or relative, kept as written, with `siteUrl`'s path prefix removed — and
 * `null` for anything external. `outside` is a same-origin path outside that
 * prefix, root-relative as requested: not this build's address
 */
export function classifyReference(ref, { siteUrl } = {}) {
  const raw = browserReference(ref)
  /** @type {{ kind: 'external'|'internal', path: string|null }} */
  const external = { kind: 'external', path: null }
  // Nothing to resolve: an empty value, a bare fragment, or a query with no
  // path — all of them address the page that is already open.
  if (!raw || raw.startsWith('#') || raw.startsWith('?')) return external
  // Protocol-relative is somebody else's host by construction: it inherits the
  // scheme, never the origin.
  if (raw.startsWith('//')) return external
  const base = parseUrl(siteUrl ?? '')
  // A `siteUrl` may carry a path prefix (`https://example.com/docs`) and may
  // or may not end in a slash; the build folder is that prefix's root. It is
  // the parsed, percent-encoded path, so every comparison with it is made in
  // that same encoded form, the form a browser requests.
  const prefix = base ? base.pathname.replace(/\/+$/, '') : ''
  if (ABSOLUTE.test(raw)) {
    const url = parseUrl(raw)
    if (!base || !url || url.origin !== base.origin) return external
    return underPrefix(url.pathname, prefix)
  }
  const target = stripQueryAndFragment(raw)
  if (!target) return external
  // Root-relative is requested from the origin's root, whatever `siteUrl`
  // says: on a prefixed site it is this build's address only under the
  // prefix. Read against the build folder, `/about` on a `/docs/` site passed
  // the check while the browser fetched another site's page (2026-11-03).
  // Parsed against the origin, as the browser parses it, so `/my site/x` is
  // compared as the `/my%20site/x` it requests.
  if (prefix && target.startsWith('/') && base) {
    const url = parseUrl(new URL(target, base.origin).href)
    if (url) return underPrefix(url.pathname, prefix)
  }
  return { kind: 'internal', path: target }
}

/**
 * A same-origin path, against `siteUrl`'s prefix: `internal` with the prefix
 * removed when it is under it, `outside` when it is not. Compared encoded,
 * both sides as a URL parser leaves them, then decoded: decoding first read
 * every link under `/my%20site/` as outside the site (Codex, 2026-11-03).
 *
 * @param {string} pathname a parsed URL's `pathname`, percent-encoded
 * @param {string} prefix `siteUrl`'s parsed path, no trailing slash; '' for none
 * @returns {{ kind: 'internal'|'outside', path: string }} the path decoded
 */
function underPrefix(pathname, prefix) {
  if (!prefix) return { kind: 'internal', path: decodePath(pathname) }
  if (pathname === prefix || pathname === `${prefix}/`)
    return { kind: 'internal', path: '/' }
  if (pathname.startsWith(`${prefix}/`))
    return {
      kind: 'internal',
      path: decodePath(pathname.slice(prefix.length)),
    }
  // Same origin, outside the prefix: not this build's address. `checkLinks`
  // reports it only when it names a page this build wrote (the prefix
  // forgotten); anything else there is served by something else, and this
  // build cannot say whether it is broken.
  return { kind: 'outside', path: decodePath(pathname) }
}

// A relative reference joined to a folder within the site as a browser joins
// URL paths: `.` is dropped, and `..` removes the last segment or, at the
// root, nothing. Both are build-relative with no leading slash, and so is
// the result; empty segments are dropped (a trailing slash is read from the
// reference itself by the caller).
/**
 * @param {string} from '' for the root
 * @param {string} ref
 */
function urlJoin(from, ref) {
  const out = from && from !== '.' ? from.split('/') : []
  for (const segment of ref.split('/')) {
    if (segment === '..') out.pop()
    else if (segment !== '.' && segment !== '') out.push(segment)
  }
  return out.join('/')
}

// Whether `siteUrl` puts the site under a path prefix (`/docs/`): '' when it
// is served at the origin's root, or when there is no `siteUrl` to say.
function sitePrefix(siteUrl) {
  const base = parseUrl(siteUrl ?? '')
  return base ? base.pathname.replace(/\/+$/, '') : ''
}

function buildRoot(buildDir) {
  return posixPath(String(buildDir ?? '')).replace(/\/+$/, '')
}

function buildRelative(root, target) {
  return path.posix.relative(root || '.', posixPath(String(target ?? '')))
}

// The folder a browser resolves a page's relative references against: the
// one its served URL sits in, which is not always the folder its file was
// written into. Under `links.trailingSlash: false` a directory index is served
// at `/blog/post` (`servedPathFor`), so `../x.js` on it is `/x.js`. The home
// page is `/` either way. Codex round 6 on the consent-log branch found the
// scan resolving against the file's folder and reporting the build's own
// consent client, linked correctly, as broken (2026-11-03).
function servedFolder(page, root, trailingSlash) {
  const folder = path.posix.dirname(page)
  if (trailingSlash !== false || path.posix.basename(page) !== 'index.html')
    return folder
  if (path.posix.normalize(folder) === path.posix.normalize(root || '.'))
    return folder
  return path.posix.dirname(folder)
}

/**
 * Whether an internal reference resolves to something under the build folder.
 *
 * @param {string} ref the `path` `classifyReference` returned
 * @param {Object} options
 * @param {string} options.pageBuildTo the page holding the reference, as it was
 * written — a staging path under `cleanBuild: 'atomic'` and under check mode
 * @param {string} options.buildDir the folder those pages were written into
 * @param {boolean} [options.extensionLess] `config.extensionLess`; it orders the
 * two extension-less fallbacks and nothing else — both are always tried
 * @param {(file: string) => boolean} [options.exists] injected for tests;
 * defaults to `fs.existsSync`
 * @param {Set<string>} [options.known] build-relative paths this build knows it
 * produced, whether or not they are on disk yet
 * @param {boolean} [options.trailingSlash] `config.links.trailingSlash`: false
 * serves a directory index without its slash, which moves the folder its
 * relative references resolve against up one. Pass true for a learning
 * package's page, which an LMS opens as the file itself
 * @param {string|null} [options.siteUrl] `config.siteUrl`: with no path
 * prefix, a relative `..` above the root stops at it, as a browser's does
 * @returns {boolean}
 */
export function resolveReference(ref, options = /** @type {any} */ ({})) {
  return resolveTarget(ref, options) !== null
}

/**
 * Which file an internal reference resolves to — `resolveReference`'s answer
 * with its working shown, for a caller that needs to know the page a link
 * lands on (`lib/audit.js`, to look up its ids).
 *
 * `known` is tried across **every** candidate before the filesystem is asked
 * about any. Asked candidate by candidate, `/about` would resolve to `about`
 * itself on a real disk — `existsSync` is true for the folder that holds
 * `about/index.html` — and the page would never be named. For
 * `resolveReference` the order changes nothing: it only asks whether any
 * candidate exists.
 *
 * @param {string} ref the `path` `classifyReference` returned
 * @param {Object} options the same as `resolveReference`'s
 * @param {string} options.pageBuildTo
 * @param {string} options.buildDir
 * @param {boolean} [options.extensionLess]
 * @param {(file: string) => boolean} [options.exists]
 * @param {Set<string>} [options.known]
 * @param {boolean} [options.trailingSlash]
 * @param {string|null} [options.siteUrl]
 * @returns {string|null} the matched candidate, relative to the build folder
 * with forward slashes; `null` when nothing matched, or the reference climbs
 * out of a site served under a `siteUrl` path prefix
 */
export function resolveTarget(
  ref,
  {
    pageBuildTo,
    buildDir,
    extensionLess = false,
    exists = fs.existsSync,
    known = new Set(),
    trailingSlash = true,
    siteUrl = null,
  } = /** @type {any} */ ({}),
) {
  const raw = String(ref ?? '')
  if (!raw) return null
  const root = buildRoot(buildDir)
  const page = posixPath(String(pageBuildTo ?? ''))
  // Root-relative against the build folder, relative against the folder the
  // page is served from — exactly what a browser does with the same two shapes.
  const joined = raw.startsWith('/')
    ? `${root}/${raw.replace(/^\/+/, '')}`
    : `${servedFolder(page, root, trailingSlash)}/${raw}`
  const resolved = path.posix.normalize(joined)
  let rel = buildRelative(root, resolved)
  // A relative `..` above the site's root: a browser resolves the URL path
  // and stops at the origin's root, so on a site served there `../img/x` from
  // the root is `/img/x` (the fleet check, 2026-11-05: diploma-msc's landing
  // page). `requestPath` already clamps this way for host patterns. Under a
  // `siteUrl` path prefix the origin's root is above the build, so the climb
  // really leaves the site and stays broken below.
  // Resolved in URL space, from the page's served folder within the site, not
  // by stripping the filesystem result: a normalise has already let `..` walk
  // through the build folder's real parents (`../../site/img/a.png` from
  // `srv/site/public` normalised to `img/a.png`, where a browser requests
  // `/site/img/a.png`; Codex at the close, 2026-11-05).
  if (rel.startsWith('../') && !raw.startsWith('/') && !sitePrefix(siteUrl)) {
    const from = buildRelative(root, servedFolder(page, root, trailingSlash))
    if (!from.startsWith('..')) rel = urlJoin(from, raw)
  }
  // `../../x` climbs out of the build folder. Nothing above it was published,
  // so the link is broken however real the file is on this machine.
  if (rel.startsWith('..') || path.posix.isAbsolute(rel)) return null

  /** @type {string[]} */
  const candidates = []
  const directory = rel === '' || raw.endsWith('/')
  if (directory) {
    candidates.push(rel ? `${rel}/index.html` : 'index.html')
  } else {
    candidates.push(rel)
    if (!path.posix.extname(rel))
      candidates.push(
        ...(extensionLess
          ? [`${rel}/index.html`, `${rel}.html`]
          : [`${rel}.html`, `${rel}/index.html`]),
      )
  }
  // `known` before the filesystem: it is the cheap half, and on a page-heavy
  // site most references are to other pages.
  for (const candidate of candidates) if (known.has(candidate)) return candidate
  for (const candidate of candidates)
    if (exists(root ? `${root}/${candidate}` : candidate)) return candidate
  return null
}

/**
 * One page's output as the scan needs it: where it was written, and what it
 * referenced. `links` is `KissPage.links`, extracted at write time.
 *
 * @typedef {Object} LinkPage
 * @property {string} buildTo
 * @property {string[]} links
 * @property {string} [package] the learning package it belongs to, if any:
 * an LMS opens it from the package's manifest, so it is never an orphan
 */

/**
 * Resolves every internal reference in a build's own output.
 *
 * @param {Object} options
 * @param {LinkPage[]} options.pages only pages that actually wrote bytes
 * @param {string} options.buildDir the folder they were written into
 * @param {string|null} [options.siteUrl] `config.siteUrl`, for the origin test
 * @param {boolean} [options.extensionLess] `config.extensionLess`
 * @param {string[]} [options.manifestTargets] the asset manifest's **values** —
 * the names actually emitted, which under `assets.hash` are the only strings a
 * template may legitimately have written
 * @param {string[]} [options.hostServed] `config.links.hostServed` — patterns
 * for paths the host serves that no build folder holds
 * @param {string[]} [options.failedPages] where the pages that failed would
 * have been written, as `pages[].buildTo` is: a reference resolving to one is
 * counted in `toFailed`, not listed as broken
 * @param {(file: string) => boolean} [options.exists] injected for tests
 * @param {boolean} [options.trailingSlash] `config.links.trailingSlash`, so a
 * relative reference resolves against the page's served URL (a learning
 * package's pages always against their file's folder)
 * @returns {{ checked: number, hostServed: number, toFailed: number, broken: { page: string, href: string }[], orphans: string[] }}
 * `checked` counts every reference classified internal; `hostServed` the ones
 * among them that resolved to nothing in the build but match a `hostServed`
 * pattern; `broken` is sorted by page, then href; `orphans` are the HTML
 * pages no other page links to, never the home page or `404.html`, sorted
 */
export function checkLinks({
  pages = [],
  buildDir,
  siteUrl = null,
  extensionLess = false,
  manifestTargets = [],
  hostServed: patterns = [],
  failedPages = [],
  exists = fs.existsSync,
  trailingSlash = true,
}) {
  const root = buildRoot(buildDir)
  const served = hostServedMatcher(patterns)
  /** @type {Set<string>} */
  const known = new Set()
  for (const target of manifestTargets) {
    if (!target) continue
    known.add(posixPath(String(target)).replace(/^\/+/, ''))
  }
  for (const page of pages) {
    const rel = buildRelative(root, page.buildTo)
    if (rel && !rel.startsWith('..')) known.add(rel)
  }
  /** @type {Set<string>} */
  const failedKnown = new Set()
  for (const output of failedPages) {
    const rel = buildRelative(root, posixPath(String(output)))
    if (rel && !rel.startsWith('..')) failedKnown.add(rel)
  }
  let checked = 0
  let hostServed = 0
  let toFailed = 0
  /** @type {{ page: string, href: string }[]} */
  const broken = []
  // Every page another page links to, by build-relative path: what leaves the
  // rest as orphans.
  /** @type {Set<string>} */
  const linkedTo = new Set()
  for (const page of pages) {
    const self = buildRelative(root, posixPath(String(page.buildTo)))
    // An LMS opens a package's page as the file itself, wherever it unpacks
    // it: no host policy moves its folder.
    const policy = typeof page.package === 'string' ? true : trailingSlash
    for (const ref of page.links ?? []) {
      const { kind, path: target } = classifyReference(ref, { siteUrl })
      // A protocol-relative reference is another host's, unless what follows
      // the `//` names a file this build wrote: then it is this site's link
      // with a slash too many (`href="/{{link "about"}}"` writes
      // `//about.html`, since `{{link}}` already starts with one), and a
      // browser asks a host called `about.html` for it. A clean room met it
      // (2026-12-05); a real host's name never names a built file.
      // Read with one slash the way any root-relative reference is, so a
      // `siteUrl` path prefix and `extensionLess` apply to it as they would.
      const raw = browserReference(ref)
      // Every leading slash past the first, not only one: a browser on an
      // http(s) page skips them all, so `///about.html` asks a host called
      // `about.html` too (/code-review, 2026-12-05).
      const single = raw.startsWith('//')
        ? classifyReference(raw.replace(/^\/+/, '/'), { siteUrl })
        : null
      if (
        single &&
        single.kind !== 'external' &&
        single.path !== null &&
        resolveTarget(single.path, {
          pageBuildTo: page.buildTo,
          buildDir,
          extensionLess,
          exists,
          known,
          trailingSlash: policy,
          siteUrl,
        }) !== null
      ) {
        checked++
        broken.push({ page: page.buildTo, href: ref })
        continue
      }
      if (kind === 'external' || target === null) continue
      const landed = resolveTarget(target, {
        pageBuildTo: page.buildTo,
        buildDir,
        extensionLess,
        exists,
        known,
        trailingSlash: policy,
        siteUrl,
      })
      if (kind === 'outside') {
        // Outside `siteUrl`'s prefix and naming nothing this build wrote:
        // another application on the origin, not ours to check. Naming one of
        // its files, it is that file's address with the prefix forgotten,
        // and the browser gets whatever the origin's root serves there.
        if (landed === null) continue
        checked++
        if (served(requestPath(ref, page.buildTo, root, siteUrl, policy))) {
          hostServed++
          continue
        }
        broken.push({ page: page.buildTo, href: ref })
        continue
      }
      checked++
      if (landed !== null) {
        if (landed !== self) linkedTo.add(landed)
        continue
      }
      // A page that failed wrote nothing, and its own failure is already
      // reported: a link to it is not a second finding.
      if (
        failedKnown.size > 0 &&
        resolveTarget(target, {
          pageBuildTo: page.buildTo,
          buildDir,
          extensionLess,
          exists: () => false,
          known: failedKnown,
          trailingSlash: policy,
          siteUrl,
        }) !== null
      ) {
        toFailed++
        continue
      }
      // Consulted only once the build has failed to resolve it, so the count
      // is exactly what the patterns kept off the broken list — a page the
      // build did write never lands here, whatever the patterns say.
      if (served(requestPath(ref, page.buildTo, root, siteUrl, policy))) {
        hostServed++
        continue
      }
      // The href is recorded exactly as the page wrote it, not as it resolved:
      // the whole value of the finding is being able to grep the template for
      // the string that is wrong.
      broken.push({ page: page.buildTo, href: ref })
    }
  }
  broken.sort(
    (a, b) => a.page.localeCompare(b.page) || a.href.localeCompare(b.href),
  )
  // HTML pages no other page links to. Never the home page, which a reader
  // arrives at, a 404 page, which a host serves on its own, or a page in a
  // learning package, which an LMS opens from the package's manifest (all
  // three of example 13's lesson pages read as orphans before that rule). A
  // page that only links to itself is still an orphan.
  const orphans = pages
    .filter((page) => typeof page.package !== 'string')
    .map((page) => page.buildTo)
    .filter((buildTo) => {
      const rel = buildRelative(root, posixPath(String(buildTo)))
      return (
        rel.endsWith('.html') &&
        !rel.startsWith('..') &&
        rel !== 'index.html' &&
        rel !== '404.html' &&
        !linkedTo.has(rel)
      )
    })
    .sort()
  return { checked, hostServed, toFailed, broken, orphans }
}

// Stands in for the site's origin when there is no `siteUrl`: only the path
// of a resolved URL is ever read, and `.invalid` can never be a real host.
const NO_ORIGIN = 'http://kiss.invalid/'

// The path a browser requests for a reference on a page: what a `hostServed`
// pattern is written against. Resolved in URL space with WHATWG `URL`, against
// the page's own URL (the site's origin and path prefix, then the page's
// place in the build), so the browser's rules hold all at once: dot segments
// are resolved (`/v1/../gone.html` is a request for `/gone.html`), `..` above
// the root stops at the origin root, and a site deployed under a prefix
// requests paths that carry it (`https://example.com/docs/api/x` and `api/x`
// on a page at the site root are both `/docs/api/x`). Three Codex review
// findings in a row were one cause: matching a build-folder path where a
// request path was promised (2026-10-02). Percent-encoding is decoded, so a
// pattern is written the way a person reads the path. `null` for a page
// outside the build folder.
/**
 * @param {string} ref the reference exactly as the page wrote it
 * @param {string} pageBuildTo the page holding the reference
 * @param {string} root the build folder, as `buildRoot` normalised it
 * @param {string|null} siteUrl `config.siteUrl`
 * @param {boolean} [trailingSlash] the policy the page is served under: the
 * page's URL is its served path, `/blog/post` for `blog/post/index.html`
 * under false, so `../v1/a` on it is a request for `/v1/a`
 * @returns {string|null}
 */
function requestPath(ref, pageBuildTo, root, siteUrl, trailingSlash = true) {
  const rel = buildRelative(root, posixPath(String(pageBuildTo ?? '')))
  if (rel.startsWith('..') || path.posix.isAbsolute(rel)) return null
  let site
  try {
    site = new URL(siteUrl ?? NO_ORIGIN)
  } catch {
    site = new URL(NO_ORIGIN)
  }
  const prefix = site.pathname.endsWith('/')
    ? site.pathname
    : `${site.pathname}/`
  try {
    const page = new URL(
      `${prefix}${servedPathFor(rel, { trailingSlash }).slice(1)}`,
      site.origin,
    )
    const { pathname } = new URL(ref, page)
    try {
      return decodeURI(pathname)
    } catch {
      return pathname
    }
  } catch {
    return null
  }
}

/**
 * A predicate over root-relative paths for `config.links.hostServed`. A
 * pattern is the whole path, not a prefix: `**` matches across `/`, `*` within
 * one segment, and every other character is literal — the two wildcards a
 * host's own rewrite rules use, and nothing a reader has to look up.
 *
 * @param {readonly string[]} [patterns]
 * @returns {(sitePath: string|null) => boolean}
 */
export function hostServedMatcher(patterns = []) {
  const expressions = patterns.map(
    (pattern) =>
      new RegExp(
        `^${pattern
          .split('**')
          .map((part) =>
            part
              .split('*')
              .map((literal) => literal.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
              .join('[^/]*'),
          )
          .join('.*')}$`,
      ),
  )
  return (candidate) =>
    candidate !== null &&
    expressions.some((expression) => expression.test(candidate))
}
