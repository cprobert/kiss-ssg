import { servedPathFor, toAbsoluteUrl, toCanonicalPath } from './utils.js'
import { sortRules } from './redirects.js'

// A page's `aliases`, as rules, and what a rename left behind: core, not
// hosting. An alias is a core page option, and "moved without a redirect"
// fires on a site with no alias and no host (the contract plan's move 3,
// 2026-12-04, M5). The host encodings of the rules are `lib/redirects.js`'s.

/** @typedef {import('./redirects.js').RedirectRule} RedirectRule */

/**
 * The three advisory findings about what a rename left behind.
 *
 * @typedef {Object} RedirectFindings
 * @property {string[]} removed sorted **served** paths the last record had, this build does not, and no alias covers — the URLs a browser asked for (`/about.html`, `/courses/`, `/`)
 * @property {string[]} collisions sorted alias paths a live page already answers, plus any alias two pages both claim
 * @property {{ id: string, from: string, to: string }[]} moved sorted by `from`; one page, paired by `id` across the two builds, whose path changed and whose old path no alias covers — `from` and `to` are served paths, like `removed`
 */

/**
 * A page's canonical path, without the origin: `/`, `/courses/`, `/about`.
 *
 * The one join `sitemap.xml`, `llms.txt`, the feed and the `canonical` helper
 * all make — `toAbsoluteUrl(siteUrl, toCanonicalPath(rel))` — with an empty
 * `siteUrl`. `toCanonicalPath` alone is **not** enough: it only drops the last
 * segment's extension, so a directory index would come out as `/courses/index`
 * and the home page as `/index`, and both of those 404 (or 301-chain) on
 * Netlify and Cloudflare Pages. The `index` collapse and the trailing slash
 * live in `toAbsoluteUrl`. Never re-derive this arithmetic — a fourth copy that
 * disagreed would send a redirect to a URL the sitemap does not list.
 *
 * @param {string} buildTo the page's output file, as written
 * @param {string} buildDir the folder it was written into — the same naive
 * prefix slice `buildSitemapEntries` makes, so the two cannot disagree
 * @param {Object} [options]
 * @param {boolean} [options.trailingSlash] `config.links.trailingSlash`
 * @returns {string} the origin-less canonical path, always starting with `/`
 */
export function canonicalPathFor(
  buildTo,
  buildDir,
  { trailingSlash = true } = {},
) {
  const rel = String(buildTo ?? '').slice(String(buildDir ?? '').length)
  return toAbsoluteUrl('', toCanonicalPath(rel), { trailingSlash })
}

/**
 * Why an alias was refused. A fixed set, because the report carries the code
 * and the warning's wording is derived from it.
 *
 * @typedef {'whitespace'|'pattern'|'query-only'} AliasDropReason
 */

// What the warning says per reason, completing `Alias "<alias>" on <page>
// dropped: `.
const DROP_TEXT = Object.freeze({
  whitespace: 'an alias is one old path, and this one has whitespace in it',
  pattern:
    'an alias is one old path, and this one has characters a host reads as a pattern',
  'query-only':
    'an alias is a path, and this one is only a query or a fragment',
})

