// What a settled build says about itself: the build report, and the four
// things the settle path decides beside it — the link scan, the
// launch-readiness audit, the redirect files and their findings, and the
// site's knowledge-base record. `lib/kiss.js` decides when each runs; this
// module does the run and records the result on the instance.
//
// Every function takes the `Kiss` instance and reads its state at call time;
// state stays on the instance, and a call to another of its methods goes
// through `kiss._x()`, so a test that patches one is seen.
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
import { currentRun } from './run-state.js'
import {
  collectAliases,
  droppedAliasPage,
  redirectFindings,
  writeRedirects,
} from './redirects.js'
import { readReportsFile } from './check.js'
import { idSlugMismatch, stackForRecord } from './page-registry.js'
import { buildSiteMap, isRecorded, writeAikb, writeLastBuild } from './aikb.js'
import { stateOf } from './build-state.js'
import { toReportedPath, writeConfig, writeRoot } from './staging.js'

// One report per settled build, assembled after the staging folder has been
// promoted or discarded so every path in it names the folder the site asked
// for. Latched on `_report`, because the nested-complete() pattern settles
// one build twice and KISS_REPORT takes one line per build, not per call.
export async function finishBuild(kiss) {
  if (kiss._report) return kiss._report
  // Before the report is assembled, because the report carries its verdict —
  // and after the drain, because the dependency graph is filled by rendering
  // and a map built any earlier would list no partials at all.
  const verdict = (kiss._aikbVerdict = await kiss._buildAikb())
  // Before the report, because the report carries it — and before
  // `writeLastBuild` below replaces the very record it reads.
  kiss._redirectsResult = kiss._redirectFindings()
  // When this build settled, captured after everything the settle does — the
  // knowledge-base record and the redirect findings included, because both
  // are work this build performed and `duration` claims to be the time from
  // `new Kiss()`. It was taken before them, which made that claim wrong by
  // however long they took; on a 41-page site with aliases and a sitemap
  // that measured as 3ms, inside the noise, but a documented number that is
  // wrong by an unmeasured amount is still wrong.
  //
  // Captured once, here, rather than computed when the report is assembled:
  // `_refreshReport()` re-runs `buildReport` whenever a watch asset copy or
  // a helpers reload changes the verdict, and a duration measured then would
  // grow with the session's idle time.
  kiss._finishedAt = Date.now()
  kiss._report = buildReport(kiss._reportInputs())
  // The graph as data, for a human to look at: which pages each partial
  // reaches. Dev only — a one-shot build has no watcher to use it — and
  // verbose only, beside debug.json. A failure to write it is logged, never
  // a build failure.
  if (kiss.config.dev && kiss.config.verbose)
    await fs
      .outputJson(
        `${writeRoot(stateOf(kiss))}/dependency-graph.json`,
        stateOf(kiss).render.graph.toJSON(),
        { spaces: 2 },
      )
      .then(() =>
        stateOf(kiss).assets.outputs.claim(
          `${writeRoot(stateOf(kiss))}/dependency-graph.json`,
          'dependency graph',
        ),
      )
      .catch((err) =>
        kiss.logger.error(
          `Could not write dependency-graph.json: ${err.message}`,
        ),
      )
  const reportFile = currentRun().report
  if (reportFile)
    // JSON Lines, appended: one script may build several sites (an archive of
    // per-season outputs is one Kiss per season), and each instance writes a
    // line of its own. A report that cannot be written is not worth failing a
    // build over — whatever is reading the file reports the silence instead.
    await fs
      .appendFile(reportFile, `${JSON.stringify(kiss._report)}\n`)
      .then(() =>
        stateOf(kiss).assets.outputs.claim(reportFile, 'build report'),
      )
      .catch((err) =>
        kiss.logger.error(`Could not write KISS_REPORT: ${err.message}`),
      )
  // Last of the four files, because it is this build's report and the report
  // did not exist until a moment ago. A build that wrote no map writes no
  // snapshot of itself either — the two halves of a record are one thing.
  if (verdict?.written)
    await writeLastBuild({
      folder: verdict.folder,
      report: kiss._report,
      logger: kiss.logger,
    })
  return kiss._report
}

/**
 * Everything `buildReport` needs, in one place. It is read twice — once by
 * `_finishBuild()` when a build settles, and once by `_refreshReport()` when
 * something changes the failure list without settling a build — and two call
 * sites assembling this literal separately is exactly the shape that has
 * gone wrong repeatedly on this branch: they drift, and the one nobody looks
 * at is the one that lies.
 *
 * @returns {any}
 */
