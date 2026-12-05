// The registry of built-in extensions (planning/plans/2026-12-02-extension-contract.md
// §3): the one module that imports an extension file, and the one place the
// settle order is written down. Core reaches an extension only through the
// functions here, one per slot, each reading `BUILT_IN_EXTENSIONS` when it is
// called. Internal: no site registers an extension, and none of this is in
// GUIDE.md, llms.txt or the public types.
import { learningPackages } from './learning-packages.js'
import { purge } from './purge.js'
import { images } from './responsive-images.js'
import { hosting } from './hosting.js'
import { consent } from './consent-manager.js'
import { audit } from './launch-audit.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

/**
 * What core hands an extension's settle step, so the extension file need not
 * import a core module (the contract's §2 leaf rule).
 *
 * @typedef {Object} StepContext
 * @property {typeof import('./page-registry.js').stackForRecord} stackForRecord
 * @property {typeof import('./staging.js').writeRoot} writeRoot
 * @property {typeof import('./staging.js').writeConfig} writeConfig the config with `folders.build` at the write root, which the redirects writer is handed
 * @property {typeof import('./build-report.js').packageSize} packageSize
 * @property {typeof import('./kiss-page.js').loadMinifier} loadMinifier the pages' own minifier, loaded once
 * @property {typeof import('./page-registry.js').idSlugMismatch} idSlugMismatch page identity's rule, for the audit's `id-slug-mismatch`
 * @property {typeof import('./staging.js').toReportedPath} toReportedPath a staging path as the report will carry it
 * @property {typeof import('./build-report.js').auditLines} auditLines the summary's own audit lines, so the log and `check --summary` cannot differ
 * @property {typeof auditContributions} auditContributions every extension's contributed audit checks
 * @property {typeof immutableFiles} immutableFiles every file an extension wrote this build that a host may cache for a year
 */

/**
 * A file an extension wrote that a host may cache for a year: its path,
 * build-relative, and the pattern a host that matches by path (Firebase)
 * names it by.
 *
 * @typedef {Object} ImmutableFile
 * @property {string} path build-relative, as the build wrote it
 * @property {string} pattern a regular expression over the `/`-rooted served path
 */

/**
 * @typedef {Object} ExtensionStep
 * @property {string} name its name in `SETTLE_ORDER`
 * @property {'finalise'|'verify'} stage
 * @property {(state: BuildState, context: StepContext, options?: { quiet?: boolean }) => Promise<unknown>|void} run its own latch and its own skip conditions are inside it; `options` only from `rerunStep`
 */

/**
 * A fact an extension reads from each written HTML page, in the one pass
 * `describeOutput` makes (`lib/kiss-page.js`).
 *
 * @typedef {Object} PageFact
 * @property {string} name the key under `page.facts`
 * @property {(page: { dev: boolean, options: Record<string, any>|undefined }) => boolean} wants whether this page needs it
 * @property {(read: string) => unknown} extract from the bytes as a read of the file gives them back (the UTF-8 round trip)
 */

/**
 * What core hands an extension's report `collect`.
 *
 * @typedef {Object} ReportContext
 * @property {typeof import('./page-registry.js').stackForRecord} stackForRecord
 */

/**
 * An extension's section of the build report: the raw value core puts at
 * `key`. Core keeps the key's position, the mapping out of staging, the
 * failure rule and the summary lines (`lib/build-report.js`, which imports
 * no extension, so no command loads one).
 *
 * @typedef {Object} ReportSection
 * @property {string} key the report key it fills
 * @property {(state: Pick<BuildState, 'site'|'build'>, context: ReportContext) => unknown} collect read at every assembly of the report, `refreshReport()` included
 */

/**
 * What `{{image}}`'s markup reads of the build. Functions, never snapshots:
 * the build root and the recipe are read at each call.
 *
 * @typedef {Object} ImageDeps
 * @property {(name: string) => ({ file: string, emitted: string }|null)} locate the copied file a template's path names, absolute, and its build-relative output; `null` when no copy emitted it
 * @property {() => import('./images.js').KissImages} recipe `assets.images`
 * @property {ReturnType<typeof import('./images.js').createImageIndex>} index
 */

