// The registry of built-in extensions (planning/plans/2026-12-02-extension-contract.md
// §3): the one module that imports an extension file, and the one place the
// settle order is written down. Core reaches an extension only through the
// functions here, one per slot, each reading `BUILT_IN_EXTENSIONS` when it is
// called. Internal: no site registers an extension, and none of this is in
// GUIDE.md, llms.txt or the public types.
import { learningPackages } from './learning-packages.js'
import { purge } from './purge.js'
import { images } from './responsive-images.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

/**
 * What core hands an extension's settle step, so the extension file need not
 * import a core module (the contract's §2 leaf rule).
 *
 * @typedef {Object} StepContext
 * @property {typeof import('./page-registry.js').stackForRecord} stackForRecord
 * @property {typeof import('./staging.js').writeRoot} writeRoot
 * @property {typeof import('./build-report.js').packageSize} packageSize
 */

/**
 * @typedef {Object} ExtensionStep
 * @property {string} name its name in `SETTLE_ORDER`
 * @property {'finalise'|'verify'} stage
 * @property {(state: BuildState, context: StepContext) => Promise<unknown>|void} run its own latch and its own skip conditions are inside it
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
 * A built-in extension. Every slot is optional.
 *
 * @typedef {Object} Extension
 * @property {string} name
 * @property {{ key: string, resolve: (supplied: any, tools: { defaults: any, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T> }) => any }} [config] resolves a config key core declares; `key` is its path, dotted for a nested key (`'assets.purge'`), matched as a string
 * @property {Record<string, (value: unknown) => string|null>} [pageOptions] per page option, the problem with its value, or `null`
 * @property {PageFact[]} [pageFacts]
 * @property {(hbs: typeof import('handlebars'), context: { config: import('./config.js').KissConfig, logger: ReturnType<typeof import('./logger.js').createLogger> }) => void} [helpers]
 * @property {ExtensionStep[]} [steps]
 * @property {{ build?: () => object, instance?: () => object }} [state] each build's state (reset with the build) and the instance's (kept)
 * @property {ReportSection} [report]
 */

/** @type {readonly Extension[]} */
export const BUILT_IN_EXTENSIONS = Object.freeze([
  purge,
  images,
  learningPackages,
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
  'bannerRegistry',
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
 * @param {{ defaults: any, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T> }} tools
 */
export function resolveExtensionConfig(key, supplied, tools) {
  const owner = BUILT_IN_EXTENSIONS.find((ext) => ext.config?.key === key)
  if (!owner?.config) throw new Error(`no extension resolves config.${key}`)
  return owner.config.resolve(supplied, tools)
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
 * Registers every extension's helpers. `registerHandlebarsHelpers` calls it
 * at `scormBridge`'s position, so `kiss.handlebars.helpers` keeps its order.
 *
 * @param {typeof import('handlebars')} hbs
 * @param {{ config: import('./config.js').KissConfig, logger: ReturnType<typeof import('./logger.js').createLogger> }} context
 */
export function registerExtensionHelpers(hbs, context) {
  for (const ext of BUILT_IN_EXTENSIONS) ext.helpers?.(hbs, context)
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
  const owner = BUILT_IN_EXTENSIONS.find((ext) => ext.report?.key === key)
  if (!owner?.report) throw new Error(`no extension fills report.${key}`)
  return owner.report.collect(state, context)
}

/** @returns {ExtensionStep[]} every extension's settle steps */
export function extensionSteps() {
  return BUILT_IN_EXTENSIONS.flatMap((ext) => ext.steps ?? [])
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