export function reportInputs(kiss) {
  return {
    stack: stackForRecord(stateOf(kiss)),
    failures: stateOf(kiss).failures.list,
    manifest: stateOf(kiss).assets.manifest,
    buildDir: stateOf(kiss).staging.buildTarget ?? kiss.config.folders.build,
    // `staging.promotedFrom` matters here too: a promotion rewrites every stack
    // entry's `buildTo` to the real folder but not `_sitemapPath` or
    // `_llmsPath`, which were recorded as the staging paths they were written
    // to. Without the fallback a successful `'atomic'` build reported a
    // `sitemap`/`llms` inside a folder that no longer exists. Mapping a path
    // that is already real is a no-op, so nothing else moves.
    stagingDir:
      stateOf(kiss).staging.stagingDir ?? stateOf(kiss).staging.promotedFrom,
    mode: stateOf(kiss).site.checkMode ? 'check' : 'build',
    startedAt: stateOf(kiss).build.startedAt,
    finishedAt: kiss._finishedAt,
    sitemap: kiss._sitemapPath,
    pipeline: kiss._pipelineResults,
    llms: kiss._llmsPath,
    aikb: kiss._aikbVerdict,
    // The three appended keys, in the order `buildReport` fixes them. All
    // three are `null` on every build until the modules that fill them land:
    // the seam is here so each of those adds a field and a call site rather
    // than reshaping this one.
    links: kiss._links,
    redirects: kiss._redirectsResult,
    feed: kiss._feedPath,
    robots: kiss._robotsResult,
    outputs: { collisions: stateOf(kiss).assets.outputs.snapshot() },
    // Last, after `outputs`, as `buildReport` fixes it. Carried by
    // `_refreshReport()` too, so a re-derived verdict keeps the audit the
    // settle produced rather than dropping it.
    audit: kiss._audit,
    // Last, after `audit`, as `buildReport` fixes it, and carried by
    // `_refreshReport()` too for the audit's reason.
    packages: kiss._packagesResult,
    // Last, after `packages`. Derived here, on every assembly, from the facts
    // the pages parked at write time: it reads no file, so a refresh costs a
    // walk over the stack, and a scoped re-render's new facts are seen.
    // `buildReport` nulls it on a failed build.
    thirdParty: thirdPartyOrigins({
      pages: stackForRecord(stateOf(kiss))
        .filter((entry) => entry.page?.hash !== null && entry.page?.audit)
        .map((entry) => ({ buildTo: entry.buildTo, facts: entry.page.audit })),
      siteUrl: kiss.config.siteUrl ?? null,
    }),
    // Last, after `thirdParty`: the consent manager's record, from the config
    // and the same parked facts, so a refresh sees a re-render's banner.
    // `buildReport` maps its paths and nulls it on a failed build.
    consent: consentFor(kiss),
    // Last, after `consent`: the cache-header files, `null` when the writer
    // wrote nothing or did not run.
    cacheHeaders: kiss._cacheHeadersResult,
    // Last, after `cacheHeaders`: the image encode's counts.
    images: kiss._imagesResult,
    // After `images`: the id convention, which the next build's `moved`
    // reads back from `last-build.json`.
    ids: kiss.config.ids,
  }
}

/**
 * The report's `consent` key from the resolved config and the pages' parked
 * consent facts (`lib/consent.js` `consentReport`). Paths stay as written,
 * staging under check, for `buildReport` to map like every other path.
 *
 * @param {any} kiss
 * @returns {import('./consent.js').BuildConsent|null}
 */