/**
 * What core hands the helpers of every extension, from
 * `registerHandlebarsHelpers`. Functions read live where the value changes
 * across builds: helpers are registered once per instance.
 *
 * @typedef {Object} HelperContext
 * @property {import('./config.js').KissConfig} config
 * @property {ReturnType<typeof import('./logger.js').createLogger>} logger
 * @property {(options: any) => string} askedBy `view / served path`, for a message that can be acted on
 * @property {(id: string) => ({ entry: any }|{ withdrawn: true, views: string[] }|null)} lookupPage the page registry, live
 * @property {ReturnType<typeof import('./asset-manifest.js').createAssetManifest>} assets what each asset copy emitted
 * @property {ImageDeps} [images] what `{{image}}` reads of the build; absent for a caller with no build, and the provider builds a default
 * @property {Record<string, object>} [extensions] the instance's extension state, `state.extensions`; absent for a caller with no build state, which gets a fresh one
 */

/**
 * The context an extension's `helpers` receives: core's, its own instance
 * state, and what every extension provides.
 *
 * @typedef {HelperContext & { state: any, provided: Record<string, any> }} ExtensionHelperContext
 */

/**
 * What `config.js` hands an extension's config resolver: core's default for
 * the key where it has one, `withoutUndefined`, and `resolved`, the config as
 * resolved so far, read-only, for a key derived from another (`embeds`, from
 * the resolved `consent`).
 *
 * @typedef {{ defaults?: any, withoutUndefined?: <T extends Record<string, any>>(object: T) => Partial<T>, resolved?: Record<string, any> }} ConfigTools
 */

/**
 * One config key an extension resolves. `key` is its path, dotted for a
 * nested key (`'assets.purge'`), matched as a string.
 *
 * @typedef {Object} ConfigKey
 * @property {string} key
 * @property {(supplied: any, tools: ConfigTools) => any} resolve
 */

/**
 * A built-in extension. Every slot is optional.
 *
 * @typedef {Object} Extension
 * @property {string} name
 * @property {ConfigKey|ConfigKey[]} [config] resolves a config key core declares, or several
 * @property {Record<string, (value: unknown) => string|null>} [pageOptions] per page option, the problem with its value, or `null`
 * @property {PageFact[]} [pageFacts]
 * @property {((output: string) => string|null)[]} [pageChecks] each a problem with a rendered HTML page's bytes, before anything is added to them, or `null`; core appends the view and fails the page, or warns in dev
 * @property {Record<string, (hbs: typeof import('handlebars'), context: HelperContext) => unknown>} [provides] a capability other extensions' helpers use, built once before any helper and handed to all of them as `context.provided[name]`
 * @property {(hbs: typeof import('handlebars'), context: ExtensionHelperContext) => Record<string, import('handlebars').HelperDelegate>} [helpers] its helpers by name; the registry registers them in `HELPER_ORDER`
 * @property {ExtensionStep[]} [steps]
 * @property {{ build?: () => object, instance?: () => object }} [state] each build's state (reset with the build) and the instance's (kept)
 * @property {ReportSection|ReportSection[]} [report] one report section, or several (the audit fills `audit` and `thirdParty`)
 * @property {import('./audit.js').AuditContribution} [auditChecks] checks it contributes to the launch-readiness audit, each id already in `CHECKS`
 * @property {(state: BuildState) => ImmutableFile[]} [immutableFiles] the files it wrote this build that a host may cache for a year (the consent client), for the cache headers
 * @property {(html: string, outputPath: string) => any} [outputFacts] the one per-page read every written output gets, HTML or not, parked on `page.audit`; exactly one extension fills it (the audit)
 */

/** @type {readonly Extension[]} */
export const BUILT_IN_EXTENSIONS = Object.freeze([
  purge,
  images,
  hosting,
  learningPackages,
  consent,
  audit,
])

