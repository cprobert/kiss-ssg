import path from 'node:path'

// The build's verdict as data. `complete()` reports a failed build to a person
// as an AggregateError; this is the same build reported to a script — every
// value JSON-safe, so it survives `JSON.stringify`, a file and a pipe. Pure:
// every input is passed in, nothing here reads or writes anything.

/**
 * One page the build queued.
 *
 * @typedef {Object} BuildPage
 * @property {string} view the `.hbs` filename — an inline template is elided to its first line
 * @property {string|null} buildTo the file it writes, against the real build folder
 * @property {boolean} ok `false` when a failure names this output path
 * @property {string|null} hash sha1 of the bytes written, or `null` when nothing was
 * @property {string|null} id the page's identity, what `{{link "<id>"}}` resolves — `null` for an inline template, a `generate: false` page, and a default id two pages arrived at (which no page claims)
 * @property {string|null} canonical the URL the page named as its canonical, when it named one elsewhere — such a page is absent from `sitemap.xml`, `llms.txt` and the feed; `null` when `{{canonical}}` is derived from the page's own URL
 * @property {string|null} markdown the Markdown copy the page wrote beside itself (`config.markdownCopies`), against the real build folder; `null` when it wrote none
 * @property {boolean} skipped `true` for a page registered with `generate: false`, which is `ok` and has no `hash` on purpose (2.17.1; absent from an older record)
 */

/**
 * One file `.copyAssets()` put in the build, as the asset manifest records it.
 *
 * @typedef {Object} BuildAsset
 * @property {string} source the build-relative path a template asks for (`css/site.css`)
 * @property {string} target the file that is actually there (`css/site.a1b2c3d4.css`)
 */

/**
 * One thing that failed to build. The same entry as {@link BuildFailure} with
 * the `Error` reduced to its message — the object itself stays on the
 * `AggregateError` `complete()` rejects with, so this stays serialisable.
 *
/**
 * What the build told crawlers. An object rather than a path, unlike `sitemap`,
 * `llms` and `feed`, for one reason: `disallowAll` is a fact that removes the
 * site from search and a path cannot say it. Carried here so a `kiss-ssg
 * check` diff shows a staging crawl policy reaching production.
 *
 * @typedef {Object} BuildRobots
 * @property {string} file the `robots.txt` written, against the real build folder
 * @property {number} agents how many `User-agent:` blocks it carries
 * @property {boolean} disallowAll whether every crawler (`*`), or a search engine's own crawler, is disallowed the whole site
 * @property {string[]} [blocked] every named agent disallowed the whole site, in file order (2.8.6; absent from an older record)
 * @property {string[]} sitemaps the absolute sitemap URLs it advertises
 */

/**
 * @typedef {Object} BuildReportFailure
 * @property {string} view
 * @property {string|null} buildTo `null` when the failure happened before the page had an output path
 * @property {string} message
 */

/**
 * One `config.assets.pipeline` step this build ran, as the report carries it:
 * the step's `Error` is left behind on the failure entry that names it.
 *
 * @typedef {Object} BuildPipelineStep
 * @property {string} name the step's `name`, or the first word of its `run`
 * @property {boolean} ok the command exited 0
 * @property {number} duration ms the command took
 */

/**
 * What this build did about the site's knowledge base, as the report carries
 * it: where that knowledge base lives, whether this build actually wrote it
 * (only a passing `KISS_AIKB` record does), the four note findings, and the
 * subjects those findings are about.
 *
 * @typedef {Object} BuildAikb
 * @property {string} folder the AIKB folder, as configured
 * @property {boolean} written `false` under check mode, and when a write failed
 * @property {{ missing: string[], dead: string[], stale: string[], dangling: string[] }} notes all four sorted; `missing`, `dead` and `stale` are note paths, `dangling` is `<note path>: <token>`
 * @property {import('./aikb.js').SiteMapSubject[]} subjects `{ kind, id, note, hash }` per subject of *this* build — the hash to stamp a note with, which `site-map.json` cannot yet carry because it still describes the last record
 */

/**
 * One internal reference in a written page that resolves to nothing: no file
 * under the build folder, no page the build queued, no asset the manifest
 * emitted.
 *
 * @typedef {Object} BuildBrokenLink
 * @property {string} page the page holding the reference, against the real build folder
 * @property {string} href the reference exactly as the page wrote it
 */

/**
 * What the broken-internal-link scan found. `null` on the report when no scan
 * ran — a dev build, a watch rebuild (a scoped re-render has not rewritten
 * every page) or `config.links.check: false`.
 *
 * @typedef {Object} BuildLinks
 * @property {number} checked internal references resolved
 * @property {number} hostServed of those, the ones no build file answers but a `config.links.hostServed` pattern does
 * @property {BuildBrokenLink[]} broken sorted by page, then href
 * @property {string[]} orphans HTML pages no other page links to (never the home page, `404.html` or a page in a learning package), sorted
 */

