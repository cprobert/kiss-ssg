// What a settled build says about itself: the build report, and the four
// things the settle path decides beside it — the link scan, the
// launch-readiness audit, the redirect files and their findings, and the
// site's knowledge-base record. `lib/kiss.js` decides when each runs; this
// module does the run and records the result on the build state.
//
// Every function takes the build state, typed as a `Pick` of the parts it
// reads, and calls its siblings directly. `SETTLE_STEPS`, at the end, is the
// settle sequence `complete()` walks.
import fs from 'fs-extra'
import path from 'node:path'
import utils from './utils.js'
import { auditLines, buildReport, packageSize } from './build-report.js'
import { checkLinks } from './links.js'
import { auditBuild, thirdPartyOrigins } from './audit.js'
import { bannerRegistry, consentReport } from './consent.js'
import { consentClientName, consentClientSource } from './consent-client.js'
import { loadMinifier } from './kiss-page.js'
import { writePackages } from './packages.js'
import { writeCacheHeaders } from './cache-headers.js'
import { writeSecurityHeaders } from './security-headers.js'
import { purgeStylesheets } from './css-purge.js'
import { checkIntegrity } from './integrity.js'
import { encodeVariants } from './image-encode.js'
import { sweepLine } from './images-sweep.js'
import {
  collectAliases,
  droppedAliasPage,
  redirectFindings,
  writeRedirects,
} from './redirects.js'
import { readReportsFile } from './check.js'
import { idSlugMismatch, stackForRecord } from './page-registry.js'
import { buildSiteMap, isRecorded, writeAikb, writeLastBuild } from './aikb.js'
import { toReportedPath, writeConfig, writeRoot } from './staging.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

// One report per settled build, assembled after the staging folder has been
// promoted or discarded so every path in it names the folder the site asked
// for. Latched on `build.report`, because the nested-complete() pattern
// settles one build twice and KISS_REPORT takes one line per build, not per
// call.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export async function finishBuild(state) {
  if (state.build.report) return state.build.report
  // Before the report is assembled, because the report carries its verdict —
  // and after the drain, because the dependency graph is filled by rendering
  // and a map built any earlier would list no partials at all.
  // Awaited before the assignment, not inside it: `a.b = await x` fixes `a`
  // first, and a replay's `resetBuild` replaces `results` meanwhile.
  const verdict = await buildAikb(state)
  state.build.results.aikb = verdict
  // Before the report, because the report carries it — and before
  // `writeLastBuild` below replaces the very record it reads.
  state.build.results.redirects = findRedirectChanges(state)
  // When this build settled, captured after everything the settle does — the
  // knowledge-base record and the redirect findings included, because both
  // are work this build performed and `duration` claims to be the time from
  // `new Kiss()`. It was taken before them, which made that claim wrong by
  // however long they took; on a 41-page site with aliases and a sitemap
  // that measured as 3ms, inside the noise, but a documented number that is
  // wrong by an unmeasured amount is still wrong.
  //
  // Captured once, here, rather than computed when the report is assembled:
  // `refreshReport()` re-runs `buildReport` whenever a watch asset copy or
  // a helpers reload changes the verdict, and a duration measured then would
  // grow with the session's idle time.
  state.build.finishedAt = Date.now()
  state.build.report = buildReport(reportInputs(state))
  // The graph as data, for a human to look at: which pages each partial
  // reaches. Dev only — a one-shot build has no watcher to use it — and
  // verbose only, beside debug.json. A failure to write it is logged, never
  // a build failure.
  if (state.site.config.dev && state.site.config.verbose)
    await fs
      .outputJson(
        `${writeRoot(state)}/dependency-graph.json`,
        state.render.graph.toJSON(),
        { spaces: 2 },
      )
      .then(() =>
        state.assets.outputs.claim(
          `${writeRoot(state)}/dependency-graph.json`,
          'dependency graph',
        ),
      )
      .catch((err) =>
        state.site.logger.error(
          `Could not write dependency-graph.json: ${err.message}`,
        ),
      )
  const reportFile = state.site.run.report
  if (reportFile)
    // JSON Lines, appended: one script may build several sites (an archive of
    // per-season outputs is one Kiss per season), and each instance writes a
    // line of its own. A report that cannot be written is not worth failing a
    // build over — whatever is reading the file reports the silence instead.
    await fs
      .appendFile(reportFile, `${JSON.stringify(state.build.report)}\n`)
      .then(() => state.assets.outputs.claim(reportFile, 'build report'))
      .catch((err) =>
        state.site.logger.error(`Could not write KISS_REPORT: ${err.message}`),
      )
  // Last of the four files, because it is this build's report and the report
  // did not exist until a moment ago. A build that wrote no map writes no
  // snapshot of itself either — the two halves of a record are one thing.
  if (verdict?.written)
    await writeLastBuild({
      folder: verdict.folder,
      report: state.build.report,
      logger: state.site.logger,
    })
  return state.build.report
}

/**
 * Everything `buildReport` needs, in one place. It is read twice — once by
 * `finishBuild()` when a build settles, and once by `refreshReport()` when
 * something changes the failure list without settling a build — and two call
 * sites assembling this literal separately is exactly the shape that has
 * gone wrong repeatedly on this branch: they drift, and the one nobody looks
 * at is the one that lies.
 *
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @returns {Parameters<typeof buildReport>[0]}
 */
