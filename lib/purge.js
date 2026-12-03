// CSS purge, a built-in extension
// (planning/plans/2026-12-02-extension-contract.md, the 2026-12-03 move).
// Here: how `config.assets.purge` is resolved, the settle step that purges the
// stylesheets it names against the written pages, and that step's state.
// `lib/css-purge.js` does the work; this file says where in a build it runs.
//
// Not here, and still core's: the key's place and its default (`config.js`
// `DEFAULT_ASSETS`), where the step runs (`SETTLE_ORDER`, `extensions.js`),
// the integrity check that reads the purged bytes (`build-finish.js`), and
// `kiss-ssg css`, which imports `css-purge.js` itself (commands are a
// reserved slot).
//
// It imports only leaf modules (the contract's §2): anything it needs from
// core is handed in as an argument.
import { purgeStylesheets, resolvePurge } from './css-purge.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

/**
 * One build's purge state, reset with the build: the step's latch and what
 * it purged.
 *
 * @typedef {Object} PurgeBuildState
 * @property {Promise<void>|null} run the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot purge twice
 * @property {import('./css-purge.js').PurgeResult[]|null} result each stylesheet purged, `null` when the step did not run
 */

// Purges the stylesheets `assets.purge` names against the pages this build
// wrote (`lib/css-purge.js`), first of the settle path's writers: the pages
// are all on disk, and nothing that reads a stylesheet's name has run yet. A
// re-hashed stylesheet is followed by every page that linked the old name
// (`KissPage.replaceInOutput`), which also re-derives its hash and all four
// facts (`describeOutput`), so every later step and the report see the
// purged file. Not in dev: a scoped re-render would need the whole site's
// classes, and dev keeps the full CSS while it is edited.
// Not on a failed build. A failure fails the build, because the site asked
// for it by name: a purge that silently did nothing ships the whole file.
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @param {{ writeRoot: typeof import('./staging.js').writeRoot }} context
 */
function purgeAssets(state, { writeRoot }) {
  if (state.build.extensions.purge.run) return state.build.extensions.purge.run
  state.build.extensions.purge.run = (async () => {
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
      state.build.extensions.purge.result = results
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
  return state.build.extensions.purge.run
}

/** @type {import('./extensions.js').Extension} */
export const purge = {
  name: 'purge',
  config: {
    key: 'assets.purge',
    resolve: (supplied) => resolvePurge(supplied),
  },
  steps: [{ name: 'purge', stage: 'finalise', run: purgeAssets }],
  state: {
    build: () => ({ run: null, result: null }),
  },
}