/**
 * What the build did about page `aliases`: the redirects file it wrote, and the
 * two advisory findings about what a rename left behind. `null` on the report
 * when no page has an alias and neither finding fired.
 *
 * @typedef {Object} BuildRedirects
 * @property {string|null} file the **first** host redirects file written, in `formats` order, against the real build folder; `null` when no page has an alias and when no host format ran. With more than one format this names one of several — `files` is the complete list and the authoritative one
 * @property {{ from: string, to: string }[]} rules the resolved redirects, sorted — the host-neutral list every format is rendered from
 * @property {string|null} json the `redirects.json` IR written, against the real build folder, or `null` when none was
 * @property {string[]} formats the host formats that ran, in order — built-in names, and `'custom'` for each writer function; `[]` when only the IR was written
 * @property {string[]} files every redirects file this build wrote, against the real build folder
 * @property {number} aliases alias paths written into that file
 * @property {string[]} removed sorted; pages in the last record that this build does not build and no alias covers
 * @property {string[]} collisions sorted; aliases equal to a path this build actually writes
 * @property {{ id: string, from: string, to: string }[]} moved sorted by `from`; pages the last record and this build share an `id` with, whose path changed and whose old path no alias covers
 * @property {{ alias: string, page: string, reason: 'whitespace'|'pattern'|'query-only' }[]} dropped aliases refused, in the order the pages declare them: `page` is the view (else the output path) the build's warning names, `reason` one of `whitespace`, `pattern` (a character a host reads as pattern syntax) or `query-only` (nothing but a query or fragment); `[]` when none
 */

/**
 * One launch-readiness finding, as the report carries it.
 *
 * @typedef {Object} BuildAuditFinding
 * @property {import('./audit.js').CheckId} check which check fired — one of `CHECKS` in `lib/audit.js`
 * @property {string|null} page the page or walked file it is about, against the real build folder; `null` for a finding about the whole site
 * @property {string|null} detail the value that tripped the check, when one helps find it
 */

/**
 * What the launch-readiness audit found. Advisory: it never touches `ok`,
 * `failures` or the exit code. `null` on the report when no audit ran — a dev
 * build, `config.audit.check: false`, and a build with any failure, whose
 * missing pages would make every site-level finding a false one.
 *
 * @typedef {Object} BuildAudit
 * @property {number} checked HTML pages audited
 * @property {import('./audit.js').CheckId[]} ignored `config.audit.ignore`, sorted — checks turned off, so a clean audit is not read as a clean site
 * @property {import('./audit.js').CheckId[]} skipped checks not run because the build does not own its folder (`cleanBuild: false`), in `CHECKS` order
 * @property {BuildAuditFinding[]} findings sorted by check, then page, then detail
 */

/**
 * What `.report()` returns and `KISS_REPORT` writes: one settled build, in a
 * shape a script can act on without parsing log output.
 *
 * @typedef {Object} BuildReport
 * @property {boolean} ok nothing failed
 * @property {'build'|'check'} mode `'check'` when the build was staged and discarded rather than published
 * @property {string} buildDir the folder the site was built for — never the staging sibling
 * @property {number} duration ms from `new Kiss()` to the settled build
 * @property {BuildPage[]} pages every queued page, in registration order
 * @property {BuildReportFailure[]} failures
 * @property {BuildAsset[]} assets
 * @property {string|null} sitemap the `sitemap.xml` written, or `null` if none was
 * @property {BuildPipelineStep[]} pipeline every `config.assets.pipeline` step, in order; empty when there are none
 * @property {string|null} llms the `llms.txt` written, or `null` if none was
 * @property {BuildAikb|null} aikb the site's knowledge base, or `null` when there is none to report on
 * @property {BuildLinks|null} links the broken-internal-link scan, or `null` when this build ran none
 * @property {BuildRedirects|null} redirects the redirects file and the two rename findings, or `null` when there is nothing to say
 * @property {string|null} feed the feed file written, or `null` if none was
 * @property {BuildRobots|null} robots what `.robots()` wrote, or `null` when it was never called
 * @property {{collisions: import('./output-registry.js').OutputCollision[]}} outputs advisory output collisions between active producers
 * @property {BuildAudit|null} audit the launch-readiness audit, or `null` when this build ran none
 * @property {BuildPackage[]|null} packages the learning packages written, one per package and format, sorted by id then format; `null` when no page is in a package, packaging is off, the build failed, and in a dev build
 * @property {BuildThirdParty|null} thirdParty the origins other than the site's own that the written pages fetch from; `null` when the build failed or wrote no HTML page
 * @property {import('./consent.js').BuildConsent|null} consent the consent manager's record: the version, the banner hash each page carries, the categories and the services; `null` without `config.consent` and when the build failed
 * @property {BuildCacheHeaders|null} cacheHeaders the cache-header files written for the hashed files; `null` when nothing was written: no hashed file, a dev build, or a failed build
 * @property {BuildImages|null} images what `{{image}}` asked for and how it was served; `null` when no page rendered one, in a dev build, and when the build failed
 * @property {'view'|'path'} ids `config.ids`: what the pages' default ids were derived from
 */

