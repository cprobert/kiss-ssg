// Responsive image encoding, a built-in extension
// (planning/plans/2026-12-02-extension-contract.md, the 2026-12-03 move).
// Here: how `config.assets.images` is resolved, the settle step that encodes
// (or copies from the committed cache) the variants this build's `{{image}}`
// calls named, that step's state, and the variants the last encode wrote.
// `lib/images.js`, `lib/image-encode.js` and `lib/images-sweep.js` do the
// work; this file says where in a build it runs.
//
// Not here, and still core's until embeds move (their poster is drawn by the
// same code): `{{image}}` itself and `imageMarkup` (`handlebars-helpers.js`),
// the index the helper records into (`state.render.imageIndex`), the encode
// cache folder resolved at construction (`state.site.imageCacheDir`) and the
// check that it overlaps no site folder (`config.js`), the key's place and
// its default (`DEFAULT_ASSETS`), the report's `images` section
// (`build-report.js`), and `kiss-ssg images` (commands are a reserved slot).
//
// It imports only leaf modules (the contract's §2): anything it needs from
// core is handed in as an argument.
import fs from 'fs-extra'
import { resolveImages } from './images.js'
import { encodeVariants } from './image-encode.js'
import { sweepLine } from './images-sweep.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */

/**
 * One build's image state, reset with the build: the step's latch and the
 * report's counts.
 *
 * @typedef {Object} ImagesBuildState
 * @property {Promise<void>|null} run the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot encode twice
 * @property {import('./build-report.js').BuildImages|null} result the counts the report's `images` carries, `null` when no `{{image}}` was rendered or the encode did not run
 */

/**
 * The instance's image state, kept across builds.
 *
 * @typedef {Object} ImagesInstanceState
 * @property {Set<string>} outputs every variant the last encode wrote, absolute: the next one removes those no page asks for any more
 */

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
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'|'extensions'>} state
 * @param {{ writeRoot: typeof import('./staging.js').writeRoot }} context
 */
function encodeImages(state, { writeRoot }) {
  if (state.build.extensions.images.run)
    return state.build.extensions.images.run
  state.build.extensions.images.run = (async () => {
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
    for (const file of state.extensions.images.outputs)
      if (!current.has(state.assets.outputs.key(file))) {
        await fs.remove(file)
        state.assets.outputs.release(file, 'images')
      }
    state.extensions.images.outputs = new Set(result.written)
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
    state.build.extensions.images.result = {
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
  return state.build.extensions.images.run
}

/** @type {import('./extensions.js').Extension} */
export const images = {
  name: 'images',
  config: {
    key: 'assets.images',
    resolve: (supplied) => resolveImages(supplied),
  },
  steps: [{ name: 'images', stage: 'finalise', run: encodeImages }],
  state: {
    build: () => ({ run: null, result: null }),
    instance: () => ({ outputs: new Set() }),
  },
  // The encode's counts; `buildReport` nulls them on a failed build.
  report: {
    key: 'images',
    collect: (state) => state.build.extensions.images.result,
  },
}