/**
 * Every settle step, core's and each extension's, in the order `complete()`
 * walks them (`lib/build-finish.js` builds `SETTLE_STEPS` from it). Names, not
 * functions, so a person reads the whole order here.
 */
export const SETTLE_ORDER = Object.freeze([
  // The CSS purge (`lib/purge.js`) first of all: every page is written, and
  // nothing that reads a stylesheet's name (the links, the audit, the cache
  // headers, the report) has run yet.
  'purge',
  // The image variants `{{image}}` named (`lib/responsive-images.js`),
  // encoded or copied from the committed cache: files this build publishes,
  // so before the cache headers that make them immutable, the packages that
  // carry them, and the link scan and audit that read them.
  'images',
  'redirects',
  // The consent banner registry (`lib/consent-manager.js`), for `_redirects`'
  // reason: a file this build publishes, inside the staging folder before
  // the swap.
  'bannerRegistry',
  // The consent client's cached file, for the same reason; before the link
  // scan, so every page's reference to it resolves, and before the cache
  // headers, which read its name.
  'consentClient',
  'cacheHeaders',
  'integrity',
  // The learning packages, for `_redirects`' reasons: files this build
  // publishes, so inside the staging folder before the swap, and read from
  // where the pages were written. After the redirects, so a redirects failure
  // is the one failure reported; the writer skips a build that has already
  // failed. After integrity, which checks the bytes before they are carried.
  'packages',
  'links',
  'audit',
])

/**
 * The resolved value of a config key an extension owns.
 *
 * @param {string} key
 * @param {unknown} supplied the site's value for it
 * @param {ConfigTools} tools
 */
export function resolveExtensionConfig(key, supplied, tools) {
  const owner = BUILT_IN_EXTENSIONS.flatMap((ext) =>
    ext.config ? [ext.config].flat() : [],
  ).find((entry) => entry.key === key)
  if (!owner) throw new Error(`no extension resolves config.${key}`)
  return owner.resolve(supplied, tools)
}

/**
 * The first problem any extension finds with a page's options, or `null`.
 *
 * @param {Record<string, any>} options
 * @returns {string|null}
 */
export function pageOptionProblem(options) {
  for (const ext of BUILT_IN_EXTENSIONS)
    for (const [option, check] of Object.entries(ext.pageOptions ?? {})) {
      const problem = check(options[option])
      if (problem !== null) return problem
    }
  return null
}

/**
 * The first problem any extension's page check finds with a rendered HTML
 * page's bytes, or `null`. `lib/kiss-page.js` appends the view and fails the
 * page, or warns in dev.
 *
 * @param {string} output
 * @returns {string|null}
 */
export function pageCheckProblem(output) {
  for (const ext of BUILT_IN_EXTENSIONS)
    for (const check of ext.pageChecks ?? []) {
      const problem = check(output)
      if (problem !== null) return problem
    }
  return null
}

/**
 * The facts this page needs read from its written bytes.
 *
 * @param {{ dev: boolean, options: Record<string, any>|undefined }} page
 * @returns {PageFact[]}
 */
export function wantedPageFacts(page) {
  return BUILT_IN_EXTENSIONS.flatMap((ext) => ext.pageFacts ?? []).filter(
    (fact) => fact.wants(page),
  )
}

/**
 * Every extension helper's name, in the order it is registered.
 * `kiss.handlebars.helpers` is public and its key order follows registration,
 * so this is the order the helpers had when core registered them, after
 * `env`. One exception the list cannot move: handlebars-layouts registers an
 * `embed` before any of kiss's helpers, and kiss's `{{embed}}` overrides it,
 * so that key keeps layouts' place.
 */
export const HELPER_ORDER = Object.freeze([
  'scormBridge',
  'consentHead',
  'consentBanner',
  'consentScript',
  'image',
  'embed',
  'consentSettings',
  'consentTable',
  'consentRecord',
])