export function reportInputs(state) {
  return {
    stack: stackForRecord(state),
    failures: state.failures.list,
    manifest: state.assets.manifest,
    buildDir: state.staging.buildTarget ?? state.site.config.folders.build,
    // `staging.promotedFrom` matters here too: a promotion rewrites every stack
    // entry's `buildTo` to the real folder but not `build.paths.sitemap` or
    // `build.paths.llms`, which were recorded as the staging paths they were
    // written to. Without the fallback a successful `'atomic'` build reported
    // a `sitemap`/`llms` inside a folder that no longer exists. Mapping a path
    // that is already real is a no-op, so nothing else moves.
    stagingDir: state.staging.stagingDir ?? state.staging.promotedFrom,
    mode: state.site.checkMode ? 'check' : 'build',
    startedAt: state.build.startedAt,
    finishedAt: state.build.finishedAt,
    sitemap: state.build.paths.sitemap,
    pipeline: state.build.pipelineResults,
    llms: state.build.paths.llms,
    aikb: state.build.results.aikb,
    // The three appended keys, in the order `buildReport` fixes them. All
    // three are `null` on every build until the modules that fill them land:
    // the seam is here so each of those adds a field and a call site rather
    // than reshaping this one.
    links: state.build.results.links,
    redirects: state.build.results.redirects,
    feed: state.build.paths.feed,
    robots: state.build.results.robots,
    outputs: { collisions: state.assets.outputs.snapshot() },
    // Last, after `outputs`, as `buildReport` fixes it. Carried by
    // `refreshReport()` too, so a re-derived verdict keeps the audit the
    // settle produced rather than dropping it.
    audit: state.build.results.audit,
    // Last, after `audit`, as `buildReport` fixes it, and carried by
    // `refreshReport()` too for the audit's reason.
    packages: state.build.results.packages,
    // Last, after `packages`. Derived here, on every assembly, from the facts
    // the pages parked at write time: it reads no file, so a refresh costs a
    // walk over the stack, and a scoped re-render's new facts are seen.
    // `buildReport` nulls it on a failed build.
    thirdParty: thirdPartyOrigins({
      pages: stackForRecord(state)
        .filter((entry) => entry.page?.hash !== null && entry.page?.audit)
        .map((entry) => ({ buildTo: entry.buildTo, facts: entry.page.audit })),
      siteUrl: state.site.config.siteUrl ?? null,
    }),
    // Last, after `thirdParty`: the consent manager's record, from the config
    // and the same parked facts, so a refresh sees a re-render's banner.
    // `buildReport` maps its paths and nulls it on a failed build.
    consent: consentFor(state),
    // Last, after `consent`: the cache-header files, `null` when the writer
    // wrote nothing or did not run.
    cacheHeaders: state.build.results.cacheHeaders,
    // Last, after `cacheHeaders`: the image encode's counts.
    images: state.build.results.images,
    // After `images`: the id convention, which the next build's `moved`
    // reads back from `last-build.json`.
    ids: state.site.config.ids,
  }
}

/**
 * The report's `consent` key from the resolved config and the pages' parked
 * consent facts (`lib/consent.js` `consentReport`). Paths stay as written,
 * staging under check, for `buildReport` to map like every other path.
 *
 * @param {Pick<BuildState, 'site'|'build'>} state
 * @returns {import('./consent.js').BuildConsent|null}
 */
function consentFor(state) {
  const consent = state.site.config.consent ?? null
  if (!consent) return null
  const written = stackForRecord(state).filter(
    (entry) => entry.page?.hash !== null && entry.page?.audit?.html,
  )
  return consentReport({
    consent,
    pages: written.map((entry) => ({
      page: entry.buildTo,
      consent: entry.page.audit.consent ?? null,
    })),
    gatedPages: written
      .filter((entry) => entry.page.audit.consent?.gated)
      .map((entry) => entry.buildTo),
  })
}

/**
 * Re-assembles the settled report against the CURRENT failure list.
 *
 * `report()` is the machine verdict, and between settles it was a stale one:
 * a watch asset save that broke a stylesheet, or a helpers reload that
 * failed, put the failure on `failures.list` and logged it in red immediately
 * while `report().ok` went on saying `true` until the next whole-site
 * replay. Measured. A scoped re-render and an asset re-copy settle no build,
 * so neither calls `finishBuild()` — and re-running `finishBuild()` here
 * would be wrong in the other direction, because it carries the once-per-
 * build side effects: a `KISS_REPORT` line (one per BUILD, not per call), a
 * `last-build.json` record, a `dependency-graph.json` write. This re-derives
 * the report and nothing else.
 *
 * What it deliberately does NOT re-derive is what an asset copy or a helpers
 * reload cannot change: the aikb verdict (a map of pages and partials) and
 * the redirect findings (page aliases). Both are reused from the settle that
 * produced them, which is why they are held on the build state.
 *
 * A no-op before the first build settles — there is nothing to refresh, and
 * `report()` correctly answers `null`.
 *
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function refreshReport(state) {
  if (!state.build.report) return
  state.build.report = buildReport(reportInputs(state))
}

// Builds the site map, evaluates the note rules and — only when this build
// was asked to record, and only when it has something worth recording —
// writes the generated half of the AIKB folder. A failure to write is logged
// and reported as `written: false`, never a build failure: the same stance as
// the dependency-graph dump above.
//
// Two questions, in order. *Is there a knowledge base here at all?* —
// `folders.aikb` set, and either this run is the record or the folder already
// holds a `site-map.json` a previous record wrote. A folder that merely
// exists is not an answer: this repository's own `AIKB/` is hand-written
// module notes, and the docs site built inside it must not adopt them. Then:
// *may this build write?* — only a record, never in dev (where the site is
// half-built by definition), and never after a failure, because a knowledge
// base that describes a broken build is worse than none.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'build'>} state
 */
export async function buildAikb(state) {
  const folder = state.site.config.folders.aikb
  if (!folder) return null
  const record = state.site.run.aikb === true
  if (!record && !isRecorded(folder)) return null
  const map = buildSiteMap({
    stack: stackForRecord(state),
    graph: state.render.graph,
    config: state.site.config,
    pipeline: state.site.config.assets.pipeline,
    buildDir: state.staging.buildTarget ?? state.site.config.folders.build,
    // Whichever staging folder this build used, promoted or not: the graph's
    // keys are staging paths in both cases.
    stagingDir: state.staging.stagingDir ?? state.staging.promotedFrom,
  })
  const write =
    record && !state.site.config.dev && state.failures.list.length === 0
  // A refusal is said out loud: the whole point of `kiss-ssg aikb` is that
  // the operator is standing there waiting for the folder to be rewritten,
  // and silence would read as success.
  if (record && !write)
    state.site.logger.notice(
      state.failures.list.length > 0
        ? `KISS_AIKB: not recording ${folder} — the build failed (${state.failures.list.length} ${state.failures.list.length === 1 ? 'failure' : 'failures'}); the knowledge base only ever describes a build that worked`
        : `KISS_AIKB: not recording ${folder} — a dev build is never recorded`,
    )
  return await writeAikb({ map, folder, logger: state.site.logger, write })
}

// Resolves every internal reference this build's own pages wrote, against the
// folder they were written into — `lib/links.js` does the work; this only
// decides whether to run it and hands it the build's own registry.
//
// **It runs before the folder moves, not in `finishBuild()`.** By the time
// `finishBuild()` is reached the staging folder has been discarded (check
// mode, and any failed atomic build) or promoted (an atomic success), so a
// scan that resolved against `config.folders.build` there would find nothing
// at all under `kiss-ssg check` — the one command the finding exists to
// serve — and would report `checked: 0, broken: []` silently. Called from
// complete()'s settle path instead, the pages are still exactly where they
// were written, whichever of the three branches is about to run.
//
// The references themselves were extracted at write time (`KissPage.links`),
// so nothing here reads HTML back; what the filesystem is consulted for is
// the rest of the build folder — assets, `sitemap.xml`, `llms.txt`, a feed,
// whatever a pipeline step wrote straight into it.
//
// Latched on `build.results.links` for the reason `build.report` is: the
// documented "complete() inside a generate callback" pattern settles one
// build twice, and the second pass would be scanning a folder that is no
// longer there.
//
// Skipped in dev (and therefore on every watch rebuild): a scoped re-render
// has not rewritten every page, so a scan would be reporting a half-built
// site. `config.links.check: false` skips it outright. Both leave
// `build.results.links` `null`, which the report distinguishes from "it ran
// and found nothing".
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @param {{ quiet?: boolean }} [options]
 */