function consentFor(kiss) {
  const consent = kiss.config.consent ?? null
  if (!consent) return null
  const written = stackForRecord(stateOf(kiss)).filter(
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
 * so neither calls `_finishBuild()` — and re-running `_finishBuild()` here
 * would be wrong in the other direction, because it carries the once-per-
 * build side effects: a `KISS_REPORT` line (one per BUILD, not per call), a
 * `last-build.json` record, a `dependency-graph.json` write. This re-derives
 * the report and nothing else.
 *
 * What it deliberately does NOT re-derive is what an asset copy or a helpers
 * reload cannot change: the aikb verdict (a map of pages and partials) and
 * the redirect findings (page aliases). Both are reused from the settle that
 * produced them, which is why they are held on the instance.
 *
 * A no-op before the first build settles — there is nothing to refresh, and
 * `report()` correctly answers `null`.
 *
 */
export function refreshReport(kiss) {
  if (!kiss._report) return
  kiss._report = buildReport(kiss._reportInputs())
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
export async function buildAikb(kiss) {
  const folder = kiss.config.folders.aikb
  if (!folder) return null
  const record = currentRun().aikb === true
  if (!record && !isRecorded(folder)) return null
  const map = buildSiteMap({
    stack: stackForRecord(stateOf(kiss)),
    graph: stateOf(kiss).render.graph,
    config: kiss.config,
    pipeline: kiss.config.assets.pipeline,
    buildDir: stateOf(kiss).staging.buildTarget ?? kiss.config.folders.build,
    // Whichever staging folder this build used, promoted or not: the graph's
    // keys are staging paths in both cases.
    stagingDir:
      stateOf(kiss).staging.stagingDir ?? stateOf(kiss).staging.promotedFrom,
  })
  const write =
    record && !kiss.config.dev && stateOf(kiss).failures.list.length === 0
  // A refusal is said out loud: the whole point of `kiss-ssg aikb` is that
  // the operator is standing there waiting for the folder to be rewritten,
  // and silence would read as success.
  if (record && !write)
    kiss.logger.notice(
      stateOf(kiss).failures.list.length > 0
        ? `KISS_AIKB: not recording ${folder} — the build failed (${stateOf(kiss).failures.list.length} ${stateOf(kiss).failures.list.length === 1 ? 'failure' : 'failures'}); the knowledge base only ever describes a build that worked`
        : `KISS_AIKB: not recording ${folder} — a dev build is never recorded`,
    )
  return await writeAikb({ map, folder, logger: kiss.logger, write })
}

// Resolves every internal reference this build's own pages wrote, against the
// folder they were written into — `lib/links.js` does the work; this only
// decides whether to run it and hands it the build's own registry.
//
// **It runs before the folder moves, not in `_finishBuild()`.** By the time
// `_finishBuild()` is reached the staging folder has been discarded (check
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
// Latched on `_links` for the reason `_report` is: the documented
// "complete() inside a generate callback" pattern settles one build twice,
// and the second pass would be scanning a folder that is no longer there.
//
// Skipped in dev (and therefore on every watch rebuild): a scoped re-render
// has not rewritten every page, so a scan would be reporting a half-built
// site. `config.links.check: false` skips it outright. Both leave `_links`
// `null`, which the report distinguishes from "it ran and found nothing".
/**
 * @param {any} kiss
 * @param {{ quiet?: boolean, failedPages?: string[] }} [options]
 * `failedPages`: the output paths of the pages that failed, which `kiss`
 * computes (`_checkLinks()`) and `checkLinks` leaves out of `broken`
 */
export function runLinkCheck(kiss, { quiet = false, failedPages = [] } = {}) {
  if (kiss._links) return kiss._links
  if (!kiss.config.links?.check || kiss.config.dev) return null
  // `hash !== null` is the promise "these bytes are on disk" (AIKB/kiss-page.md);
  // `generate !== false` is not — a page can also have failed to render.
  const pages = stateOf(kiss)
    .build.stack.filter(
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
  const result = checkLinks({
    pages,
    buildDir: writeRoot(stateOf(kiss)),
    siteUrl: kiss.config.siteUrl,
    extensionLess: kiss.config.extensionLess,
    // The manifest's **values**, never its keys: under `assets.hash` the file
    // on disk is `css/site.a1b2c3d4.css`, so a template that hardcoded
    // `/css/site.css` is genuinely broken and accepting the key would hide it.
    manifestTargets: Object.values(stateOf(kiss).assets.manifest.toObject()),
    hostServed: kiss.config.links.hostServed,
    failedPages,
    // The policy every URL this build emits was written under, so a relative
    // reference resolves against the URL the page is served at.
    trailingSlash: kiss.config.links?.trailingSlash ?? true,
  })
  kiss._links = result
  if (quiet) return result
  const left =
    result.toFailed > 0
      ? ` (${result.toFailed} to pages that failed are not listed)`
      : ''
  if (result.broken.length === 0)
    kiss.logger.info(
      `Links: ${result.checked} internal reference${result.checked === 1 ? '' : 's'}, none broken${left}`,
    )
  // Under check the report is the list — `--summary` prints it in this same
  // wording and the JSON carries it — while this log goes to stderr, which a
  // terminal shows right beside it. Listing it here too printed every finding
  // twice, so check mode gets the count and the report keeps the lines.
  else if (stateOf(kiss).site.checkMode)
    kiss.logger.notice(
      `${result.broken.length} broken link${result.broken.length === 1 ? '' : 's'} (listed in the check report)${left}`,
    )
  // One line per finding, in the wording `formatReport` uses, so the build
  // log and `check --summary` say the same thing. Advisory: it moves nothing.
  else {
    for (const broken of result.broken)
      kiss.logger.notice(
        `broken link: ${toReportedPath(stateOf(kiss), broken.page)} -> ${broken.href}`,
      )
    if (left) kiss.logger.notice(`Links:${left}`)
  }
  return result
}

// Decides the launch-readiness findings for this build — `lib/audit.js` does
// the work; this only decides whether to run it and hands it the build's own
// pages. Every placement decision is `_checkLinks`'s, for `_checkLinks`'s
// reasons: called from the same point in complete()'s settle path, directly
// after it, so the pages are still where they were written (staging, under
// `'atomic'` and under check); latched on `_audit`; skipped in dev.
//
// One skip of its own: **a failed build is not audited.** A page that failed
// has no facts, so every site-level finding — no favicon link, no 404 page —
// could be a false one, and a list of them would bury the failures that are
// the real news. `_audit` stays `null`, as it does under
// `config.audit.check: false`.
/**
 * @param {any} kiss
 * @param {{ quiet?: boolean }} [options]
 */
export function runAudit(kiss, { quiet = false } = {}) {
  if (kiss._audit) return kiss._audit
  if (!kiss.config.audit?.check || kiss.config.dev) return null
  if (stateOf(kiss).failures.list.length > 0) return null
  // `stackForRecord()`, not the raw stack: the ids are the ones the report
  // shows, so a default `privacy` two pages arrived at (and `{{link}}` would
  // refuse) finds no privacy page here either.
  const pages = stackForRecord(stateOf(kiss))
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
        siteUrl: options.config?.siteUrl ?? kiss.config.siteUrl ?? null,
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
    buildDir: writeRoot(stateOf(kiss)),
    siteUrl: kiss.config.siteUrl ?? null,
    ignore: kiss.config.audit.ignore,
    // Under `cleanBuild: false` the folder holds what earlier builds and
    // sibling instances left in it, so the three checks that walk it are
    // skipped and listed as such rather than reporting someone else's files.
    // `site.ownsFolder`, not `config.cleanBuild`: under check the config reads
    // `'atomic'` whatever the author wrote.
    ownsFolder: stateOf(kiss).site.ownsFolder,
    debugWritten: stateOf(kiss).build.debugWritten,
    // The link scan's own setting, so a cross-page fragment lands on the page
    // `checkLinks` would resolve the same href to.
    extensionLess: kiss.config.extensionLess === true,
    trailingSlash: kiss.config.links?.trailingSlash ?? true,
    privacyPage: kiss.config.audit.privacyPage ?? null,
    // The consent checks read the declared services (`AIKB/consent.md`).
    consent: kiss.config.consent ?? null,
    // The two writers' own `unset`: each had something for a host to read
    // and no host file was chosen for it. The redirects' `warn` line stays
    // as it was; this is the same fact, kept with the rest of the audit.
    hostUnset: [
      ...(kiss._cacheHeadersResult?.unset ? ['cache headers'] : []),
      ...(kiss._redirectsUnset ? ['redirects'] : []),
    ],
  })
  kiss._audit = result
  if (quiet) return result
  // Under check the report is the list, as with `_checkLinks`: this log goes
  // to stderr beside `--summary`'s stdout, so listing the findings here too
  // printed every one twice (diploma-msc's real check, 2026-10-02). Check
  // mode gets the count and says where the list is.
  const listedElsewhere =
    stateOf(kiss).site.checkMode && result.findings.length > 0
  // The lines below are one per check, not one per finding, so the count
  // names both: "8 findings" over four lines read as a miscount (a clean
  // room, 2026-11-14).
  const checks = new Set(result.findings.map((finding) => finding.check)).size
  kiss.logger.info(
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
      page: toReportedPath(stateOf(kiss), finding.page),
    })),
  }))
    kiss.logger.notice(line)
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
export function writeBannerRegistry(kiss) {
  if (kiss._bannerRegistryRun) return kiss._bannerRegistryRun
  kiss._bannerRegistryRun = (async () => {
    const registry = bannerRegistry({
      consent: kiss.config.consent ?? null,
      hashes: stateOf(kiss)
        .build.stack.filter(
          (entry) => entry.page?.hash !== null && entry.page?.audit,
        )
        .map((entry) => entry.page.audit.consent?.banner)
        .filter((hash) => typeof hash === 'string'),
      texts: kiss._bannerTexts,
    })
    if (!registry) return
    const file = `${writeRoot(stateOf(kiss))}/consent-banners.json`
    try {
      await fs.outputFile(file, `${JSON.stringify(registry, null, 2)}\n`)
      stateOf(kiss).assets.outputs.claim(file, 'consent banner registry')
      kiss.logger.success(file)
    } catch (error) {
      kiss.logger.error(`Error writing ${file}`)
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
        view: '<consent-banners>',
        buildTo: null,
        error,
      })
    }
  })()
  return kiss._bannerRegistryRun
}