/**
 * Registers every extension's helpers, in `HELPER_ORDER`.
 * `registerHandlebarsHelpers` calls it after `env`, where these helpers always
 * were. The capabilities extensions provide are built first, once, and handed
 * to every extension's helpers.
 *
 * @param {typeof import('handlebars')} hbs
 * @param {HelperContext} context
 */
export function registerExtensionHelpers(hbs, context) {
  const instance = context.extensions ?? freshExtensionInstanceState()
  /** @type {Record<string, any>} */
  const provided = {}
  for (const ext of BUILT_IN_EXTENSIONS)
    for (const [name, make] of Object.entries(ext.provides ?? {}))
      provided[name] = make(hbs, context)
  /** @type {Record<string, import('handlebars').HelperDelegate>} */
  const helpers = {}
  for (const ext of BUILT_IN_EXTENSIONS)
    Object.assign(
      helpers,
      ext.helpers?.(hbs, { ...context, state: instance[ext.name], provided }),
    )
  for (const name of HELPER_ORDER)
    if (helpers[name]) hbs.registerHelper(name, helpers[name])
}

/**
 * The raw value of the report key an extension fills.
 *
 * @param {string} key
 * @param {Pick<BuildState, 'site'|'build'>} state
 * @param {ReportContext} context
 * @returns {unknown}
 */
export function collectReportSection(key, state, context) {
  const section = BUILT_IN_EXTENSIONS.flatMap((ext) =>
    ext.report === undefined ? [] : [ext.report].flat(),
  ).find((s) => s.key === key)
  if (!section) throw new Error(`no extension fills report.${key}`)
  return section.collect(state, context)
}

/**
 * The one per-page read, from the extension that fills `outputFacts` (the
 * audit's `extractPageFacts`), for `lib/kiss-page.js`'s `describeOutput` to
 * park on `page.audit`. Throws when none fills it: a `null` would silently
 * empty the audit, `thirdParty` and the consent record.
 *
 * @param {string} html
 * @param {string} outputPath
 */
export function outputFacts(html, outputPath) {
  const owner = BUILT_IN_EXTENSIONS.find((ext) => ext.outputFacts)
  if (!owner?.outputFacts) throw new Error('no extension fills outputFacts')
  return owner.outputFacts(html, outputPath)
}

/** @returns {ExtensionStep[]} every extension's settle steps */
export function extensionSteps() {
  return BUILT_IN_EXTENSIONS.flatMap((ext) => ext.steps ?? [])
}

/**
 * Every extension's contributed audit checks (its `auditChecks` slot), for
 * the audit to run beside its own.
 *
 * @returns {import('./audit.js').AuditContribution[]}
 */
export function auditContributions() {
  return BUILT_IN_EXTENSIONS.flatMap((ext) =>
    ext.auditChecks ? [ext.auditChecks] : [],
  )
}

/**
 * Every file any extension declares it wrote this build that a host may
 * cache for a year, in `BUILT_IN_EXTENSIONS` order: what the hosting
 * extension's cache-header step reads, so it reads no other extension's
 * state.
 *
 * @param {BuildState} state
 * @returns {ImmutableFile[]}
 */
export function immutableFiles(state) {
  return BUILT_IN_EXTENSIONS.flatMap((ext) => ext.immutableFiles?.(state) ?? [])
}

/**
 * Each extension's state for one build, by name: built by `freshBuild()`, so a
 * replay resets it.
 *
 * @returns {Record<string, object>}
 */
export function freshExtensionBuildState() {
  /** @type {Record<string, object>} */
  const fresh = {}
  for (const ext of BUILT_IN_EXTENSIONS)
    if (ext.state?.build) fresh[ext.name] = ext.state.build()
  return fresh
}

/**
 * Each extension's state for one instance, by name: built once, outside the
 * build's reset.
 *
 * @returns {Record<string, object>}
 */
export function freshExtensionInstanceState() {
  /** @type {Record<string, object>} */
  const fresh = {}
  for (const ext of BUILT_IN_EXTENSIONS)
    if (ext.state?.instance) fresh[ext.name] = ext.state.instance()
  return fresh
}