export function runLinkCheck(state, { quiet = false } = {}) {
  if (state.build.results.links) return state.build.results.links
  if (!state.site.config.links?.check || state.site.config.dev) return null
  // `hash !== null` is the promise "these bytes are on disk" (AIKB/kiss-page.md);
  // `generate !== false` is not — a page can also have failed to render.
  const pages = state.build.stack
    .filter(
      (entry) => entry.page?.hash !== null && Array.isArray(entry.page?.links),
    )
    // `entry.buildTo`, not the real path: under `'atomic'` and under check
    // these are staging paths, which is where the files are right now.
    // `buildReport` maps them back through `reportedPath` for the report.
    .map((entry) => ({
      buildTo: entry.buildTo,
      links: entry.page.links,
      package: entry.page.options?.package,
    }))
  // Where the pages that failed would have been written: a link to one is
  // its failure again, which the build already reports, so `checkLinks`
  // leaves it out of `broken`.
  const failedPages = state.build.stack
    .filter((entry) => state.failures.byPage.has(entry))
    .map((entry) => entry.buildTo)
  const result = checkLinks({
    pages,
    buildDir: writeRoot(state),
    siteUrl: state.site.config.siteUrl,
    extensionLess: state.site.config.extensionLess,
    // The manifest's **values**, never its keys: under `assets.hash` the file
    // on disk is `css/site.a1b2c3d4.css`, so a template that hardcoded
    // `/css/site.css` is genuinely broken and accepting the key would hide it.
    manifestTargets: Object.values(state.assets.manifest.toObject()),
    hostServed: state.site.config.links.hostServed,
    failedPages,
    // The policy every URL this build emits was written under, so a relative
    // reference resolves against the URL the page is served at.
    trailingSlash: state.site.config.links?.trailingSlash ?? true,
  })
  state.build.results.links = result
  if (quiet) return result
  const left =
    result.toFailed > 0
      ? ` (${result.toFailed} to pages that failed are not listed)`
      : ''
  if (result.broken.length === 0)
    state.site.logger.info(
      `Links: ${result.checked} internal reference${result.checked === 1 ? '' : 's'}, none broken${left}`,
    )
  // Under check the report is the list — `--summary` prints it in this same
  // wording and the JSON carries it — while this log goes to stderr, which a
  // terminal shows right beside it. Listing it here too printed every finding
  // twice, so check mode gets the count and the report keeps the lines.
  else if (state.site.checkMode)
    state.site.logger.notice(
      `${result.broken.length} broken link${result.broken.length === 1 ? '' : 's'} (listed in the check report)${left}`,
    )
  // One line per finding, in the wording `formatReport` uses, so the build
  // log and `check --summary` say the same thing. Advisory: it moves nothing.
  else {
    for (const broken of result.broken)
      state.site.logger.notice(
        `broken link: ${toReportedPath(state, broken.page)} -> ${broken.href}`,
      )
    if (left) state.site.logger.notice(`Links:${left}`)
  }
  return result
}

// Decides the launch-readiness findings for this build — `lib/audit.js` does
// the work; this only decides whether to run it and hands it the build's own
// pages. Every placement decision is `runLinkCheck`'s, for `runLinkCheck`'s
// reasons: called from the same point in complete()'s settle path, directly
// after it, so the pages are still where they were written (staging, under
// `'atomic'` and under check); latched on `build.results.audit`; skipped in
// dev.
//
// One skip of its own: **a failed build is not audited.** A page that failed
// has no facts, so every site-level finding — no favicon link, no 404 page —
// could be a false one, and a list of them would bury the failures that are
// the real news. `build.results.audit` stays `null`, as it does under
// `config.audit.check: false`.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'build'>} state
 * @param {{ quiet?: boolean }} [options]
 */