// Writes `<build>/kiss-consent.<hash>.js`, the cached part of the consent
// client (`lib/consent-client.js`), which every `{{consentHead}}` loads with
// `defer`. Whenever `config.consent` is set, dev included, at the top of the
// settle path beside the redirects, inside the staging folder before the
// swap. Minified by the pages' own minifier, unminified in dev as pages are.
// A failed write fails the build: every consent page would load a file that
// is not there, and nothing on it would answer a click.
export function writeConsentClient(kiss) {
  if (kiss._consentClientRun) return kiss._consentClientRun
  kiss._consentClientRun = (async () => {
    if (!kiss.config.consent) return
    const file = `${writeRoot(stateOf(kiss))}/${consentClientName()}`
    try {
      const source = consentClientSource()
      let code = source
      if (!kiss.config.dev) {
        // The same minifier, and the same JavaScript pass, a page's inline
        // scripts get, so the file needs no dependency of its own.
        const minify = await loadMinifier()
        const html = await minify(`<script>${source}</script>`, {
          minifyJS: true,
        })
        code = `${html.replace(/^<script>/, '').replace(/<\/script>$/, '')}\n`
      }
      await fs.outputFile(file, code)
      stateOf(kiss).assets.outputs.claim(file, 'consent client')
      kiss.logger.success(file)
    } catch (error) {
      kiss.logger.error(`Error writing ${file}`)
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
        view: '<consent-client>',
        buildTo: null,
        error,
      })
    }
  })()
  return kiss._consentClientRun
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
// not on a build that has already failed.
export function checkPageIntegrity(kiss) {
  if (kiss.config.dev || stateOf(kiss).failures.list.length > 0) return
  const pages = stateOf(kiss)
    .build.stack.filter(
      (entry) =>
        entry.page?.hash && /\.html?$/i.test(entry.page.outputPath ?? ''),
    )
    .map((entry) => ({
      buildTo: entry.buildTo,
      html: fs.readFileSync(entry.page.outputPath, 'utf8'),
    }))
  const read = (/** @type {string} */ file) => {
    try {
      return fs.readFileSync(file)
    } catch {
      return null
    }
  }
  for (const { page, ref } of checkIntegrity({
    pages,
    buildDir: writeRoot(stateOf(kiss)),
    siteUrl: kiss.config.siteUrl,
    extensionLess: kiss.config.extensionLess,
    trailingSlash: kiss.config.links?.trailingSlash ?? true,
    read,
  })) {
    const error = new Error(
      `${ref} on ${toReportedPath(stateOf(kiss), page)} no longer matches its integrity attribute: kiss minified or purged it after the hash was taken. Name the file *.min.js or *.min.css so it is copied as written, set assets.minify: false, or take the hash of the file the build writes`,
    )
    kiss.logger.error(error.message)
    stateOf(kiss).failures.list.push({
      view: '<integrity>',
      buildTo: page,
      error,
    })
  }
}

