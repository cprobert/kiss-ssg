/**
 * The launch-readiness audit as a built-in extension (the contract plan's
 * move 2, 2026-12-04): how `config.audit` is resolved, the one per-page read
 * every written output gets (`outputFacts`), the settle step that decides the
 * findings, and the `audit` and `thirdParty` report sections. `lib/audit.js`
 * does the work; this file says where in a build it runs. Other extensions
 * contribute checks of their own (`auditChecks`), which the step is handed
 * through its context.
 *
 * Not here, and core's: the key's place and its default (`DEFAULT_AUDIT`,
 * `lib/config.js`), where the step runs (`SETTLE_ORDER`), the latch
 * (`state.build.results.audit`, which `lib/rebuild.js` resets before it
 * re-runs the step by name), and the report's path mapping and summary lines
 * (`lib/build-report.js`).
 *
 * An extension file: it imports only leaf modules, and what it needs of core
 * arrives in its step's and its report's context.
 */
import {
  CHECKS,
  auditBuild,
  extractPageFacts,
  thirdPartyOrigins,
} from './audit.js'
import { schemaOf, throwFirst, validateSync } from './validation.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */
/** @typedef {import('./config.js').KissAudit} KissAudit */

/**
 * `config.audit`'s schema, run through `lib/validation.js`. The shorthand and
 * the block are one key, so `true`, `false` and an object merged one level
 * deep over the default are taken, and anything else is refused rather than
 * read as truthy. An ignore entry that names no check is refused with every
 * valid id listed: a typo that silently ignored nothing would leave the
 * finding on every build while the author believed it switched off.
 *
 * @param {Readonly<KissAudit>} defaults
 * @param {<T extends Record<string, any>>(object: T) => Partial<T>} withoutUndefined
 */
function auditSchema(defaults, withoutUndefined) {
  return schemaOf((/** @type {*} */ audit) => {
    if (audit === undefined || audit === true || audit === false) return null
    if (!audit || typeof audit !== 'object' || Array.isArray(audit))
      return `config.audit must be true, false or an object like { check, ignore } (received ${JSON.stringify(audit)})`
    const merged = { ...defaults, ...withoutUndefined(audit) }
    if (!Array.isArray(merged.ignore))
      return `config.audit.ignore must be an array of check ids (received ${JSON.stringify(merged.ignore)})`
    for (const entry of merged.ignore)
      if (!CHECKS.includes(entry))
        return `config.audit.ignore: ${JSON.stringify(entry)} is not a check — valid ids are ${CHECKS.join(', ')}`
    // The type is checked here; whether a page has that id can only be known
    // once the build has run, so a name no page claims is the audit's to
    // report, as a finding, rather than the config's to throw.
    if (
      merged.privacyPage !== null &&
      (typeof merged.privacyPage !== 'string' || merged.privacyPage === '')
    )
      return `config.audit.privacyPage must be a page id (a non-empty string) or null (received ${JSON.stringify(merged.privacyPage)})`
    return null
  })
}

/**
 * `config.audit` as given, checked and filled in.
 *
 * @param {*} audit the `audit` key as supplied, `undefined` when absent
 * @param {{ defaults: Readonly<KissAudit>, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T> }} tools
 * @returns {KissAudit}
 */
function resolveAudit(audit, { defaults, withoutUndefined }) {
  throwFirst(
    validateSync(
      auditSchema(defaults, withoutUndefined),
      audit,
      'config.audit',
    ),
  )
  if (audit === undefined || audit === true)
    return { check: true, ignore: [...defaults.ignore], privacyPage: null }
  if (audit === false) return { check: false, ignore: [], privacyPage: null }
  const merged = { ...defaults, ...withoutUndefined(audit) }
  return { ...merged, ignore: [...merged.ignore] }
}

// Decides the launch-readiness findings for this build — `lib/audit.js` does
// the work; this only decides whether to run it and hands it the build's own
// pages. Every placement decision is the link scan's, for the link scan's
// reasons: the step right after it in `SETTLE_ORDER`, so the pages are still
// where they were written (staging, under `'atomic'` and under check);
// latched on `build.results.audit`; skipped in dev.
//
// One skip of its own: **a failed build is not audited.** A page that failed
// has no facts, so every site-level finding — no favicon link, no 404 page —
// could be a false one, and a list of them would bury the failures that are
// the real news. `build.results.audit` stays `null`, as it does under
// `config.audit.check: false`.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'build'>} state
 * @param {import('./extensions.js').StepContext} context
 * @param {{ quiet?: boolean }} [options]
 */
function runAudit(state, context, { quiet = false } = {}) {
  if (state.build.results.audit) return state.build.results.audit
  if (!state.site.config.audit?.check || state.site.config.dev) return null
  if (state.failures.list.length > 0) return null
  // `stackForRecord()`, not the raw stack: the ids are the ones the report
  // shows, so a default `privacy` two pages arrived at (and `{{link}}` would
  // refuse) finds no privacy page here either.
  const pages = context
    .stackForRecord(state)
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
          ? context.idSlugMismatch(entry.id, options.slug, entry.page.slug)
          : null,
        // A learning package's page is opened as its file by an LMS, so the
        // fragment and privacy checks resolve its links as the link scan does.
        package: options.package,
      }
    })
  const result = auditBuild({
    pages,
    buildDir: context.writeRoot(state),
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
    // The contributed checks (the consent manager's) read the declared
    // services (`AIKB/consent.md`).
    consent: state.site.config.consent ?? null,
    contributions: context.auditContributions(),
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
  // Under check the report is the list, as with the link scan: this log goes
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
  for (const line of context.auditLines({
    ...result,
    findings: result.findings.map((finding) => ({
      ...finding,
      page: context.toReportedPath(state, finding.page),
    })),
  }))
    state.site.logger.notice(line)
  return result
}

/** @type {import('./extensions.js').Extension} */
export const audit = {
  name: 'audit',
  config: { key: 'audit', resolve: resolveAudit },
  // Every written output, HTML or not, from the string as rendered: the read
  // the audit, `thirdParty` and the consent extension all take their facts
  // from, parked on `page.audit`.
  outputFacts: extractPageFacts,
  steps: [
    {
      name: 'audit',
      stage: 'verify',
      // Quiet while a watch rebuild is in flight, as the settle always ran
      // it; `lib/rebuild.js`'s re-run after its orphan sweep passes
      // `{ quiet: false }`, so that last verdict is logged.
      run: (state, context, options) => {
        runAudit(
          state,
          context,
          options ?? { quiet: Boolean(state.watch?.inFlight) },
        )
      },
    },
  ],
  report: [
    // The settle's own result, carried by `refreshReport()` too, so a
    // re-derived verdict keeps the audit the settle produced.
    { key: 'audit', collect: (state) => state.build.results.audit },
    // Derived on every assembly from the facts the pages parked at write
    // time: it reads no file, so a refresh costs a walk over the stack, and a
    // scoped re-render's new facts are seen. `buildReport` nulls it on a
    // failed build.
    {
      key: 'thirdParty',
      collect: (state, { stackForRecord }) =>
        thirdPartyOrigins({
          pages: stackForRecord(state)
            .filter((entry) => entry.page?.hash !== null && entry.page?.audit)
            .map((entry) => ({
              buildTo: entry.buildTo,
              facts: entry.page.audit,
            })),
          siteUrl: state.site.config.siteUrl ?? null,
        }),
    },
  ],
}