export function runAudit(state, { quiet = false } = {}) {
  if (state.build.results.audit) return state.build.results.audit
  if (!state.site.config.audit?.check || state.site.config.dev) return null
  if (state.failures.list.length > 0) return null
  // `stackForRecord()`, not the raw stack: the ids are the ones the report
  // shows, so a default `privacy` two pages arrived at (and `{{link}}` would
  // refuse) finds no privacy page here either.
  const pages = stackForRecord(state)
    .filter((entry) => entry.page?.hash !== null && entry.page?.audit)
    .map((entry) => {
      const options = entry.page.options ?? {}
      return {
        // Staging paths under `'atomic'` and under check, as with links:
        // `buildReport` maps them back through `reportedPath`.
        buildTo: entry.buildTo,
        facts: entry.page.audit,
        // The field the report already emits as `pages[].canonical`: the
        // page named another URL as its canonical, so it declares itself a
        // copy. No URL comparison, so no URL policy is involved.
        canonicalElsewhere:
          typeof options.canonical === 'string' && options.canonical !== '',
        // The `{{canonical}}` rule (`siteUrlFor`): the page's own merged
        // config first, then the instance's.
        siteUrl: options.config?.siteUrl ?? state.site.config.siteUrl ?? null,
        // How the privacy page is found: by this id first (`privacy`, or
        // `config.audit.privacyPage`).
        id: entry.id ?? null,
        // `id-slug-mismatch`: decided where identity is (`page-registry.js`),
        // from the slug as given and the slug the page was written under.
        idSlug: entry.explicit
          ? idSlugMismatch(entry.id, options.slug, entry.page.slug)
          : null,
        // A learning package's page is opened as its file by an LMS, so the
        // fragment and privacy checks resolve its links as the link scan does.
        package: options.package,
      }
    })
  const result = auditBuild({
    pages,
    buildDir: writeRoot(state),
    siteUrl: state.site.config.siteUrl ?? null,
    ignore: state.site.config.audit.ignore,
    // Under `cleanBuild: false` the folder holds what earlier builds and
    // sibling instances left in it, so the three checks that walk it are
    // skipped and listed as such rather than reporting someone else's files.
    // `site.ownsFolder`, not `config.cleanBuild`: under check the config reads
    // `'atomic'` whatever the author wrote.
    ownsFolder: state.site.ownsFolder,
    debugWritten: state.build.debugWritten,
    // The link scan's own setting, so a cross-page fragment lands on the page
    // `checkLinks` would resolve the same href to.
    extensionLess: state.site.config.extensionLess === true,
    trailingSlash: state.site.config.links?.trailingSlash ?? true,
    privacyPage: state.site.config.audit.privacyPage ?? null,
    // The consent checks read the declared services (`AIKB/consent.md`).
    consent: state.site.config.consent ?? null,
    // The two writers' own `unset`: each had something for a host to read
    // and no host file was chosen for it. The redirects' `warn` line stays
    // as it was; this is the same fact, kept with the rest of the audit.
    hostUnset: [
      ...(state.build.results.cacheHeaders?.unset ? ['cache headers'] : []),
      ...(state.build.redirectsUnset ? ['redirects'] : []),
    ],
  })
  state.build.results.audit = result
  if (quiet) return result
  // Under check the report is the list, as with `runLinkCheck`: this log goes
  // to stderr beside `--summary`'s stdout, so listing the findings here too
  // printed every one twice (diploma-msc's real check, 2026-10-02). Check
  // mode gets the count and says where the list is.
  const listedElsewhere = state.site.checkMode && result.findings.length > 0
  // The lines below are one per check, not one per finding, so the count
  // names both: "8 findings" over four lines read as a miscount (a clean
  // room, 2026-11-14).
  const checks = new Set(result.findings.map((finding) => finding.check)).size
  state.site.logger.info(
    `Audit: ${result.checked} page${result.checked === 1 ? '' : 's'}, ${
      result.findings.length === 0
        ? 'none'
        : `${result.findings.length} finding${result.findings.length === 1 ? '' : 's'} from ${checks} check${checks === 1 ? '' : 's'}`
    }${listedElsewhere ? ' (listed in the check report)' : ''}`,
  )
  if (listedElsewhere) return result
  // The summary's own lines, over the paths the report will carry, so the
  // build log and `check --summary` cannot word a finding differently.
  // Advisory, like the link scan: it moves nothing.
  for (const line of auditLines({
    ...result,
    findings: result.findings.map((finding) => ({
      ...finding,
      page: toReportedPath(state, finding.page),
    })),
  }))
    state.site.logger.notice(line)
  return result
}

// Writes `<build>/consent-banners.json`, the banner registry a kiss-consent
// server reads to turn a record's `bannerHash` into the words the visitor saw
// (`lib/consent.js` `bannerRegistry`, which decides it is written only with
// an `endpoint`, the server that reads it). No method, for `_redirects`' reason: it is a property of the pages, not a
// file to ask for. The hashes are the written pages' own, read from the
// facts parked at write time, so a text recorded by an earlier render that no
// page carries now is never written. Called at the top of the settle path
// with the redirects, inside the staging folder before the swap; a failed
// write fails the build, since the file is what dates the evidence.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function writeBannerRegistry(state) {
  if (state.build.runs.bannerRegistry) return state.build.runs.bannerRegistry
  state.build.runs.bannerRegistry = (async () => {
    const registry = bannerRegistry({
      consent: state.site.config.consent ?? null,
      hashes: state.build.stack
        .filter((entry) => entry.page?.hash !== null && entry.page?.audit)
        .map((entry) => entry.page.audit.consent?.banner)
        .filter((hash) => typeof hash === 'string'),
      texts: state.render.bannerTexts,
    })
    if (!registry) return
    const file = `${writeRoot(state)}/consent-banners.json`
    try {
      await fs.outputFile(file, `${JSON.stringify(registry, null, 2)}\n`)
      state.assets.outputs.claim(file, 'consent banner registry')
      state.site.logger.success(file)
    } catch (error) {
      state.site.logger.error(`Error writing ${file}`)
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<consent-banners>',
        buildTo: null,
        error,
      })
    }
  })()
  return state.build.runs.bannerRegistry
}

// Writes `<build>/kiss-consent.<hash>.js`, the cached part of the consent
// client (`lib/consent-client.js`), which every `{{consentHead}}` loads with
// `defer`. Whenever `config.consent` is set, dev included, at the top of the
// settle path beside the redirects, inside the staging folder before the
// swap. Minified by the pages' own minifier, unminified in dev as pages are.
// A failed write fails the build: every consent page would load a file that
// is not there, and nothing on it would answer a click.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeConsentClient(state) {
  if (state.build.runs.consentClient) return state.build.runs.consentClient
  state.build.runs.consentClient = (async () => {
    if (!state.site.config.consent) return
    const file = `${writeRoot(state)}/${consentClientName()}`
    try {
      const source = consentClientSource()
      let code = source
      if (!state.site.config.dev) {
        // The same minifier, and the same JavaScript pass, a page's inline
        // scripts get, so the file needs no dependency of its own.
        const minify = await loadMinifier()
        const html = await minify(`<script>${source}</script>`, {
          minifyJS: true,
        })
        code = `${html.replace(/^<script>/, '').replace(/<\/script>$/, '')}\n`
      }
      await fs.outputFile(file, code)
      state.assets.outputs.claim(file, 'consent client')
      state.site.logger.success(file)
    } catch (error) {
      state.site.logger.error(`Error writing ${file}`)
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<consent-client>',
        buildTo: null,
        error,
      })
    }
  })()
  return state.build.runs.consentClient
}

// Purges the stylesheets `assets.purge` names against the pages this build
// wrote (`lib/css-purge.js`), first of the settle path's writers: the pages
// are all on disk, and nothing that reads a stylesheet's name has run yet. A
// re-hashed stylesheet is followed by every page that linked the old name
// (`KissPage.replaceInOutput`), which also re-derives that page's hash, links
// and audit facts, so the link scan, the audit, the cache headers and the
// report all see the purged file. Not in dev: a scoped re-render would need
// the whole site's classes, and dev keeps the full CSS while it is edited.
// Not on a failed build. A failure fails the build, because the site asked
// for it by name: a purge that silently did nothing ships the whole file.
// A page that loads its own CSS or JS with an `integrity` attribute names the
// hash of the bytes its author wrote, and kiss changes those bytes: the copy
// minifies them, and the purge rewrites a stylesheet. The browser then
// refuses the file while the build passed (Codex at the close, 2026-11-05).
// So each such reference is checked against what the build wrote, after the
// purge and the image encode (every byte final), and a mismatch fails the
// build, naming the fix. Not in dev, which neither minifies nor purges, and
// not on a build that has already failed. The references are each page's
// `integrity`, taken at its last write (`describeOutput`): no page is read.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'build'>} state
 */
