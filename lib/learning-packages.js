// Learning packages, the first built-in extension
// (planning/plans/2026-12-02-extension-contract.md). Here: how
// `config.packages` is resolved, the check on a page's `package` option, the
// fact read from each member page, the `{{scormBridge}}` helper, the settle
// step that writes the zips, and that step's state. `lib/packages.js` and its
// siblings do the work; this file says where in a build each piece runs.
//
// Not here, and still core's: what naming a `package` does to a page
// elsewhere (`{{link}}` and consent in `handlebars-helpers.js`, the link scan
// and the audit through `build-finish.js`), the report's `packages` section
// and `check`'s diff (`build-report.js`, `check.js`), the defaults and the
// key's place (`config.js`), and where the step runs (`SETTLE_ORDER`,
// `extensions.js`).
//
// It imports only leaf modules (the contract's §2): anything it needs from
// core is handed in as an argument, so `config.js`, `build-finish.js` and
// `kiss-page.js` can each reach it through `lib/extensions.js` without a cycle.
import path from 'node:path'
import {
  PACKAGE_ID,
  extractReferences as extractPackageReferences,
  writePackages,
} from './packages.js'
import { scormBridgeScript } from './scorm-bridge.js'
import { schemaOf, throwFirst, validateSync } from './validation.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

/**
 * One build's packages state, reset with the build: the step's latch and
 * what it wrote.
 *
 * @typedef {Object} PackagesBuildState
 * @property {Promise<void>|null} run the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot write a zip twice
 * @property {import('./packages.js').PackageResult[]|null} result what the step wrote, `null` when no page is in a package, packaging is off, or the build failed
 */

/**
 * The instance's packages state, kept across builds.
 *
 * @typedef {Object} PackagesInstanceState
 * @property {boolean} devNoticed said once per instance: a dev build writes no packages
 */

const PACKAGE_FORMATS = ['imscp', 'scorm12']

/**
 * `config.packages` over its defaults, or `false`. Throws for a setting that
 * would otherwise be found only when the packages are written, after every
 * page: an unknown format, a `dir` that is not a string, a `title` that is not
 * a function, an `only` that is not a list of strings.
 *
 * @param {any} packages
 * @param {{ defaults: Readonly<import('./packages.js').KissPackages>, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T> }} tools
 * @returns {import('./packages.js').KissPackages|false}
 */
function resolvePackages(packages, { defaults, withoutUndefined }) {
  throwFirst(
    validateSync(
      packagesSchema(defaults, withoutUndefined),
      packages,
      'config.packages',
    ),
  )
  if (packages === false) return false
  return {
    ...defaults,
    ...withoutUndefined(packages === true ? {} : packages || {}),
  }
}

/**
 * `config.packages`'s schema, run through `lib/validation.js`: the settings
 * are checked over core's defaults, so it is made with them.
 *
 * @param {Readonly<import('./packages.js').KissPackages>} defaults
 * @param {<T extends Record<string, any>>(object: T) => Partial<T>} withoutUndefined
 */
function packagesSchema(defaults, withoutUndefined) {
  return schemaOf((/** @type {*} */ packages) => {
    if (packages === false) return null
    // Anything but settings, `true` or nothing is refused, not spread: a
    // string spreads as its character indices, so `'scorm12'` passed
    // validation and wrote IMS content packages.
    if (
      packages != null &&
      packages !== true &&
      (typeof packages !== 'object' || Array.isArray(packages))
    )
      return `config.packages must be an object of settings, true or false (received ${JSON.stringify(packages)}); for SCORM 1.2, packages: { format: 'scorm12' }`
    const merged = {
      ...defaults,
      ...withoutUndefined(packages === true ? {} : packages || {}),
    }
    const formats = [merged.format].flat()
    if (
      formats.length === 0 ||
      formats.some((f) => !PACKAGE_FORMATS.includes(f))
    )
      return `config.packages.format must be ${PACKAGE_FORMATS.map((f) => `'${f}'`).join(' or ')}, or a list of them (received ${JSON.stringify(merged.format)})`
    if (typeof merged.dir !== 'string')
      return `config.packages.dir must be a build-relative folder (received ${JSON.stringify(merged.dir)})`
    if (merged.title !== null && typeof merged.title !== 'function')
      return 'config.packages.title must be a function (id, pages) => string'
    if (
      merged.only !== null &&
      (!Array.isArray(merged.only) ||
        merged.only.some((id) => typeof id !== 'string'))
    )
      return `config.packages.only must be a list of package ids (received ${JSON.stringify(merged.only)})`
    if (typeof merged.schemas !== 'boolean')
      return `config.packages.schemas must be true or false (received ${JSON.stringify(merged.schemas)})`
    return null
  })
}