/**
 * The image variants of one build (`lib/image-encode.js`).
 *
 * @typedef {Object} BuildImages
 * @property {number} requested variants the pages asked for
 * @property {number} encoded misses: variants not in the encode cache, encoded by this build (and written to the cache)
 * @property {number} cached hits, copied from the cache
 * @property {string|null} cache `assets.images.cache` as configured, or `null` when there is none
 */

/**
 * What the build wrote so a host caches its hashed files for a year.
 *
 * @typedef {Object} BuildCacheHeaders
 * @property {import('./cache-headers.js').CacheHeaderRule[]} rules one per hashed file, by exact path: the list `cache-headers.json` carries
 * @property {string[]} files every path written, `cache-headers.json` first
 * @property {string[]} formats the formats that ran, `'custom'` for a function
 * @property {boolean} unset hashed files exist and neither `host` nor `cacheHeaders.format` chose a host file
 * @property {boolean} merged kiss's block was appended to a `_headers` the site keeps in its assets
 */

/**
 * What the written pages fetch from other origins: the privacy review's
 * inventory, read from static markup only — an iframe a script injects, and a
 * font a stylesheet `@import`s, are not in it, so an empty list proves nothing.
 *
 * @typedef {Object} BuildThirdParty
 * @property {string|null} siteUrl the `siteUrl` first-party was decided against; `null` when it is unset or local, and then every absolute origin is listed
 * @property {{ page: string, origins: { origin: string, kinds: string[] }[] }[]} pages the pages that fetch from one, against the real build folder, sorted; a page that fetches from none is not listed
 * @property {string[]} origins every third-party origin, distinct and sorted
 */

/**
 * One learning package written in one format (`lib/packages.js`).
 *
 * @typedef {Object} BuildPackage
 * @property {string} id the package's id
 * @property {'imscp'|'scorm12'} format
 * @property {string} file the zip, against the real build folder
 * @property {string} title its title in the table of contents
 * @property {string} hash sha1 of the zip, which depends only on the files in it: two builds give one hash exactly when the package is the same
 * @property {string[]} pages the member pages, in table-of-contents order, against the real build folder
 * @property {number} files the entries in the zip, `imsmanifest.xml` included
 * @property {number} bytes the zip's size, for an LMS's upload limit
 * @property {{page: string, href: string, reason: string}[]} outside the references the package cannot carry, sorted by page then href; `page` against the real build folder
 */

// A staged build writes into `<build>.kiss-staging-<pid>-<random>`, which is an
// implementation detail of `cleanBuild: 'atomic'` and of check mode — and in a
// check it is a folder that no longer exists by the time anyone reads the
// report. Every path in the report is named against the folder the site asked
// for. (`toReportedPath` does the same for the failure message; here it is
// somewhere a test can reach it.)
//
// Exported for `lib/aikb.js`, which reports the same paths against the same
// folder: two artefacts of one build that disagreed about where a page went
// would be worse than either of them missing.
/**
 * @param {string|null|undefined} target
 * @param {string} buildDir
 * @param {string|null} [stagingDir]
 * @returns {string|null}
 */
export function reportedPath(target, buildDir, stagingDir) {
  if (!stagingDir || typeof target !== 'string') return target ?? null
  // Compared by where the paths point, never by their text. One path reaches
  // here in many spellings: joined with `/` or with `path.join` (which drops a
  // leading `./` and, on Windows, writes `\`), or made absolute. A text prefix
  // test caught some of them and missed the rest: the 2026-11-05 fix took `\`
  // and still missed `folders.build: './docs'`, whose staging folder is
  // `./docs.kiss-staging-…` while `path.join` writes `docs.kiss-staging-…\x`,
  // so a1k9training's `last-build.json` changed on every `aikb` run (2.13.3).
  const rel = path.relative(path.resolve(stagingDir), path.resolve(target))
  if (rel === '') return buildDir
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel))
    return target
  return `${buildDir}/${rel.split(path.sep).join('/')}`
}

// A page registered with an inline template string has that whole string as its
// `view`, so a report would otherwise carry a page of markup per such page. The
// report is read in a terminal and by an agent paying for every token, so a view
// that is plainly not a filename is elided. Generous enough to keep a `.pages()`
// item label whole (`<view> [item N: <slug>]`), which is the one handle an
// operator has on a failed fan-out record.
// Exported alongside `reportedPath`, for the same reason: the site map lists
// the same pages and must elide the same views.
const VIEW_MAX = 120
/**
 * @param {string} view
 * @returns {string}
 */