export function checkPageIntegrity(state) {
  if (state.site.config.dev || state.failures.list.length > 0) return
  const pages = state.build.stack
    .filter(
      (entry) =>
        entry.page?.hash && /\.html?$/i.test(entry.page.outputPath ?? ''),
    )
    .map((entry) => ({ buildTo: entry.buildTo, refs: entry.page.integrity }))
  const read = (/** @type {string} */ file) => {
    try {
      return fs.readFileSync(file)
    } catch {
      return null
    }
  }
  for (const { page, ref } of checkIntegrity({
    pages,
    buildDir: writeRoot(state),
    siteUrl: state.site.config.siteUrl,
    extensionLess: state.site.config.extensionLess,
    trailingSlash: state.site.config.links?.trailingSlash ?? true,
    read,
  })) {
    const error = new Error(
      `${ref} on ${toReportedPath(state, page)} no longer matches its integrity attribute: kiss minified or purged it after the hash was taken. Name the file *.min.js or *.min.css so it is copied as written, set assets.minify: false, or take the hash of the file the build writes`,
    )
    state.site.logger.error(error.message)
    state.failures.list.push({
      view: '<integrity>',
      buildTo: page,
      error,
    })
  }
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function purgeAssets(state) {
  if (state.build.runs.purge) return state.build.runs.purge
  state.build.runs.purge = (async () => {
    const purge = state.site.config.assets?.purge
    if (!purge || state.site.config.dev || state.failures.list.length > 0)
      return
    try {
      const pages = state.build.stack.filter(
        (entry) =>
          entry.page?.hash && /\.html?$/i.test(entry.page.outputPath ?? ''),
      )
      const results = await purgeStylesheets({
        purge,
        root: writeRoot(state),
        manifest: state.assets.manifest,
        pages: pages.map((entry) => entry.page.outputPath),
        hash: Boolean(state.site.config.assets?.hash),
        minify: state.site.config.assets?.minify !== false,
        outputs: state.assets.outputs,
      })
      for (const { name, from, to, before, after } of results) {
        if (to !== from)
          for (const entry of pages) await entry.page.replaceInOutput(from, to)
        state.site.logger.info(
          `Purged ${name}: ${(before / 1024).toFixed(1)} KB → ${(after / 1024).toFixed(1)} KB (${Math.round((100 * (before - after)) / Math.max(before, 1))}% removed)`,
        )
      }
      state.build.results.purge = results
    } catch (error) {
      state.site.logger.error('Error purging CSS (config.assets.purge)')
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<purge>',
        buildTo: null,
        error,
      })
    }
  })()
  return state.build.runs.purge
}

// Encodes the image variants this build's `{{image}}` calls named
// (`lib/image-encode.js`), or copies them from the committed encode cache,
// after the purge and before every writer and reader that needs them on
// disk: the cache headers, the packages, the link scan and the audit. Not in
// dev, where `{{image}}` writes the original and names no variant. Not on a
// failed build. A source that cannot be encoded fails the build as
// `<images: img/x.jpg>`, naming the pages that asked for it.
//
// The variants are claimed in the output registry, and the ones an earlier
// encode of this instance wrote that no page asks for now are removed. The
// cache is never pruned here: that is `kiss-ssg images`, because a build that
// pruned could delete what another branch's pages use.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function encodeImages(state) {
  if (state.build.runs.images) return state.build.runs.images
  state.build.runs.images = (async () => {
    if (state.site.config.dev || state.failures.list.length > 0) return
    const { images, imagesRefresh } = state.site.run
    const sweep = images
      ? { file: images, refresh: imagesRefresh === true }
      : null
    const recipe = state.site.config.assets.images
    // Resolved at construction, never against today's working directory.
    const cache = state.site.imageCacheDir
    const variants = state.render.imageIndex.variants()
    const result = await encodeVariants({
      variants,
      root: writeRoot(state),
      cache,
      refresh: sweep?.refresh ?? false,
      warn: (message) => state.site.logger.warn(message),
    })
    for (const file of result.written)
      state.assets.outputs.claim(file, 'images')
    const current = new Set(
      result.written.map((f) => state.assets.outputs.key(f)),
    )
    for (const file of state.assets.imageOutputs)
      if (!current.has(state.assets.outputs.key(file))) {
        await fs.remove(file)
        state.assets.outputs.release(file, 'images')
      }
    state.assets.imageOutputs = new Set(result.written)
    for (const { source, error } of result.failures) {
      const pages = state.render.imageIndex.pagesUsing(source)
      state.site.logger.error(`Error encoding ${source}: ${error.message}`)
      state.failures.list.push({
        view: `<images: ${source}>`,
        buildTo: null,
        error: new Error(
          `images: ${source} could not be encoded (${error.message}) — asked for by ${pages.join(', ') || 'no page'}`,
          { cause: error },
        ),
      })
    }
    if (sweep)
      await fs.appendFile(
        sweep.file,
        `${JSON.stringify(
          sweepLine({
            cache,
            keys: result.keys,
            encoded: result.encoded,
            assets: state.assets.defaultCopy?.sourceDir ?? null,
            copies: [...state.assets.copySources],
            maxWidth: recipe.widths[recipe.widths.length - 1],
            failed: result.failures.length > 0,
            cacheSkipped: result.cacheSkipped,
          }),
        )}\n`,
      )
    if (variants.length === 0) return
    state.build.results.images = {
      requested: result.requested,
      encoded: result.encoded.length,
      cached: result.cached,
      cache: recipe.cache || null,
    }
    state.site.logger.info(
      `Images: ${result.requested} variant${result.requested === 1 ? '' : 's'}, ${result.cached} from the cache, ${result.encoded.length} encoded`,
    )
    if (result.encoded.length > 0 && !sweep && recipe.cache)
      state.site.logger.warn(
        `${result.encoded.length} image variant${result.encoded.length === 1 ? ' was' : 's were'} encoded that ${result.encoded.length === 1 ? 'is' : 'are'} not in the committed cache. Run \`npx kiss-ssg images <script>\` and commit ${recipe.cache}`,
      )
  })().catch((error) => {
    state.site.logger.error('Error encoding images')
    state.site.logger.warn(error)
    state.failures.list.push({ view: '<images>', buildTo: null, error })
  })
  return state.build.runs.images
}

// Header output in a kept folder (`cleanBuild: false`) that this run did not
// write: an earlier build's, which would stay live, or another instance's
// sharing the folder. kiss cannot tell which, so it warns and never deletes.
/**
 * @param {Pick<BuildState, 'site'>} state
 * @param {string} what
 * @param {string[]} stale
 */