export function purgeAssets(kiss) {
  if (kiss._purgeRun) return kiss._purgeRun
  kiss._purgeRun = (async () => {
    const purge = kiss.config.assets?.purge
    if (!purge || kiss.config.dev || stateOf(kiss).failures.list.length > 0)
      return
    try {
      const pages = stateOf(kiss).build.stack.filter(
        (entry) =>
          entry.page?.hash && /\.html?$/i.test(entry.page.outputPath ?? ''),
      )
      const results = await purgeStylesheets({
        purge,
        root: writeRoot(stateOf(kiss)),
        manifest: stateOf(kiss).assets.manifest,
        pages: pages.map((entry) => entry.page.outputPath),
        hash: Boolean(kiss.config.assets?.hash),
        minify: kiss.config.assets?.minify !== false,
        outputs: stateOf(kiss).assets.outputs,
      })
      for (const { name, from, to, before, after } of results) {
        if (to !== from)
          for (const entry of pages) await entry.page.replaceInOutput(from, to)
        kiss.logger.info(
          `Purged ${name}: ${(before / 1024).toFixed(1)} KB → ${(after / 1024).toFixed(1)} KB (${Math.round((100 * (before - after)) / Math.max(before, 1))}% removed)`,
        )
      }
      kiss._purgeResult = results
    } catch (error) {
      kiss.logger.error('Error purging CSS (config.assets.purge)')
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
        view: '<purge>',
        buildTo: null,
        error,
      })
    }
  })()
  return kiss._purgeRun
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
export function encodeImages(kiss) {
  if (kiss._imagesRun) return kiss._imagesRun
  kiss._imagesRun = (async () => {
    if (kiss.config.dev || stateOf(kiss).failures.list.length > 0) return
    const { images, imagesRefresh } = currentRun()
    const sweep = images
      ? { file: images, refresh: imagesRefresh === true }
      : null
    const recipe = kiss.config.assets.images
    // Resolved at construction, never against today's working directory.
    const cache = stateOf(kiss).site.imageCacheDir
    const variants = kiss._imageIndex.variants()
    const result = await encodeVariants({
      variants,
      root: writeRoot(stateOf(kiss)),
      cache,
      refresh: sweep?.refresh ?? false,
      warn: (message) => kiss.logger.warn(message),
    })
    for (const file of result.written)
      stateOf(kiss).assets.outputs.claim(file, 'images')
    const current = new Set(
      result.written.map((f) => stateOf(kiss).assets.outputs.key(f)),
    )
    for (const file of kiss._imageOutputs)
      if (!current.has(stateOf(kiss).assets.outputs.key(file))) {
        await fs.remove(file)
        stateOf(kiss).assets.outputs.release(file, 'images')
      }
    kiss._imageOutputs = new Set(result.written)
    for (const { source, error } of result.failures) {
      const pages = kiss._imageIndex.pagesUsing(source)
      kiss.logger.error(`Error encoding ${source}: ${error.message}`)
      stateOf(kiss).failures.list.push({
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
            assets: kiss._defaultAssetCopy?.sourceDir ?? null,
            copies: [...kiss._copySources],
            maxWidth: recipe.widths[recipe.widths.length - 1],
            failed: result.failures.length > 0,
            cacheSkipped: result.cacheSkipped,
          }),
        )}\n`,
      )
    if (variants.length === 0) return
    kiss._imagesResult = {
      requested: result.requested,
      encoded: result.encoded.length,
      cached: result.cached,
      cache: recipe.cache || null,
    }
    kiss.logger.info(
      `Images: ${result.requested} variant${result.requested === 1 ? '' : 's'}, ${result.cached} from the cache, ${result.encoded.length} encoded`,
    )
    if (result.encoded.length > 0 && !sweep && recipe.cache)
      kiss.logger.warn(
        `${result.encoded.length} image variant${result.encoded.length === 1 ? ' was' : 's were'} encoded that ${result.encoded.length === 1 ? 'is' : 'are'} not in the committed cache. Run \`npx kiss-ssg images <script>\` and commit ${recipe.cache}`,
      )
  })().catch((error) => {
    kiss.logger.error('Error encoding images')
    kiss.logger.warn(error)
    stateOf(kiss).failures.list.push({ view: '<images>', buildTo: null, error })
  })
  return kiss._imagesRun
}