export function reportedView(view) {
  if (typeof view !== 'string') return view
  const firstLine = view.split('\n', 1)[0]
  return firstLine === view && view.length <= VIEW_MAX
    ? view
    : `${firstLine.slice(0, VIEW_MAX)}…`
}

/**
 * Assembles the report for one settled build. Key order is fixed: the report is
 * read as text as often as it is read as data.
 *
 * @param {Object} input
 * @param {{ view: string, buildTo: string|null, id?: string|null, page?: { hash?: string|null, markdown?: string|null, options?: any } }[]} [input.stack] the prepared pages
 * @param {import('./kiss.js').BuildFailure[]} [input.failures]
 * @param {{ toObject: () => Record<string, string> }|null} [input.manifest] the instance's asset manifest
 * @param {string} input.buildDir the real build folder
 * @param {string|null} [input.stagingDir] the staging sibling every path is reported against, if there is one
 * @param {'build'|'check'} [input.mode]
 * @param {number} [input.startedAt] `Date.now()` at construction
 * @param {number} [input.finishedAt] when the build settled. Defaults to now,
 * which is right for the settle itself and wrong for anything that re-derives
 * the report afterwards: `refreshReport(state)` re-runs this when a watch
 * asset copy or a helpers reload changes the verdict, and without a fixed end
 * the duration would grow with the idle time of the session. Measured: a
 * seven-millisecond build reported as 1226ms after a 1.2s pause.
 * @param {string|null} [input.sitemap] the sitemap written by this build
 * @param {import('./pipeline.js').PipelineResult[]} [input.pipeline] what the asset pipeline's steps did
 * @param {string|null} [input.llms] the llms.txt written by this build
 * @param {BuildAikb|null} [input.aikb] the site's knowledge base, `null` when there is none to report on
 * @param {BuildLinks|null} [input.links] what the broken-internal-link scan found, `null` when none ran
 * @param {BuildRedirects|null} [input.redirects] what the build did about page `aliases`, `null` when there is nothing to say
 * @param {BuildRobots|null} [input.robots] what `.robots()` wrote, `null` when it was never called
 * @param {string|null} [input.feed] the feed file written by this build
 * @param {{collisions: import('./output-registry.js').OutputCollision[]}} [input.outputs]
 * @param {BuildAudit|null} [input.audit] what the launch-readiness audit found, `null` when none ran
 * @param {import('./packages.js').PackageResult[]|null} [input.packages] the learning packages written, as written
 * @param {import('./audit.js').ThirdPartyOrigins|null} [input.thirdParty] the third-party origins, with each page where it was written
 * @param {import('./consent.js').BuildConsent|null} [input.consent] the consent record, with each page where it was written
 * @param {BuildCacheHeaders|null} [input.cacheHeaders] the cache-header files, as written
 * @param {BuildImages|null} [input.images] what the image encode did
 * @param {'view'|'path'} [input.ids] `config.ids`
 * @returns {BuildReport}
 */