function warnStale(state, what, stale) {
  if (stale.length === 0) return
  const names = stale
    .map((name) =>
      name === '_headers' ? `kiss's ${what} block in _headers` : name,
    )
    .join(', ')
  state.site.logger.warn(
    `${what}: the build folder still has ${names}, from an earlier build (cleanBuild: false keeps the folder) — this build did not write ${stale.length === 1 ? 'it' : 'them'}. ` +
      'Delete stale output by hand, or leave it if another Kiss instance in this folder wrote it',
  )
}

// Writes the host files that let the content-hashed files be cached for a
// year (`lib/cache-headers.js`): `cache-headers.json`, then `_headers` or the
// Firebase fragment, per `cacheHeaders.format` (which `host` sets when the
// site did not). At the top of the settle path after the consent client,
// whose file it names, inside the staging folder before the swap.
//
// Not in dev: nothing serves the headers locally, and a watch re-copy renames
// a stylesheet without settling a build, so a file written here would name
// the old hash until the next settle. Not on a failed build either, as the
// packages: there is nothing to publish. A write failure fails the build,
// for the redirects' reason: a host file that says less than it should is a
// deploy that caches wrongly with nothing to report it.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function writeHostCacheHeaders(state) {
  if (state.build.runs.cacheHeaders) return state.build.runs.cacheHeaders
  state.build.runs.cacheHeaders = (async () => {
    if (state.site.config.dev || state.failures.list.length > 0) return
    try {
      const result = await writeCacheHeaders({
        config: state.site.config,
        root: writeRoot(state),
        manifest: state.assets.manifest.toObject(),
        consentClient: state.site.config.consent ? consentClientName() : null,
        // The variants are content-named whatever `assets.hash` says, and
        // stay out of the asset manifest, so they are handed over as their
        // own list.
        images: state.render.imageIndex.variants().map((v) => v.path),
        outputs: state.assets.outputs,
      })
      warnStale(state, 'cache headers', result.stale)
      if (result.status !== 'none') {
        state.build.results.cacheHeaders = {
          rules: result.rules,
          files: result.files,
          formats: result.formats,
          unset: result.unset,
          merged: result.merged,
        }
        if (result.uncovered.length > 0)
          state.site.logger.warn(
            `cache headers: kiss has no header file for ${result.uncovered.join(', ')} yet — ` +
              'set the hashed files to `public, max-age=31536000, immutable` in that host’s own config (the list is in cache-headers.json)',
          )
        for (const file of result.lookalikes)
          state.site.logger.warn(
            `cache headers: ${file} is not hashed, but its name matches the Firebase pattern for hashed files, so Firebase will cache it for a year — rename it`,
          )
      }
    } catch (error) {
      state.site.logger.error(
        `Error writing cache headers (config.cacheHeaders.format: ${JSON.stringify(state.site.config.cacheHeaders?.format ?? null)})`,
      )
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<cache-headers>',
        buildTo: null,
        error,
      })
      return
    }
    // The security headers (`lib/security-headers.js`), after the cache
    // headers so a `_headers` the cache writer made is merged into, and in the
    // same run so a rebuild resets both together. A write failure fails the
    // build, for the same reason.
    try {
      const security = await writeSecurityHeaders({
        config: state.site.config,
        root: writeRoot(state),
        outputs: state.assets.outputs,
      })
      warnStale(state, 'security headers', security.stale)
      if (security.status === 'none') return
      if (security.skipped.length > 0)
        state.site.logger.notice(
          `security headers: the site's _headers already sets ${security.skipped.join(', ')}, so kiss left ${security.skipped.length === 1 ? 'it' : 'them'} to the site`,
        )
      if (security.unset)
        state.site.logger.warn(
          'security headers: no host is set, so kiss wrote only security-headers.json — set `host` to write the host file',
        )
      if (security.uncovered.length > 0)
        state.site.logger.warn(
          `security headers: kiss has no header file for ${security.uncovered.join(', ')} yet — copy the headers in security-headers.json into that host's own config`,
        )
      if (security.formats.includes('firebase'))
        state.site.logger.notice(
          'security headers: merge security-headers.firebase.json into firebase.json. Firebase replaces HSTS on *.web.app; only a custom domain serves it',
        )
    } catch (error) {
      state.site.logger.error('Error writing security headers')
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<security-headers>',
        buildTo: null,
        error,
      })
    }
  })()
  return state.build.runs.cacheHeaders
}

// Writes `<build>/_redirects` from every page's `aliases` — `lib/redirects.js`
// does the work; this only decides when it happens and records where it went.
//
// Automatic, with no method of its own: an alias is a property of a page, not
// a file the author asks for, so there is nothing to call. That leaves the
// question of *when*, and there are only two honest answers. A
// `Promise.all(build.promises)` pushed onto `build.generating` — the `.sitemap()`
// shape — needs a call site, and the only one that exists on every build is
// the constructor, where `build.promises` holds the asset copy and not one page:
// the write would run against an empty stack. So it goes at the top of
// `complete()`'s settle path instead, where the drain has finished (the
// sitemap, llms.txt and the feed are already on disk) and the three-way
// branch below has not yet discarded or promoted anything. Provably before
// the folder moves, because it is above the branch that moves it; and free
// on replay, because `replaySession` ends in `complete()`.
//
// Dev builds write it too. Nothing serves `_redirects` locally, but it costs
// one small file and it keeps "what the build folder contains" from
// depending on the mode — unlike the link scan, which is skipped in dev
// because a scoped re-render has genuinely not rewritten every page.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeAliasRedirects(state) {
  if (state.build.runs.redirects) return state.build.runs.redirects
  state.build.runs.redirects = writeRedirects(state.build.stack, {
    config: writeConfig(state),
    logger: state.site.logger,
    outputs: state.assets.outputs,
  })
    .then(({ status, files, formats, unset }) => {
      state.build.redirectsFormats = formats
      state.build.redirectsUnset = unset
      // `none` wrote nothing and claims nothing: the report's `file` stays
      // `null`, and a `_redirects` the site copied in from its assets folder
      // is still the build's own.
      if (status === 'none') return
      state.build.redirectsFiles = files
      // The upgrade case, and the one notice this block owes anybody. Before
      // `redirects.format` existed the only behaviour was `_redirects`, so a
      // site that has aliases and never chose a format would otherwise lose
      // its redirects in silence on upgrade — the failure the format block
      // was built to abolish, delivered by the block itself. An explicit
      // `'none'` or `[]` is a decision and says nothing.
      if (unset)
        state.site.logger.warn(
          'aliases written to redirects.json only — set config.redirects.format' +
            " (e.g. 'netlify', 'firebase', or ['netlify','firebase']) to emit a file your host reads",
        )
      // The paths as written — staging paths under `'atomic'` and under
      // check — which `buildReport` maps back to the real folder, exactly as
      // it does for `sitemap`, `llms` and `feed`.
      //
      // `file` stays the *host* file and keeps its meaning from 2.3: the
      // thing the host will read. Under `'none'`, and under a custom writer
      // that wrote nothing there, it is `null` — the honest answer, and the
      // one that stops the report claiming a redirect that no host serves.
      const buildDir = writeRoot(state)
      // The *first* host file, in `formats` order. With one format that is
      // the only one and `file` means what it meant in 2.3; with several it
      // is a lead rather than the whole answer, which is what `files` is
      // for. `null` when no host format ran at all.
      const hostFile = files.find(
        (path) => path !== `${buildDir}/redirects.json`,
      )
      state.build.paths.redirects = hostFile ?? null
      state.build.paths.redirectsJson = files.includes(
        `${buildDir}/redirects.json`,
      )
        ? `${buildDir}/redirects.json`
        : null
    })
    .catch((error) => {
      // A failure of the build, unlike the sitemap, llms.txt and the feed: a
      // site published without its `_redirects` is a site whose old URLs
      // 404, which is the loss the aliases exist to prevent. Pushed onto
      // `failures.list` just above the settle branch that reads it, so the
      // staging folder is discarded and the previous deployment stays live.
      // Names the config key, because with a custom writer the failure is
      // very often in the site's own function rather than in the write.
      state.site.logger.error(
        `Error writing redirects (config.redirects.format: ${JSON.stringify(state.build.redirectsFormats)})`,
      )
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<redirects>',
        buildTo: null,
        error,
      })
    })
  return state.build.runs.redirects
}