// Header output in a kept folder (`cleanBuild: false`) that this run did not
// write: an earlier build's, which would stay live, or another instance's
// sharing the folder. kiss cannot tell which, so it warns and never deletes.
function warnStale(kiss, what, stale) {
  if (stale.length === 0) return
  const names = stale
    .map((name) =>
      name === '_headers' ? `kiss's ${what} block in _headers` : name,
    )
    .join(', ')
  kiss.logger.warn(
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
export function writeHostCacheHeaders(kiss) {
  if (kiss._cacheHeadersRun) return kiss._cacheHeadersRun
  kiss._cacheHeadersRun = (async () => {
    if (kiss.config.dev || stateOf(kiss).failures.list.length > 0) return
    try {
      const result = await writeCacheHeaders({
        config: kiss.config,
        root: writeRoot(stateOf(kiss)),
        manifest: stateOf(kiss).assets.manifest.toObject(),
        consentClient: kiss.config.consent ? consentClientName() : null,
        // The variants are content-named whatever `assets.hash` says, and
        // stay out of the asset manifest, so they are handed over as their
        // own list.
        images: kiss._imageIndex.variants().map((v) => v.path),
        outputs: stateOf(kiss).assets.outputs,
      })
      warnStale(kiss, 'cache headers', result.stale)
      if (result.status !== 'none') {
        kiss._cacheHeadersResult = {
          rules: result.rules,
          files: result.files,
          formats: result.formats,
          unset: result.unset,
          merged: result.merged,
        }
        if (result.uncovered.length > 0)
          kiss.logger.warn(
            `cache headers: kiss has no header file for ${result.uncovered.join(', ')} yet — ` +
              'set the hashed files to `public, max-age=31536000, immutable` in that host’s own config (the list is in cache-headers.json)',
          )
        for (const file of result.lookalikes)
          kiss.logger.warn(
            `cache headers: ${file} is not hashed, but its name matches the Firebase pattern for hashed files, so Firebase will cache it for a year — rename it`,
          )
      }
    } catch (error) {
      kiss.logger.error(
        `Error writing cache headers (config.cacheHeaders.format: ${JSON.stringify(kiss.config.cacheHeaders?.format ?? null)})`,
      )
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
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
        config: kiss.config,
        root: writeRoot(stateOf(kiss)),
        outputs: stateOf(kiss).assets.outputs,
      })
      warnStale(kiss, 'security headers', security.stale)
      if (security.status === 'none') return
      if (security.skipped.length > 0)
        kiss.logger.notice(
          `security headers: the site's _headers already sets ${security.skipped.join(', ')}, so kiss left ${security.skipped.length === 1 ? 'it' : 'them'} to the site`,
        )
      if (security.unset)
        kiss.logger.warn(
          'security headers: no host is set, so kiss wrote only security-headers.json — set `host` to write the host file',
        )
      if (security.uncovered.length > 0)
        kiss.logger.warn(
          `security headers: kiss has no header file for ${security.uncovered.join(', ')} yet — copy the headers in security-headers.json into that host's own config`,
        )
      if (security.formats.includes('firebase'))
        kiss.logger.notice(
          'security headers: merge security-headers.firebase.json into firebase.json. Firebase replaces HSTS on *.web.app; only a custom domain serves it',
        )
    } catch (error) {
      kiss.logger.error('Error writing security headers')
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
        view: '<security-headers>',
        buildTo: null,
        error,
      })
    }
  })()
  return kiss._cacheHeadersRun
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
// on replay, because `_replay()` ends in `complete()`.
//
// Dev builds write it too. Nothing serves `_redirects` locally, but it costs
// one small file and it keeps "what the build folder contains" from
// depending on the mode — unlike the link scan, which is skipped in dev
// because a scoped re-render has genuinely not rewritten every page.
export function writeAliasRedirects(kiss) {
  if (kiss._redirectsRun) return kiss._redirectsRun
  kiss._redirectsRun = writeRedirects(stateOf(kiss).build.stack, {
    config: writeConfig(stateOf(kiss)),
    logger: kiss.logger,
    outputs: stateOf(kiss).assets.outputs,
  })
    .then(({ status, files, formats, unset }) => {
      kiss._redirectsFormats = formats
      kiss._redirectsUnset = unset
      // `none` wrote nothing and claims nothing: the report's `file` stays
      // `null`, and a `_redirects` the site copied in from its assets folder
      // is still the build's own.
      if (status === 'none') return
      kiss._redirectsFiles = files
      // The upgrade case, and the one notice this block owes anybody. Before
      // `redirects.format` existed the only behaviour was `_redirects`, so a
      // site that has aliases and never chose a format would otherwise lose
      // its redirects in silence on upgrade — the failure the format block
      // was built to abolish, delivered by the block itself. An explicit
      // `'none'` or `[]` is a decision and says nothing.
      if (unset)
        kiss.logger.warn(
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
      const buildDir = writeRoot(stateOf(kiss))
      // The *first* host file, in `formats` order. With one format that is
      // the only one and `file` means what it meant in 2.3; with several it
      // is a lead rather than the whole answer, which is what `files` is
      // for. `null` when no host format ran at all.
      const hostFile = files.find(
        (path) => path !== `${buildDir}/redirects.json`,
      )
      kiss._redirectsPath = hostFile ?? null
      kiss._redirectsJsonPath = files.includes(`${buildDir}/redirects.json`)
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
      kiss.logger.error(
        `Error writing redirects (config.redirects.format: ${JSON.stringify(kiss._redirectsFormats)})`,
      )
      kiss.logger.warn(error)
      stateOf(kiss).failures.list.push({
        view: '<redirects>',
        buildTo: null,
        error,
      })
    })
  return kiss._redirectsRun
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
export function writeLearningPackages(kiss) {
  if (kiss._packagesRun) return kiss._packagesRun
  kiss._packagesRun = (async () => {
    const settings = kiss.config.packages
    if (settings === false) return
    const stack = stackForRecord(stateOf(kiss))
    if (
      !stack.some((entry) => typeof entry.page?.options?.package === 'string')
    )
      return
    if (kiss.config.dev) {
      if (!stateOf(kiss).lifecycle.packagesDevNoticed) {
        stateOf(kiss).lifecycle.packagesDevNoticed = true
        kiss.logger.notice(
          'learning packages are written by one-shot builds, not by dev or watch builds',
        )
      }
      return
    }
    if (stateOf(kiss).failures.list.length > 0) return
    const { packages, failures } = await writePackages(stack, {
      packages: settings,
      siteUrl: kiss.config.siteUrl ?? null,
      writeRoot: writeRoot(stateOf(kiss)),
      written: (file) =>
        stateOf(kiss).assets.outputs.files.has(
          stateOf(kiss).assets.outputs.key(file),
        ),
      outputs: stateOf(kiss).assets.outputs,
      logger: kiss.logger,
    })
    for (const message of failures) {
      kiss.logger.error(message)
      stateOf(kiss).failures.list.push({
        view: '<packages>',
        buildTo: null,
        error: new Error(message),
      })
    }
    kiss._packagesResult = packages
    // One line per zip in the build log, beside `Links:` and `Audit:`, named
    // by the build folder (an atomic build writes it in its staging folder
    // first), and a notice for each reference a package left outside.
    const inBuild = (file) =>
      path.relative(writeRoot(stateOf(kiss)), file).replaceAll('\\', '/')
    for (const pkg of packages ?? []) {
      const n = pkg.pages.length
      kiss.logger.info(
        `Package: ${kiss.config.folders.build}/${inBuild(pkg.file)}  ${pkg.title}  (${n} page${n === 1 ? '' : 's'}, ${pkg.files} files, ${packageSize(pkg.bytes)})`,
      )
      for (const ref of pkg.outside)
        kiss.logger.notice(
          `package outside: ${inBuild(ref.page)} -> ${ref.href} (${ref.reason.split(':')[0]})`,
        )
    }
  })().catch((error) => {
    kiss.logger.error('Error writing learning packages')
    kiss.logger.warn(error)
    stateOf(kiss).failures.list.push({
      view: '<packages>',
      buildTo: null,
      error,
    })
  })
  return kiss._packagesRun
}

// The last recorded build, or `null` — the baseline the `removed` finding is
// measured against.
//
// Gated on the **file**, never on `isRecorded()`: that answers "is there a
// `site-map.json`", which `_buildAikb()` has just written one line above, so
// on a site's very first `kiss-ssg aikb` it flips to true within this method
// while `last-build.json` does not exist yet either way. A record that cannot
// be read is no baseline rather than a build failure — the finding is
// advisory, and a corrupt file is not a reason to fail a site that built.
export function lastBuildRecord(kiss) {
  const folder = kiss.config.folders.aikb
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
    kiss.logger.debug(`Unreadable ${file}: ${err.message}`)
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
export function findRedirectChanges(kiss) {
  const buildDir = writeRoot(stateOf(kiss))
  // Re-collected rather than carried over from the write: the same pure
  // function over the same stack, so the two cannot disagree, and the count
  // stays right on a build where the write was skipped.
  const trailingSlash = kiss.config.links?.trailingSlash ?? true
  // The warning was said once, by `writeRedirects`; this call only records the
  // same refusals, so the report names what the log did.
  /** @type {{ alias: string, page: string, reason: string }[]} */
  const dropped = []
  const rules = collectAliases(stateOf(kiss).build.stack, {
    buildDir,
    trailingSlash,
    onDrop: (alias, entry, reason) =>
      dropped.push({ alias, page: droppedAliasPage(entry), reason }),
  })
  const previous = kiss._lastBuildRecord()
  const { removed, collisions, moved } = redirectFindings({
    rules,
    // `stackForRecord()`, not the raw stack: the ids the record carries are
    // the projected ones, so a default id withdrawn from two pages is `null`
    // on both sides and cannot pair with an explicit id of the same name in
    // the baseline. The one identity the report shows is the one the pairing
    // uses.
    currentPages: stackForRecord(stateOf(kiss))
      .filter((entry) => entry.page.options.generate !== false)
      .map((entry) => ({ buildTo: entry.buildTo, id: entry.id ?? null })),
    previousPages: previous,
    buildDir,
    trailingSlash,
    ids: kiss.config.ids,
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
    kiss.logger.notice(`removed without redirect: ${path}`)
  for (const move of moved)
    kiss.logger.notice(
      `moved without redirect: ${move.from} -> ${move.to} (${move.id})` +
        ` — add "${move.from}" to that page's aliases`,
    )
  for (const path of collisions)
    kiss.logger.notice(`alias collides with a page: ${path}`)
  return {
    file: kiss._redirectsPath,
    aliases: rules.length,
    // The resolved list, not just its length. It is the whole point of the
    // block: `_redirects` is one host's encoding of a portable fact, and a
    // site whose host reads a different one needs the fact, not the file.
    // Handed over as data so a deploy script can write firebase.json,
    // vercel.json or an nginx block from `kiss.report()` without parsing
    // anything kiss wrote — and so a format kiss has never heard of costs
    // nobody a change here.
    rules,
    json: kiss._redirectsJsonPath,
    formats: kiss._redirectsFormats,
    files: kiss._redirectsFiles,
    removed,
    collisions,
    moved,
    dropped,
  }
}