export function buildReport({
  stack = [],
  failures = [],
  manifest = null,
  buildDir,
  stagingDir = null,
  mode = 'build',
  startedAt = Date.now(),
  finishedAt = null,
  sitemap = null,
  pipeline = [],
  llms = null,
  aikb = null,
  links = null,
  redirects = null,
  robots = null,
  feed = null,
  outputs = { collisions: [] },
  audit = null,
  packages = null,
  thirdParty = null,
  consent = null,
  cacheHeaders = null,
  images = null,
  ids = 'view',
}) {
  const resolvedBuild = path.resolve(buildDir).replaceAll('\\', '/')
  // A staged path in any spelling (reportedPath resolves the staging folder
  // itself), then an absolute path under the build folder, both written as
  // the build folder spells them. A relative path that was never staged is
  // left as written: mapping it too turned `docs/x.html` into
  // `./docs/x.html`, and every page would have moved against a site's last
  // record (fourth review, 2026-11-08).
  const real = (target) => {
    const unstaged = reportedPath(target, buildDir, stagingDir)
    return typeof unstaged === 'string' && path.isAbsolute(unstaged)
      ? reportedPath(unstaged, buildDir, resolvedBuild)
      : unstaged
  }
  const failedPaths = new Set(
    failures.map((failure) => real(failure.buildTo)).filter(Boolean),
  )
  return {
    ok: failures.length === 0,
    mode,
    buildDir,
    duration: Math.max(0, (finishedAt ?? Date.now()) - startedAt),
    pages: stack.map((entry) => {
      const buildTo = real(entry.buildTo)
      return {
        view: reportedView(entry.view),
        buildTo,
        ok: !failedPaths.has(buildTo),
        // Appended after `ok` for the reason `pipeline` and `llms` were
        // appended to the report itself: a consumer diffing two reports should
        // see one new key, not a reshuffle of the three that were there. Read
        // off the `KissPage` the stack entry carries, so it is whatever that
        // page last wrote — `null` for a page that failed, one that was never
        // rendered, and one registered with `generate: false`.
        hash: entry.page?.hash ?? null,
        // Appended after `hash` for the same reason `hash` was appended after
        // `ok`: one new key per version, never a reshuffle. Read off the stack
        // entry, where identity lives — `null` for a page that claims none, and
        // for a default id withdrawn because two pages arrived at it.
        id: entry.id ?? null,
        // Appended after `id`, same rule. Read off the page's options: the
        // value `preparePage` validated and the four readers acted on.
        canonical: entry.page?.options?.canonical ?? null,
        // Appended after `canonical`, same rule. The Markdown copy the page
        // last wrote beside itself — `null` when it wrote none, which is also
        // every page `hash` is `null` for.
        markdown: real(entry.page?.markdown ?? null),
        // Appended after `markdown`, same rule. `true` for a page registered
        // with `generate: false`, the one page that is `ok` with no `hash` on
        // purpose; `diffReports` counts it unchanged when both sides skip it.
        skipped: entry.page?.options?.generate === false,
      }
    }),
    failures: failures.map((failure) => ({
      view: reportedView(failure.view),
      buildTo: real(failure.buildTo),
      // The Error itself stays on the AggregateError: a report that carries one
      // does not survive JSON.stringify (an Error serialises to `{}`).
      message: failure.error?.message ?? String(failure.error),
    })),
    assets: manifest
      ? Object.entries(manifest.toObject()).map(([source, target]) => ({
          source,
          target,
        }))
      : [],
    sitemap: real(sitemap),
    // Appended rather than slotted in beside `assets`, so a consumer diffing
    // two reports sees one new key and not a reshuffle of the eight that were
    // already there. The step's `error` is dropped: its message is already in
    // `failures`, under `<pipeline: name>`.
    pipeline: pipeline.map(({ name, ok, duration }) => ({
      name,
      ok,
      duration,
    })),
    // Appended for the same reason `pipeline` was: a consumer diffing two
    // reports should see one new key, not a reshuffle of the nine already
    // there.
    llms: real(llms),
    // Appended rather than slotted in beside `assets`, and for the same reason.
    // Not passed through `real()`: the AIKB folder is source-side and
    // committed, so it is never staged and its paths are already the ones a
    // person would type.
    aikb,
    // The last three, appended in this fixed order for the reason every key
    // before them was appended: a consumer diffing two reports should see new
    // keys at the end, not a reshuffle of the eleven already there. Each is
    // `null` until the build actually did that piece of work — no scan ran, no
    // page has an alias, no feed was asked for — which is not the same as
    // "it did it and found nothing" (`{ checked: 0, broken: [] }`).
    links: links && {
      checked: links.checked,
      hostServed: links.hostServed,
      // Mapped here rather than where the scan ran, for the reason `sitemap`
      // and `llms` are: the pages were read back out of the staging folder, and
      // under check mode that folder is gone by the time anyone reads this.
      broken: links.broken.map(({ page, href }) => ({
        page: real(page),
        href,
      })),
      // Last, so a consumer diffing two reports sees a new key at the end.
      orphans: (links.orphans ?? []).map(real),
    },
    redirects: redirects && {
      // The written file is recorded as the path it was written to — a staging
      // path under `'atomic'` and under check — and mapped here, like `sitemap`
      // and `llms`. `removed` and `collisions` are derived from build-relative
      // paths and carry no staging prefix to map.
      file: real(redirects.file),
      aliases: redirects.aliases,
      removed: redirects.removed,
      collisions: redirects.collisions,
      // Appended after `collisions` for the reason every key here is appended:
      // a consumer diffing two records should see one new key at the end. Not
      // mapped either — `from` and `to` are build-relative on both sides.
      moved: redirects.moved ?? [],
      // The three keys the format block adds, appended in turn for the same
      // reason. `rules` is the resolved list the host files are rendered from
      // — the portable fact, handed over so a site on a host kiss does not
      // encode can write its own redirects from `kiss.report()` rather than by
      // parsing a file. `json` and `files` are paths and so are mapped;
      // `rules` holds URL paths, which carry no staging prefix.
      rules: redirects.rules ?? [],
      json: real(redirects.json ?? null),
      formats: redirects.formats ?? [],
      files: (redirects.files ?? []).map((path) => real(path)),
      // Appended last, like every key here. Names the page as the warning does
      // (its view, else its output path), so `page` is mapped like a path.
      dropped: (redirects.dropped ?? []).map((entry) => ({
        ...entry,
        page: real(entry.page),
      })),
    },
    feed: real(feed),
    // Appended after `feed`, the same rule every key here follows. `file` is
    // mapped out of staging like every other written path; `sitemaps` are
    // absolute URLs and carry no staging prefix.
    robots: robots && { ...robots, file: real(robots.file) },
    outputs: {
      collisions: outputs.collisions.map((collision) => ({
        ...collision,
        file: real(collision.file),
      })),
    },
    // Appended after `outputs`, the rule every key here follows. `page` is a
    // path the audit found where the pages were written — staging, under
    // `'atomic'` and under check — so it is mapped like every other one;
    // `detail` is a value out of a template, never a path to map.
    audit: audit && {
      checked: audit.checked,
      ignored: audit.ignored,
      skipped: audit.skipped,
      findings: audit.findings.map(({ check, page, detail }) => ({
        check,
        page: real(page),
        detail,
      })),
    },
    // Appended after `audit`, the rule every key here follows. Every path is
    // one the writer wrote or read where the build wrote — staging under
    // `'atomic'` and check — so each is mapped like every other.
    packages:
      packages &&
      packages.map((p) => ({
        id: p.id,
        format: p.format,
        file: real(p.file),
        title: p.title,
        hash: p.hash,
        pages: p.pages.map((page) => real(page)),
        files: p.files,
        bytes: p.bytes,
        outside: p.outside.map(({ page, href, reason }) => ({
          page: real(page),
          href,
          reason,
        })),
      })),
    // Appended after `packages`, the rule every key here follows. A fact, not
    // a finding, so `audit.check: false` does not turn it off — but `null` on
    // a failed build, as the audit is: a page that failed fetched nothing on
    // record, and a partial inventory reads as a complete one. Each `page` is
    // mapped out of staging like every other path; origins are URLs.
    thirdParty:
      thirdParty && failures.length === 0
        ? {
            siteUrl: thirdParty.siteUrl,
            pages: thirdParty.pages.map(({ page, origins }) => ({
              page: real(page),
              origins: origins.map(({ origin, kinds, services }) =>
                services
                  ? { origin, kinds: [...kinds], services: [...services] }
                  : { origin, kinds: [...kinds] },
              ),
            })),
            origins: [...thirdParty.origins],
          }
        : null,
    // Appended after `thirdParty`. No timestamp, so `last-build.json` stays
    // byte-identical across identical builds: the time a banner version was
    // first shown is the commit time of the `kiss-ssg aikb` record that first
    // holds its hash. Every page mapped out of staging; sorted after the
    // mapping, which can reorder them.
    consent:
      consent && failures.length === 0
        ? {
            ...consent,
            banners: consent.banners.map(({ hash, pages }) => ({
              hash,
              pages: pages.map(real).sort(),
            })),
            categories: consent.categories.map((c) => ({ ...c })),
            services: consent.services.map((s) => ({
              ...s,
              origins: [...s.origins],
              cookies: [...s.cookies],
            })),
            pagesWithoutHead: consent.pagesWithoutHead.map(real).sort(),
          }
        : null,
    // Appended after `consent`. The files are mapped out of staging like every
    // other written path; `rules` holds URL paths, which carry no staging
    // prefix.
    cacheHeaders:
      cacheHeaders && failures.length === 0
        ? {
            rules: cacheHeaders.rules.map((rule) => ({
              ...rule,
              headers: { ...rule.headers },
            })),
            files: cacheHeaders.files.map(real),
            formats: [...cacheHeaders.formats],
            unset: cacheHeaders.unset,
            merged: cacheHeaders.merged,
          }
        : null,
    // Appended after `cacheHeaders`, last of all. Counts only, so a site's
    // `last-build.json` does not grow by a line per variant.
    images: images && failures.length === 0 ? { ...images } : null,
    // Appended after `images`. What the pages' default ids were derived
    // from, so the next build's `moved` pairs ids only within one convention:
    // across a switch the same string can name a different page.
    ids,
  }
}