// The learning packages (`lib/packages.js`): one zip per package a page
// names, written at the top of `complete()`'s settle path beside `_redirects`,
// for its reasons — files this build publishes, so inside the staging folder
// before the swap, and read from where the pages were written.
//
// Skipped, with nothing to report, when no page is in a package, when
// `config.packages` is `false`, and when the build has already failed (a
// failed page is reported once, not again as a package that could not be
// made). Skipped with one notice per instance in a dev build: a scoped
// re-render re-runs no writer, so packages from a watch session would be
// stale, and the one-shot build is the contract (CLAUDE.md § Rules). A package
// that cannot be made fails the build as `<packages>`, as `<redirects>` does,
// and nothing is written: an LMS should never be handed half a course.
/**
 * @param {Pick<BuildState, 'site'|'lifecycle'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeLearningPackages(state) {
  if (state.build.runs.packages) return state.build.runs.packages
  state.build.runs.packages = (async () => {
    const settings = state.site.config.packages
    if (settings === false) return
    const stack = stackForRecord(state)
    if (
      !stack.some((entry) => typeof entry.page?.options?.package === 'string')
    )
      return
    if (state.site.config.dev) {
      if (!state.lifecycle.packagesDevNoticed) {
        state.lifecycle.packagesDevNoticed = true
        state.site.logger.notice(
          'learning packages are written by one-shot builds, not by dev or watch builds',
        )
      }
      return
    }
    if (state.failures.list.length > 0) return
    // Each member page's parked references, keyed as `writePackages` keys a
    // member: its output path relative to the write root, in posix spelling.
    const root = path.resolve(writeRoot(state)).replaceAll('\\', '/')
    const references = new Map()
    for (const entry of stack)
      if (entry.page?.references)
        references.set(
          path.posix.relative(
            root,
            path.resolve(entry.page.outputPath).replaceAll('\\', '/'),
          ),
          entry.page.references,
        )
    const { packages, failures } = await writePackages(stack, {
      packages: settings,
      siteUrl: state.site.config.siteUrl ?? null,
      writeRoot: writeRoot(state),
      written: (file) =>
        state.assets.outputs.files.has(state.assets.outputs.key(file)),
      outputs: state.assets.outputs,
      logger: state.site.logger,
      references,
    })
    for (const message of failures) {
      state.site.logger.error(message)
      state.failures.list.push({
        view: '<packages>',
        buildTo: null,
        error: new Error(message),
      })
    }
    state.build.results.packages = packages
    // One line per zip in the build log, beside `Links:` and `Audit:`, named
    // by the build folder (an atomic build writes it in its staging folder
    // first), and a notice for each reference a package left outside.
    const inBuild = (file) =>
      path.relative(writeRoot(state), file).replaceAll('\\', '/')
    for (const pkg of packages ?? []) {
      const n = pkg.pages.length
      state.site.logger.info(
        `Package: ${state.site.config.folders.build}/${inBuild(pkg.file)}  ${pkg.title}  (${n} page${n === 1 ? '' : 's'}, ${pkg.files} files, ${packageSize(pkg.bytes)})`,
      )
      for (const ref of pkg.outside)
        state.site.logger.notice(
          `package outside: ${inBuild(ref.page)} -> ${ref.href} (${ref.reason.split(':')[0]})`,
        )
    }
  })().catch((error) => {
    state.site.logger.error('Error writing learning packages')
    state.site.logger.warn(error)
    state.failures.list.push({
      view: '<packages>',
      buildTo: null,
      error,
    })
  })
  return state.build.runs.packages
}

// The last recorded build, or `null` — the baseline the `removed` finding is
// measured against.
//
// Gated on the **file**, never on `isRecorded()`: that answers "is there a
// `site-map.json`", which `buildAikb()` has just written one line above, so
// on a site's very first `kiss-ssg aikb` it flips to true within this method
// while `last-build.json` does not exist yet either way. A record that cannot
// be read is no baseline rather than a build failure — the finding is
// advisory, and a corrupt file is not a reason to fail a site that built.
/**
 * @param {Pick<BuildState, 'site'>} state
 */
export function lastBuildRecord(state) {
  const folder = state.site.config.folders.aikb
  if (!folder) return null
  const file = `${utils.posixPath(folder)}/last-build.json`
  if (!fs.existsSync(file)) return null
  try {
    // The same reader `kiss-ssg check --against` uses, so the baseline this
    // build judges itself against and the one the bin diffs against are read
    // by one piece of code.
    const [record] = readReportsFile(fs.readFileSync(file, 'utf8'))
    return record ?? null
  } catch (err) {
    state.site.logger.debug(`Unreadable ${file}: ${err.message}`)
    return null
  }
}