// The allow-list: the characters an alias may carry once its query and
// fragment are gone — unreserved (`A-Za-z0-9-._~`), a `%XX` escape, `/`, the
// sub-delimiters no host reads as pattern syntax (`$ & ' , ; =`), `:` (only
// inside a segment, checked apart), and any non-ASCII character, which a raw
// `/café` is. The alias is written unchanged into four formats — Netlify
// (`*`, `:name`), Firebase globs (`{a,b}`, `[…]`, `@(…)`, `?`), Vercel's
// path-to-regexp (`(…)`, `{…}`, `+`) — and a deny-list of the shapes seen so
// far loses to the next one a host reads. Nothing outside this set is a path
// to all four, so nothing outside it is written.
const PLAIN_ALIAS =
  /^(?:[A-Za-z0-9\-._~/$&',;=:]|%[0-9A-Fa-f]{2}|[^\p{ASCII}\p{Cc}])*$/u

/**
 * One alias as it will be written, or the reason it will not be.
 *
 * @param {unknown} alias
 * @returns {{ path: string }|{ reason: AliasDropReason }|null} `null` for an
 * empty alias, which is dropped without a word
 */
function checkAlias(alias) {
  const raw = String(alias ?? '').trim()
  if (!raw) return null
  // Both are addressed to the browser, never sent to the server, so neither can
  // be part of a redirect's source path.
  const withoutQuery = raw.replace(/[?#].*$/, '')
  if (!withoutQuery) return { reason: 'query-only' }
  // The file is space-separated columns and newline-separated rules, so an
  // alias with whitespace inside it would write more than the one line it
  // stands for — and on a fan-out the alias came from the record, which may
  // have been fetched rather than typed.
  if (/\s/.test(withoutQuery)) return { reason: 'whitespace' }
  // An alias is one old path, never a pattern. A colon inside a segment
  // (`/a:b`) is a path; at the start of one (`/:x`) Netlify and Vercel read a
  // placeholder.
  if (!PLAIN_ALIAS.test(withoutQuery) || /(^|\/):/.test(withoutQuery))
    return { reason: 'pattern' }
  // Repeated slashes collapse, leading ones included: `//old` is a
  // protocol-relative URL to a host that is not this site, and a source path
  // that reads as one is a rule that can never match.
  return { path: `/${withoutQuery}`.replace(/\/{2,}/g, '/') }
}

/**
 * One alias as it will be written: a path with a leading `/` and nothing else
 * touched. The trailing-slash form is **preserved as written**, because
 * `/old/` and `/old` are two different source paths to a host and the author
 * is the one who knows which one used to be linked.
 *
 * @param {unknown} alias
 * @returns {string|null} the normalised path, or `null` for an empty one or one
 * a host could read as anything but one old path
 */
export function normaliseAlias(alias) {
  const checked = checkAlias(alias)
  return checked && 'path' in checked ? checked.path : null
}

/**
 * The sentence a dropped alias gets, derived from its reason.
 *
 * @param {string} alias
 * @param {string} page how the build names the page (`droppedAliasPage`)
 * @param {AliasDropReason} reason
 * @returns {string}
 */
export function describeDroppedAlias(alias, page, reason) {
  return `Alias "${alias}" on ${page} dropped: ${DROP_TEXT[reason]}`
}

/**
 * How a dropped alias names its page: the view, else the output path.
 *
 * @param {{ buildTo: string, page: { options: Record<string, any> } }} entry
 * @returns {string}
 */
export function droppedAliasPage(entry) {
  return String(entry.page.options.view ?? entry.buildTo)
}

// An `aliases` option is a list, but a record that carries one old URL as a
// bare string is the obvious thing to write and costs nothing to accept.
function aliasList(value) {
  if (Array.isArray(value)) return value
  return typeof value === 'string' ? [value] : []
}

/**
 * Every alias the site declares, as rules, sorted and deduplicated.
 *
 * A `generate: false` page is skipped: there is no file at its canonical path,
 * so a rule pointing at it would redirect one 404 to another. That is the same
 * filter `sitemap.xml`, `llms.txt` and the feed apply, for the same reason.
 *
 * Two pages that claim the **same** `from` are left as two rules rather than
 * silently reduced to one — the file says what the site declared — and the
 * clash is reported by `redirectFindings` as a collision of its own.
 *
 * @param {{ buildTo: string, page: { options: Record<string, any> } }[]} stack
 * @param {Object} [context]
 * @param {string} [context.buildDir] the folder the pages were written into
 * @param {boolean} [context.trailingSlash] `config.links.trailingSlash`: keep a directory index's trailing `/` in the emitted URL
 * @param {(alias: string, entry: any, reason: AliasDropReason) => void} [context.onDrop] called for each non-empty alias `normaliseAlias` refused, with why
 * @returns {RedirectRule[]} sorted by `from`, then `to`
 */
export function collectAliases(
  stack = [],
  { buildDir = '', trailingSlash = true, onDrop = undefined } = {},
) {
  /** @type {RedirectRule[]} */
  const rules = []
  const seen = new Set()
  for (const entry of stack) {
    const options = entry?.page?.options
    if (!options || options.generate === false) continue
    const aliases = aliasList(options.aliases)
    if (aliases.length === 0) continue
    const to = canonicalPathFor(entry.buildTo, buildDir, { trailingSlash })
    for (const alias of aliases) {
      const checked = checkAlias(alias)
      if (!checked) continue
      if ('reason' in checked) {
        onDrop?.(String(alias), entry, checked.reason)
        continue
      }
      const from = checked.path
      // One page listing the same alias twice is one rule; two pages claiming
      // one alias are two rules and a collision, which is a different thing.
      const key = `${from}\t${to}`
      if (seen.has(key)) continue
      seen.add(key)
      rules.push({ from, to })
    }
  }
  return sortRules(rules)
}

/**
 * Whether an alias already answers for an old path.
 *
 * The alias is matched **in canonical form**: the old file's build-relative
 * path is reduced by the same `toAbsoluteUrl('', toCanonicalPath(rel))` join
 * every other URL here goes through, because that is the form `collectAliases`
 * writes a rule's target in and the form an author writes the source in
 * (`/old-post`, not `/old-post.html`). An alias spelled as the file
 * (`/old-post.html`) therefore does **not** cover it — it is a different source
 * path to the host, and saying it covered the loss would be a lie about what
 * the `_redirects` file does.
 *
 * One predicate, called from both loops below, so `removed` and `moved` can
 * never disagree about the same page: two findings for one event, or a page
 * that slips between them.
 *
 * It takes the **file** path. An alias covers it in either the canonical or the
 * served spelling, so the alias a notice recommends always silences the finding
 * that recommended it.
 *
 * @param {string} rel the old page's build-relative path (`/old-post.html`)
 * @param {Set<string>} fromSet every `from` this build's rules declare
 * @returns {boolean}
 */
export function coveredByAlias(rel, fromSet, { trailingSlash = true } = {}) {
  // Either form covers: the canonical one (`/about`), which is how the sitemap
  // and `{{canonical}}` name the page, and the served one (`/about.html`,
  // `/old/`), which is the URL the finding itself reports and the notice tells
  // the operator to paste into `aliases`. A finding that stayed lit after the
  // operator did exactly what it said would teach them to ignore it.
  return (
    fromSet.has(toAbsoluteUrl('', toCanonicalPath(rel), { trailingSlash })) ||
    fromSet.has(servedPathFor(rel, { trailingSlash }))
  )
}

// An id is a pairing key only when it is a non-empty string on *both* sides.
// `null` means two different things — a page that claims no identity (an inline
// template, a `generate: false` page, a default id two pages arrived at and
// `Kiss` withdrew from both) — and a record written before ids existed has no
// key at all. Pairing nulls would pair every idless page with every other and
// report a site's whole stack as moved.
function pairingId(page) {
  const id = page?.id
  return typeof id === 'string' && id !== '' ? id : null
}

// Build-relative, both sides, and that is the whole point: `buildTo` is
// `${config.folders.build}/${pageURL}` verbatim, so the *same* site recorded
// from `examples/` (`../public/9-migrated/index.html`) and checked from the
// repo root (`public/9-migrated/index.html`) shares not one string. Comparing
// the raw paths would report every page of an untouched site as removed the
// first time somebody ran the check from a different folder.
function buildRelative(buildTo, buildDir) {
  const path = String(buildTo ?? '')
  const dir = String(buildDir ?? '')
  const rel = path.startsWith(dir) ? path.slice(dir.length) : path
  return rel.startsWith('/') ? rel : `/${rel}`
}

/**
 * What a rename left behind, and what an alias is about to be ignored for.
 *
 * `moved` is the pages the last record wrote at one path and this build writes
 * at another — paired **by id**, so a page that kept its identity and changed
 * its address is reported as the one event it is, with the fix (`aliases`) to
 * hand. `removed` is the pages the last record wrote that this build does not,
 * minus any whose canonical path an alias now covers and minus any whose id
 * paired: a page that vanished with no redirect. `collisions` is the aliases a
 * live page already answers — on both Netlify and Cloudflare Pages a non-forced
 * rule is **silently skipped** when a real file exists at its source, so such a
 * rule does nothing at all — plus any `from` two pages both claim, where only
 * the first line can ever win.
 *
 * All three are advisory: nothing here moves `ok` or an exit code.
 *
 * @param {Object} context
 * @param {RedirectRule[]} [context.rules] this build's rules, from `collectAliases`
 * @param {{ buildTo: string, id?: string|null }[]} [context.currentPages] the pages this build writes, with their identities
 * @param {{ buildDir?: string, ids?: string, pages?: { buildTo?: string, hash?: string|null, id?: string|null }[] }|null} [context.previousPages]
 * the last record — its own `buildDir` and `pages[]`. `null`, or anything
 * unreadable, means there is no baseline and `removed` and `moved` are empty;
 * a record written before ids existed carries none, and degrades to the path
 * comparison alone
 * @param {string} [context.buildDir] this build's folder
 * @param {boolean} [context.trailingSlash] `config.links.trailingSlash`, so a
 * finding names the URL this site actually serves
 * @param {'view'|'path'} [context.ids] `config.ids`: `moved` pairs by id only
 * when the record's `ids` (absent: `'view'`) is the same
 * @returns {RedirectFindings}
 */
export function redirectFindings({
  rules = [],
  currentPages = [],
  previousPages = null,
  buildDir = '',
  trailingSlash = true,
  ids = 'view',
} = {}) {
  // Ids pair only within one convention. Across a switch of `config.ids` the
  // same string can name a different page (`index` was `landing.hbs` at
  // `home.html`, and is now the home page), and pairing it would report a
  // move of two pages that are both live. A record from before the field is
  // a `'view'` record. The path comparison (`removed`) runs either way.
  const pairById = (previousPages?.ids ?? 'view') === ids
  const froms = rules.map((rule) => rule.from)
  const fromSet = new Set(froms)
  const duplicates = froms.filter(
    (from, index) => froms.indexOf(from) !== index,
  )

  // A live page answers two paths: the one a host serves it at, and the file
  // itself. `/about` and `/about.html` are both real, and an alias equal to
  // either of them is a rule the host will skip.
  const live = new Set()
  const currentRelative = new Set()
  /** @type {Map<string, string>} */
  const currentById = new Map()
  for (const page of currentPages) {
    const rel = buildRelative(page?.buildTo, buildDir)
    currentRelative.add(rel)
    live.add(rel)
    live.add(canonicalPathFor(page?.buildTo, buildDir, { trailingSlash }))
    const id = pairingId(page)
    // An explicit id is unique by construction (`preparePage` fails the
    // build on a second claim), so the first entry is the only entry; taking
    // the first rather than the last keeps the answer registration-ordered if
    // a hand-built stack ever breaks that.
    if (id && !currentById.has(id)) currentById.set(id, rel)
  }

  const collisions = new Set(duplicates)
  for (const from of froms) if (live.has(from)) collisions.add(from)

  const previousDir = previousPages?.buildDir ?? ''
  // A record is only ever written by a build that passed, so a `null` hash
  // there is a `generate: false` page: nothing was ever published at that path,
  // and nothing was therefore lost.
  const previous = (previousPages?.pages ?? []).filter(
    (page) => typeof page?.buildTo === 'string' && page.hash !== null,
  )

  // Moved first, because it is the finding that knows most: a page it pairs is
  // accounted for, whether it moved, stayed put or is covered by an alias, and
  // the removal loop below must not report the same event a second time.
  /** @type {{ id: string, from: string, to: string }[]} */
  const moved = []
  const paired = new Set()
  for (const page of previous) {
    const id = pairById ? pairingId(page) : null
    if (!id) continue
    const to = currentById.get(id)
    if (to === undefined) continue
    const from = buildRelative(page.buildTo, previousDir)
    paired.add(from)
    if (from === to) continue
    if (coveredByAlias(from, fromSet, { trailingSlash })) continue
    // Reported as the URLs a browser asked for, not as the files: `/blog/x/`
    // rather than `/blog/x/index.html`. A finding names an address a reader
    // holds a link to, and `aliases` — the fix — are addresses too, so naming
    // the file would be advice nobody can act on. The comparison above stays on
    // the file paths, where it belongs.
    moved.push({
      id,
      from: servedPathFor(from, { trailingSlash }),
      to: servedPathFor(to, { trailingSlash }),
    })
  }

  const removed = []
  for (const page of previous) {
    const rel = buildRelative(page.buildTo, previousDir)
    if (currentRelative.has(rel)) continue
    // The page is still in the site under the same id: it moved, or an alias
    // already covers the move. Either way it is not a page that vanished.
    if (paired.has(rel)) continue
    if (coveredByAlias(rel, fromSet, { trailingSlash })) continue
    // Served, for the reason `moved` is: this is a URL, not a file.
    removed.push(servedPathFor(rel, { trailingSlash }))
  }

  return {
    removed: [...new Set(removed)].sort(),
    collisions: [...collisions].sort(),
    // Sorted by `from` — the path a reader is looking for, and the one the
    // notice and the summary line lead with — then by `id`, so two moves out of
    // one old path (which only a hand-built record can produce) are still
    // ordered.
    moved: moved.sort(
      (a, b) => a.from.localeCompare(b.from) || a.id.localeCompare(b.id),
    ),
  }
}