// The checks whose `page` is a file the audit found in the build folder rather
// than a page this build queued, so the summary counts them as files.
const FILE_CHECKS = new Set([
  'debug-dump',
  'stray-file',
  'console-log',
  'image-location-metadata',
])
// How many paths a summary line names before it says `…`: a per-page check can
// fire on every page of the site, and the line is there to be read.
const AUDIT_NAMED = 3
// The checks whose line names the value, and how much of it: enough to
// recognise a tagline or an href, short enough to keep the line one line. The
// duplicates, because a duplicate is only fixable once you know what is
// duplicated; the viewport and the fragment, because the value is what to grep
// the templates for, and a page list alone sends you reading every link.
const VALUE_CHECKS = new Set([
  'title-duplicate',
  'description-duplicate',
  'viewport-zoom-lock',
  'fragment-missing',
  // The label is what to grep for: the box is in a partial, usually a footer.
  'checkbox-prechecked',
  // The file and its size: one heavy image is usually on many pages.
  'image-oversized',
])
const AUDIT_VALUE = 60

/**
 * `N pages (a, b, c, …)` — the count, then up to `AUDIT_NAMED` of the paths.
 *
 * @param {string[]} paths distinct, in the order to show them
 * @param {'page'|'file'} noun
 * @returns {string}
 */