/**
 * A learning package's id names its zip and its manifest: a slug or nothing,
 * checked once at registration, where the page is known, rather than when
 * the packages are written and the page's options are one of many. Core's
 * wrapper (`lib/page-registry.js`) appends the view.
 *
 * @param {unknown} value the page's `package` option
 * @returns {string|null} the problem, or `null`
 */
function checkPackageId(value) {
  if (value == null) return null
  if (typeof value === 'string' && PACKAGE_ID.test(value)) return null
  return `package must be a slug (lower-case letters, digits and hyphens), got '${value}'`
}

/**
 * The settle step: one zip per package a page names, written beside
 * `_redirects`, for its reasons — files this build publishes, so inside the
 * staging folder before the swap, and read from where the pages were written.
 *
 * Skipped, with nothing to report, when no page is in a package, when
 * `config.packages` is `false`, and when the build has already failed (a
 * failed page is reported once, not again as a package that could not be
 * made). Skipped with one notice per instance in a dev build: a scoped
 * re-render re-runs no writer, so packages from a watch session would be
 * stale, and the one-shot build is the contract (CLAUDE.md § Rules). A package
 * that cannot be made fails the build as `<packages>`, as `<redirects>` does,
 * and nothing is written: an LMS should never be handed half a course.
 *
 * @param {Pick<BuildState, 'site'|'extensions'|'staging'|'failures'|'assets'|'build'>} state
 * @param {import('./extensions.js').StepContext} context
 */
function writeLearningPackages(
  state,
  { stackForRecord, writeRoot, packageSize },
) {
  const mine = state.build.extensions.packages
  const kept = state.extensions.packages
  if (mine.run) return mine.run
  mine.run = (async () => {
    const settings = state.site.config.packages
    if (settings === false) return
    const stack = stackForRecord(state)
    if (
      !stack.some((entry) => typeof entry.page?.options?.package === 'string')
    )
      return
    if (state.site.config.dev) {
      if (!kept.devNoticed) {
        kept.devNoticed = true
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
      if (entry.page?.facts?.references)
        references.set(
          path.posix.relative(
            root,
            path.resolve(entry.page.outputPath).replaceAll('\\', '/'),
          ),
          entry.page.facts.references,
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
    mine.result = packages
    // One line per zip in the build log, beside `Links:` and `Audit:`, named
    // by the build folder (an atomic build writes it in its staging folder
    // first), and a notice for each reference a package left outside.
    const inBuild = (/** @type {string} */ file) =>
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
  return mine.run
}

/** @type {import('./extensions.js').Extension} */
export const learningPackages = {
  name: 'packages',
  config: { key: 'packages', resolve: resolvePackages },
  pageOptions: { package: checkPackageId },
  pageFacts: [
    {
      // What the packager walks from a member page, so it need not read the
      // file back. Not in dev: no packages are written there. It does not
      // read config.packages (the contract's §4.3).
      name: 'references',
      wants: ({ dev, options }) => !dev && typeof options?.package === 'string',
      extract: (read) => extractPackageReferences(read),
    },
  ],
  // The SCORM 1.2 bridge, inline (AIKB/scorm-bridge.md): a page is complete
  // when its own script says so, or with complete="seen" when it is seen.
  helpers: (hbs, { logger }) => ({
    scormBridge(options) {
      const complete = options?.hash?.complete ?? 'manual'
      if (complete !== 'seen' && complete !== 'manual') {
        logger.error(
          `scormBridge's complete must be "seen" or "manual" (received ${JSON.stringify(complete)})`,
          '{{scormBridge}}',
        )
        return ''
      }
      return new hbs.SafeString(scormBridgeScript({ complete }))
    },
  }),
  steps: [{ name: 'packages', stage: 'finalise', run: writeLearningPackages }],
  state: {
    build: () => ({ run: null, result: null }),
    instance: () => ({ devNoticed: false }),
  },
  // The packages as written; `buildReport` maps them, on a failed build too.
  report: {
    key: 'packages',
    collect: (state) => state.build.extensions.packages.result,
  },
}