// The two rename findings, and the report's `redirects` key. Pure apart from
// reading the record: the file itself was written back in the settle path,
// before the folder moved, and this only describes it.
//
// `null` when there is nothing to say: no alias anywhere in the site, and no
// finding. A site that uses neither feature reports `null` — and so does a
// recorded site with nothing wrong, which is what keeps `last-build.json`
// byte-identical across two identical records. The alternative, an empty
// verdict whenever a record happens to exist, makes a site's *first* record
// differ from its second for no change to the site at all: the first is
// written before there is a baseline, the second after.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'build'>} state
 */
export function findRedirectChanges(state) {
  const buildDir = writeRoot(state)
  // Re-collected rather than carried over from the write: the same pure
  // function over the same stack, so the two cannot disagree, and the count
  // stays right on a build where the write was skipped.
  const trailingSlash = state.site.config.links?.trailingSlash ?? true
  // The warning was said once, by `writeRedirects`; this call only records the
  // same refusals, so the report names what the log did.
  /** @type {import('./build-report.js').BuildRedirects['dropped']} */
  const dropped = []
  const rules = collectAliases(state.build.stack, {
    buildDir,
    trailingSlash,
    onDrop: (alias, entry, reason) =>
      dropped.push({ alias, page: droppedAliasPage(entry), reason }),
  })
  const previous = lastBuildRecord(state)
  const { removed, collisions, moved } = redirectFindings({
    rules,
    // `stackForRecord()`, not the raw stack: the ids the record carries are
    // the projected ones, so a default id withdrawn from two pages is `null`
    // on both sides and cannot pair with an explicit id of the same name in
    // the baseline. The one identity the report shows is the one the pairing
    // uses.
    currentPages: stackForRecord(state)
      .filter((entry) => entry.page.options.generate !== false)
      .map((entry) => ({ buildTo: entry.buildTo, id: entry.id ?? null })),
    previousPages: previous,
    buildDir,
    trailingSlash,
    ids: state.site.config.ids,
  })
  // `collisions` cannot be non-empty without a rule, so the three parts of
  // "nothing to say" are the rules, the removals and the moves — and a move
  // is the one finding a site with no alias anywhere can still have. A site
  // whose every alias was refused has no rule either, and the refusals are the
  // one thing it must hear.
  if (
    rules.length === 0 &&
    removed.length === 0 &&
    moved.length === 0 &&
    dropped.length === 0
  )
    return null
  // One line per finding, in `formatReport`'s wording, so the build log and
  // `check --summary` say the same thing. Advisory: none of them moves
  // anything. The move carries its fix with it, because the fix is one line
  // of the page's own registration and the person reading the notice is the
  // person who just moved the page.
  for (const path of removed)
    state.site.logger.notice(`removed without redirect: ${path}`)
  for (const move of moved)
    state.site.logger.notice(
      `moved without redirect: ${move.from} -> ${move.to} (${move.id})` +
        ` — add "${move.from}" to that page's aliases`,
    )
  for (const path of collisions)
    state.site.logger.notice(`alias collides with a page: ${path}`)
  return {
    file: state.build.paths.redirects,
    aliases: rules.length,
    // The resolved list, not just its length. It is the whole point of the
    // block: `_redirects` is one host's encoding of a portable fact, and a
    // site whose host reads a different one needs the fact, not the file.
    // Handed over as data so a deploy script can write firebase.json,
    // vercel.json or an nginx block from `kiss.report()` without parsing
    // anything kiss wrote — and so a format kiss has never heard of costs
    // nobody a change here.
    rules,
    json: state.build.paths.redirectsJson,
    formats: state.build.redirectsFormats,
    files: state.build.redirectsFiles,
    removed,
    collisions,
    moved,
    dropped,
  }
}

/**
 * One step of the settle sequence.
 *
 * @typedef {Object} SettleStep
 * @property {string} name
 * @property {'finalise'|'verify'} stage
 * @property {(state: BuildState) => Promise<unknown>|void} run its own latch and its own skip conditions are inside it
 */

/**
 * The settle sequence, in the order `complete()` walks it: after the drain,
 * above the three-way branch that discards or promotes the staging folder.
 * The steps share no skip rule; each keeps its own.
 *
 * @type {SettleStep[]}
 */
export const SETTLE_STEPS = [
  // The CSS purge first of all: every page is written, and nothing that
  // reads a stylesheet's name (the links, the audit, the cache headers,
  // the report) has run yet.
  { name: 'purge', stage: 'finalise', run: purgeAssets },
  // The image variants `{{image}}` named, encoded or copied from the
  // committed cache: files this build publishes, so before the cache
  // headers that make them immutable, the packages that carry them,
  // and the link scan and audit that read them.
  { name: 'images', stage: 'finalise', run: encodeImages },
  // `_redirects` goes above the branch, for the link scan's reason and one
  // more: it is a file this build publishes, so it has to be inside the
  // staging folder before the swap — written after it, the site would be
  // live for a moment with none of its redirects. It is also on disk before
  // the scan, so a page that links to it resolves.
  { name: 'redirects', stage: 'finalise', run: writeAliasRedirects },
  // The consent banner registry, for `_redirects`' reason: a file this
  // build publishes, inside the staging folder before the swap.
  { name: 'bannerRegistry', stage: 'finalise', run: writeBannerRegistry },
  // The consent client's cached file, for the same reason; before the
  // link scan, so every page's reference to it resolves.
  { name: 'consentClient', stage: 'finalise', run: writeConsentClient },
  // The cache-header files, after the consent client they name, for
  // `_redirects`' reason: files this build publishes.
  { name: 'cacheHeaders', stage: 'finalise', run: writeHostCacheHeaders },
  // Every byte the pages load is final now (minified on the copy,
  // purged and encoded above), so a page's integrity attributes are
  // checked against it here, before the packages carry it anywhere.
  { name: 'integrity', stage: 'verify', run: checkPageIntegrity },
  // The learning packages, for `_redirects`' reasons: files this build
  // publishes, so inside the staging folder before the swap, and read
  // from where the pages were written. After the redirects, so a
  // redirects failure is the one failure reported; the writer skips a
  // build that has already failed.
  { name: 'packages', stage: 'finalise', run: writeLearningPackages },
  // Quiet while a watch rebuild is in flight.
  {
    name: 'links',
    stage: 'verify',
    run: (
      /** @type {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'|'watch'>} */ state,
    ) => {
      runLinkCheck(state, { quiet: Boolean(state.watch.inFlight) })
    },
  },
  // Directly after the scan, for the scan's reason: above the three-way
  // branch, while the written pages are still where they were written.
  {
    name: 'audit',
    stage: 'verify',
    run: (
      /** @type {Pick<BuildState, 'site'|'staging'|'failures'|'build'|'watch'>} */ state,
    ) => {
      runAudit(state, { quiet: Boolean(state.watch.inFlight) })
    },
  },
]