function namedPages(paths, noun) {
  const named = paths.slice(0, AUDIT_NAMED)
  if (paths.length > AUDIT_NAMED) named.push('…')
  return `${paths.length} ${noun}${paths.length === 1 ? '' : 's'} (${named.join(', ')})`
}

/**
 * The audit's summary lines, unindented: one per check that fired, naming up
 * to three of the paths it fired on, plus one for any checks the build did not
 * own its folder to run. Shared by `formatReport` and the build log
 * (the audit extension's step, `lib/launch-audit.js`), so the two cannot word
 * a finding differently.
 *
 * @param {BuildAudit|null|undefined} audit with its paths already as they are to be shown
 * @returns {string[]} empty when no audit ran and when it found nothing
 */
export function auditLines(audit) {
  if (!audit) return []
  /** @type {Map<string, BuildAuditFinding[]>} */
  const byCheck = new Map()
  for (const finding of audit.findings)
    byCheck.set(finding.check, [...(byCheck.get(finding.check) ?? []), finding])
  const lines = []
  for (const [check, findings] of byCheck) {
    // A site-wide finding is the whole of what it has to say: the check, and
    // the value that tripped it when there is one.
    for (const { detail } of findings.filter((f) => f.page === null))
      lines.push(detail ? `audit ${check}: ${detail}` : `audit ${check}`)
    // One line per value, quoted and capped, in value order (`VALUE_CHECKS`).
    if (VALUE_CHECKS.has(check)) {
      /** @type {Map<string, string[]>} */
      const byValue = new Map()
      for (const { page, detail } of findings)
        if (page !== null && detail !== null)
          byValue.set(detail, [...(byValue.get(detail) ?? []), page])
      for (const value of [...byValue.keys()].sort()) {
        const shown =
          value.length > AUDIT_VALUE ? `${value.slice(0, AUDIT_VALUE)}…` : value
        lines.push(
          `audit ${check}: "${shown}" on ${namedPages(byValue.get(value) ?? [], 'page')}`,
        )
      }
      continue
    }
    // A page counted once however often it fired: an image-heavy page missing
    // six alts is one page to go and fix.
    const pages = [
      ...new Set(findings.map((f) => f.page).filter((p) => p !== null)),
    ]
    if (pages.length === 0) continue
    lines.push(
      `audit ${check}: ${namedPages(pages, FILE_CHECKS.has(check) ? 'file' : 'page')}`,
    )
  }
  if (audit.skipped.length > 0)
    lines.push(`audit skipped (cleanBuild: false): ${audit.skipped.join(', ')}`)
  return lines
}

/**
 * What `kiss-ssg build` prints per build after the script has run: the
 * summary line of `formatReport`, then one line per failure naming the page
 * and nothing else. The engine logged each message when it happened, and the
 * broken links and audit findings with them, so the verdict is the list of
 * what failed, not a second copy of why.
 *
 * @param {BuildReport} report
 * @returns {string}
 */
export function formatVerdict(report) {
  return [
    formatReport(report).split('\n')[0],
    ...report.failures.map((f) => `  ${f.buildTo ?? f.view}`),
  ].join('\n')
}

/**
 * The one-line human rendering of a report, plus one line per failure — what
 * `kiss-ssg check --summary` prints in place of the JSON.
 *
 * @param {BuildReport} report
 * @returns {string}
 */
export function formatReport(report) {
  const head =
    `${report.ok ? 'ok' : 'FAIL'} ${report.buildDir} (${report.mode}) — ` +
    `${report.pages.length} pages, ${report.failures.length} failed, ` +
    `${report.assets.length} assets, ${report.duration}ms`
  // A summary that says "1 failed" without saying which page is not a summary
  // anyone can act on; the detail is one line each, not the whole JSON.
  // Note findings are advisory — they never touch `ok` or the exit code — but
  // they are the half of the knowledge base a build cannot write for you, so
  // they are said out loud rather than left in the JSON.
  const notes = report.aikb?.notes
  // Withdrawn from three files on the page's own say-so. Said once, as a
  // count: a site mirroring a sister catalogue has a hundred of these, and a
  // hundred lines would bury the findings below.
  const elsewhere = report.pages.filter((page) => page.canonical).length
  return [
    head,
    ...report.failures.map((f) => `  ${f.buildTo ?? f.view}: ${f.message}`),
    ...(report.outputs?.collisions ?? []).map(
      (collision) =>
        `  output collision: ${collision.file} — ${collision.producers.map((producer) => producer.owner).join(', ')}; winner: ${collision.winner?.owner ?? 'none'}${collision.refused.length ? `; refused: ${collision.refused.join(', ')}` : ''}`,
    ),
    ...(elsewhere
      ? [
          `  ${elsewhere} page${elsewhere === 1 ? '' : 's'} canonical elsewhere — not in sitemap.xml, llms.txt or the feed`,
        ]
      : []),
    ...(notes?.missing ?? []).map((file) => `  note missing: ${file}`),
    ...(notes?.dead ?? []).map((file) => `  note dead: ${file}`),
    ...(notes?.stale ?? []).map((file) => `  note stale: ${file}`),
    // Already `<note path>: <token>` when `lib/aikb.js` reports it — the token
    // is the half of the finding that says what to go and fix.
    ...(notes?.dangling ?? []).map((entry) => `  note dangling: ${entry}`),
    // Advisory too, and said out loud for the same reason: a broken link, a
    // page that vanished with no redirect and an alias a live page already
    // answers are all things a build knows and a person cannot see. `->` is
    // ASCII on purpose — this line is grepped as often as it is read.
    ...(report.links?.broken ?? []).map(
      ({ page, href }) => `  broken link: ${page} -> ${href}`,
    ),
    // One line, not one per page: a site with landing pages linked only from
    // a campaign has several on purpose, and the JSON holds them all.
    ...(report.links?.orphans?.length
      ? [
          `  orphan pages (${report.links.orphans.length}, no other page links to them): ${report.links.orphans.slice(0, 5).join(', ')}${report.links.orphans.length > 5 ? ', …' : ''}`,
        ]
      : []),
    ...(report.redirects?.removed ?? []).map(
      (path) => `  removed without redirect: ${path}`,
    ),
    // Beside the removal rather than in report-key order: the two answer one
    // question — what did this rename leave behind — and a reader scanning the
    // summary wants them together. The id is in the line because it is what
    // makes the two builds' pages one page, and the fix (`aliases`) is in the
    // `notice` the build logged rather than repeated here.
    ...(report.redirects?.moved ?? []).map(
      ({ from, to, id }) =>
        `  moved without redirect: ${from} -> ${to} (${id})`,
    ),
    ...(report.redirects?.collisions ?? []).map(
      (path) => `  alias collides with a page: ${path}`,
    ),
    // Beside the collisions: both are an alias that will do nothing. `reason`
    // is the code, and the sentence is in the build's warning.
    ...(report.redirects?.dropped ?? []).map(
      ({ alias, page, reason }) =>
        `  alias dropped: ${alias} on ${page} (${reason})`,
    ),
    // Last, like the key. Advisory, and one line per check rather than per
    // finding: `description-missing` on a forty-page site is one thing to fix
    // in one layout, not forty lines burying the broken links above.
    ...auditLines(report.audit).map((line) => `  ${line}`),
    // Last, like the key: one line per package written, and the references it
    // could not carry, a few per package, with how many more the JSON holds.
    ...(report.packages ?? []).flatMap((p) => [
      `  package: ${p.file} (${p.pages.length} page${p.pages.length === 1 ? '' : 's'}, ${p.files} files, ${packageSize(p.bytes)})`,
      ...p.outside
        .slice(0, PACKAGE_OUTSIDE_LINES)
        .map(
          ({ page, href, reason }) =>
            `  package outside: ${page} -> ${href} (${reason.split(':')[0]})`,
        ),
      ...(p.outside.length > PACKAGE_OUTSIDE_LINES
        ? [
            `  package outside: … ${p.outside.length - PACKAGE_OUTSIDE_LINES} more in report().packages`,
          ]
        : []),
    ]),
    // Last, like the key, and one line like the orphans: a fact for the
    // privacy review, not a finding, so it names the origins and leaves the
    // per-page detail to the JSON.
    ...(report.thirdParty?.origins?.length
      ? [
          `  third-party origins (${report.thirdParty.origins.length}): ${report.thirdParty.origins.slice(0, 5).join(', ')}${report.thirdParty.origins.length > 5 ? ', …' : ''}`,
        ]
      : []),
    // After it, like the key: the version a visitor is asked under and the
    // banner text a choice is matched to.
    ...(report.consent
      ? [
          `  consent: version ${report.consent.version}, banner ${report.consent.banners.map((b) => b.hash).join(', ') || 'none'}, ${report.consent.services.length} service${report.consent.services.length === 1 ? '' : 's'}`,
        ]
      : []),
  ].join('\n')
}

// How many outside references a package's summary names before it counts the rest.
const PACKAGE_OUTSIDE_LINES = 5

/**
 * A package's size as a person reads it, for the summary and the build log:
 * `812 B`, `3.2 KB`, `14.7 MB` (1 KB is 1,024 bytes). A report from before
 * sizes were recorded has none, and shows `size unknown`.
 *
 * @param {number} [bytes]
 * @returns {string}
 */
export function packageSize(bytes) {
  if (typeof bytes !== 'number') return 'size unknown'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
