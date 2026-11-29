import fs from 'fs-extra'
import path from 'node:path'
import Handlebars from 'handlebars' // https://handlebarsjs.com/
import layouts from 'handlebars-layouts' // https://www.npmjs.com/package/handlebars-layouts
import MarkdownIt from 'markdown-it'
import utils from './utils.js'
import { createLogger } from './logger.js'
import { resolveConfig, foldersToEnsure, redactFetchHeaders } from './config.js'
import { registerHandlebarsHelpers } from './handlebars-helpers.js'
import { registerPartials, setupTransforms } from './partials.js'
import { DependencyGraph } from './dependency-graph.js'
import { copyAssetFolder } from './asset-copy.js'
import {
  idIndexFor,
  logViewStats,
  lookupPage,
  prepareMultiplePages,
  preparePage,
  registerPage,
  scanPages,
  stackForRecord,
} from './page-registry.js'
import { createPipeline } from './pipeline.js'
import { createAssetManifest } from './asset-manifest.js'
import { OutputRegistry } from './output-registry.js'
import {
  renderFirebaseRedirects,
  renderHtaccessRedirects,
  renderRedirects,
  renderRedirectsJson,
  renderVercelRedirects,
} from './redirects.js'
import {
  closed,
  currentRun,
  register,
  released,
  settled,
  track,
} from './run-state.js'
import {
  buildAikb,
  finishBuild,
  findRedirectChanges,
  lastBuildRecord,
  refreshReport,
  reportInputs,
  runAudit,
  runLinkCheck,
  writeAliasRedirects,
  writeBannerRegistry,
  writeConsentClient,
  writeHostCacheHeaders,
  writeLearningPackages,
  purgeAssets,
  checkPageIntegrity,
  encodeImages,
} from './build-finish.js'
import { createImageIndex } from './images.js'
import {
  renderCacheHeadersJson,
  renderFirebaseCacheHeaders,
  renderHeadersBlock,
} from './cache-headers.js'
import {
  builtAssetPath,
  handleChange,
  rebuildEntries,
  reload,
  replaySession,
  requestRebuild,
  requestReplay,
  runRebuildQueue,
  startWatching,
} from './rebuild.js'
import { loadSiteHelpers } from './site-helpers.js'
import { writeSitemap } from './sitemap.js'
import { writeLlms } from './llms.js'
import { feedFileName, writeFeed } from './feed.js'
import { writeRobots } from './robots.js'
import { splitDocument, parseHtml, findTag } from './html-split.js'
import { preloadMinifier } from './kiss-page.js'
import { linkDevServer, startDevServer } from './dev-server.js'
import {
  abandonStaging,
  discardStaging,
  promote,
  removeStaging,
  renameForPromote,
  restorePrevious,
  stagedPath,
  stagingLogger,
  stagingSiblings,
  swapIn,
  sweepStaleSiblings,
  toReportedPath,
  writeConfig,
  writeRoot,
} from './staging.js'

// The two refusals of spec § 4.3: a script's own `dev` that contradicts the
// command that runs it. Named for the script Node ran, as the author typed it.
/**
 * @param {'build'|'dev'} command
 * @returns {string}
 */
const devRefusal = (command) => {
  const script = path.basename(process.argv[1] ?? 'router.js')
  return command === 'build'
    ? `kiss-ssg build: ${script} passes dev: true, so nothing was built.\nPass the arguments that make it a build (kiss-ssg build ${script} production), or run kiss-ssg dev.`
    : `kiss-ssg dev: ${script} passes dev: false, so no dev server was started over it.\nKeep the script's own flag and pass it (kiss-ssg dev ${script} --dev), or remove the \`dev\` key\nand, in the same edit, move anything else the script chose from that flag to Kiss.mode.`
}

// A whole-site replay sweeps `_failures` and rebuilds the list as it re-runs
// the work — which is honest only for the work it actually re-runs. It re-runs
// every page, every controller, every callback and the redirects. It does not
// re-import the helpers entry, it does not restart the dev server, and it
// recompiles the stylesheets only when an `assets.pipeline` step is configured
// (the ordinary site has none). Those three were cleared and never said again,
// so a site whose `site.scss` would not compile went green on the next
// controller save with nothing fixed — `report().ok` true, `ok` in the report
// file, and no CSS in the build. The red line had scrolled past minutes
// earlier. So the replay carries them instead.
//
// Carrying cannot strand one either, because each is cleared by its own
// producer when that producer runs again: `copyAssets` clears the failures of
// the copy it is redoing (by the prefix that names that copy, so a second
// asset root keeps its own), and `_loadHelpers` clears `<site helpers>` before
// it reports the new attempt. The edit that fixes the file is what runs the
// producer. `<dev server>` has no second attempt at all — nothing restarts it
// — which is precisely why dropping it was wrong.
//
// `<pipeline…>` is deliberately NOT carried: it exists only on a site that has
// configured steps, and that is exactly the site whose replay re-runs them.
//
// The decision is recorded on `_carriedFailures` — a WeakSet holding the very
// failure objects their producers marked — rather than taken by matching the
// `view` string. The first version tested `view.startsWith('<sass: ')`, and
// `view` is not an engine sentinel for every failure: for an inline template
// it is the TEMPLATE TEXT (`KissPage`), which the author writes. A page
// registered as `view: '<sass: x> {{custom "y"}}'` whose helper threw once
// recorded a failure no replay would ever drop — permanent, while the page
// rendered perfectly. Contrived as a literal, but the shape is not: a carry
// decision taken by pattern-matching a display string is being taken on user
// data. A WeakSet decides it at the one place that knows (the push), needs no
// pruning, and keeps `_failures` entries exactly the documented
// `{ view, buildTo, error }` shape that `err.failures` hands out.

// The error for an output the build asked for and a writer skipped because an
// input is missing: what is missing, and the two ways out.
/**
 * @param {string} status the writer's `no-site-url`, `no-title` or `no-summary`
 * @param {string} file the output's file name
 * @param {string} method the Kiss method that asked for it
 * @returns {Error}
 */
const outputInputError = (status, file, method) => {
  const need =
    status === 'no-site-url'
      ? 'config.siteUrl: set siteUrl in the Kiss config'
      : status === 'no-title'
        ? `options.title: pass { title } to .${method}()`
        : `options.summary: pass { summary } to .${method}()`
  return new Error(`${file} needs ${need}, or remove .${method}()`)
}

/** @typedef {import('./build-report.js').BuildReport} BuildReport */
/** @typedef {import('./build-report.js').BuildPage} BuildPage */
/** @typedef {import('./build-report.js').BuildAsset} BuildAsset */
/** @typedef {import('./build-report.js').BuildReportFailure} BuildReportFailure */
/** @typedef {import('./build-report.js').BuildPipelineStep} BuildPipelineStep */
/** @typedef {import('./build-report.js').BuildAikb} BuildAikb */
/** @typedef {import('./build-report.js').BuildLinks} BuildLinks */
/** @typedef {import('./build-report.js').BuildBrokenLink} BuildBrokenLink */
/** @typedef {import('./build-report.js').BuildRedirects} BuildRedirects */
/** @typedef {import('./build-report.js').BuildRobots} BuildRobots */
/** @typedef {import('./aikb.js').SiteMap} SiteMap */
/** @typedef {import('./pipeline.js').PipelineStep} PipelineStep */
/** @typedef {import('./config.js').KissConfig} KissConfig */
/** @typedef {import('./config.js').KissConfigInput} KissConfigInput */
/** @typedef {import('./config.js').KissFolders} KissFolders */

/**
 * The documented options of one page. Only `view` is required. Any key not
 * listed here is allowed too — `PageOptions` adds an index signature for them —
 * and reaches the template as top-level render context.
 *
 * @typedef {Object} PageOptionsKnown
 * @property {string} view a `.hbs` filename relative to `config.folders.pages`, or a template string
 * @property {string} [id] this page's identity, what `{{link "<id>"}}` resolves. Default: the view's route without its extension (`blog/listing.hbs` → `blog/listing`); on a `.pages()` fan-out the registration's `id` is the *prefix* its items' default ids use (`<prefix>/<slug>`) and a *record*'s own `id` wins outright, the way `aliases` belongs to the record. An inline template and a `generate: false` page have no id
 * @property {any} [model] a `.json` filename, a models folder name, an `http(s)://` URL, a plain object or an array — and the resolved data itself by the time a controller sees it
 * @property {string|KissController} [controller] a `.js` filename relative to `config.folders.controllers`, or the function itself
 * @property {string} [title] filled from `model.title` when the model has one and this is unset
 * @property {string} [description]
 * @property {string} [path] output folder, inferred from `view` when omitted
 * @property {string} [slug] output filename, inferred from `view` when omitted
 * @property {string} [ext] output extension, default `html`
 * @property {boolean} [generate] `false` skips building this one page entirely
 * @property {KissConfigInput} [config] per-page config overrides, merged over the site config for this page alone
 * @property {boolean} [ignoreSitemap] keep this page out of `sitemap.xml`
 * @property {string} [sitemapPriority] omitted from the XML unless set (Google ignores it)
 * @property {string} [sitemapChangefreq] omitted from the XML unless set (Google ignores it)
 * @property {string} [sitemapLastmod] the page's `<lastmod>`, written as given; without it the page's `updated`, then its `date`, and otherwise no `<lastmod>` at all
 * @property {Date|number|string} [updated] when the page last changed; the sitemap's `<lastmod>` before `date`, read from the options and then the model
 * @property {boolean} [ignoreLlms] keep this page out of `llms.txt`
 * @property {string} [llmsSection] the `llms.txt` section this page is listed under, overriding its path
 * @property {boolean} [ignoreFeed] keep this page out of the `.feed()` document
 * @property {Date|number|string} [date] the page's date; `.feed()` orders by it and leaves out a page without one (the field name is `.feed()`'s `dateField`)
 * @property {string} [package] the learning package this page is a member of, a lowercase slug (`espresso-basics`); the page then needs an `id`, which its package identifiers are made from (GUIDE.md § Learning packages)
 * @property {string} [packageSection] the heading this page is grouped under in its package's table of contents
 * @property {string[]} [aliases] old URL paths this page now answers (`['/old-slug']`); each becomes one `301` line in `<build>/_redirects`. On a `.pages()` fan-out it belongs to the *record*, not to the registration
 */

/**
 * The options `.page()` takes: {@link PageOptionsKnown} plus any extra keys of
 * your own, which the page renders with.
 *
 * @typedef {PageOptionsKnown & Record<string, any>} PageOptions
 */

/**
 * The options `.pages()` takes. Identical to {@link PageOptions}: the fan-out
 * requirement is that the model *resolves* to an array — a `.json` file or
 * models folder holding one, a URL that returns one, or an array passed
 * directly — which is a property of the resolved data, not of the option.
 *
 * @typedef {PageOptions} PagesOptions
 */

/**
 * What a controller returns: any subset of the page's options, merged over
 * them. Returning nothing leaves the options as they were.
 *
 * @typedef {Partial<PageOptionsKnown> & Record<string, any>} PageOptionsPatch
 */

/**
 * A page's controller, run once its model has resolved and before the page is
 * prepared. Synchronous: the patch is spread over the options as it is
 * returned, so a promise would be spread rather than awaited. A controller that
 * throws fails that page and makes `complete()` reject.
 *
 * @callback KissController
 * @param {PageOptions} options the page's options, with `model` resolved
 * @returns {PageOptionsPatch|void}
 */

/**
 * One entry of the array `.generate()` and `.complete()` hand back: one
 * resolved model, in registration order. The default asset copy is
 * queued first, so entry 0 is that copy rather than your first page — look
 * models up with `.getModelByID()` instead of by position.
 *
 * @typedef {Object} BuildDatum
 * @property {string} [id] the model filename or URL; an object model gets a hash, a page with no model has no id
 * @property {any} data the resolved model, or `null` when it failed to resolve
 * @property {Error} [error] why the model failed to resolve
 */

/** @typedef {BuildDatum[]} BuildData */

/**
 * One thing that failed to build. `buildTo` is `null` when the failure happened
 * before the page had an output path — a controller, a `.pages()` item, a
 * `generate`/`sitemap` callback, or the dev server.
 *
 * @typedef {Object} BuildFailure
 * @property {string} view
 * @property {string|null} buildTo
 * @property {Error} error
 */

/**
 * What `complete()` rejects with when anything failed to build: an
 * `AggregateError` over the underlying errors, carrying the whole list on
 * `failures` and the same build as data on `report`.
 *
 * @typedef {AggregateError & { failures: BuildFailure[], report: BuildReport }} BuildError
 */

/**
 * One `<url>` of the sitemap, as handed to `.sitemap()`'s callback.
 *
 * @typedef {Object} SitemapUrl
 * @property {string} loc
 * @property {string} [lastmod] only when the page states a date (`sitemapLastmod`, `updated` or `date`)
 * @property {string} [priority] only when the page sets `sitemapPriority`
 * @property {string} [changefreq] only when the page sets `sitemapChangefreq`
 */

/**
 * @typedef {Object} SitemapOptions
 * @property {boolean} [overwrite] default `true`; `false` leaves an existing `sitemap.xml` alone
 */

/**
 * The options `.llms()` takes. `title` and `summary` are required — without
 * either, the build fails with that named, exactly as it does for a sitemap
 * with no `siteUrl`.
 *
 * @typedef {Object} LlmsOptions
 * @property {string} title the site's name — the file's `# ` heading
 * @property {string} summary what the site is, as a `> ` blockquote: the text itself, or a path (relative to `process.cwd()`) to a `.md`/`.txt` file holding it
 * @property {string} [notes] a trailing `## Notes` section; same text-or-file rule as `summary`
 * @property {Record<string, string>} [sections] top-level path segment → section heading (`{ courses: 'Courses' }`); the key `root` names the section holding pages with no path (default `Pages`). An unmapped segment is title-cased.
 * @property {boolean} [overwrite] default `true`; `false` leaves an existing `llms.txt` alone
 */

/**
 * The options `.feed()` takes. `title` is required — without it the build
 * fails with that named, exactly as it does for a sitemap with no `siteUrl`.
 *
 * @typedef {Object} FeedOptions
 * @property {string} title the feed's `<title>` — the site's name, or the section's
 * @property {string} [description] the feed's `<description>`
 * @property {string} [section] a top-level `path` segment to include (`'blog'`); omit for every page
 * @property {number} [limit] default `20`; how many items the feed carries, newest first
 * @property {string} [filename] default `feed.xml`, relative to `config.folders.build`
 * @property {string} [dateField] default `'date'`; the page option (or model field) each item's date is read from
 * @property {boolean} [overwrite] default `true`; `false` leaves an existing feed file alone
 */

/**
 * @typedef {Object} WatchOptions
 * @property {string} [entry] the script whose own change triggers a whole-site rebuild; defaults to `process.argv[1]`
 */

/**
 * A site. Everything is driven from one instance: `.page()`/`.pages()`/`.scan()`
 * queue pages, `.generate()` renders them, `.complete()` resolves once the whole
 * build has settled (and rejects if any part of it failed).
 */
class Kiss {
  // Every named export of this module, again as a static on the class. A
  // CommonJS build script's `require('kiss-ssg')` returns the class and
  // nothing else (`export { Kiss as 'module.exports' }` below), so a named
  // export it cannot reach as `Kiss.<name>` it cannot reach at all: a router
  // that builds an `id` from a slug needed `toSlug` and had to copy it
  // (diploma-msc, 2026-11-05). `test/integration/esm.test.js` fails a named
  // export that is missing here.
  /** The string and path helpers (`toSlug`, `toTitleCase`, …), as `import { utils }` gives them. */
  static utils = utils
  /** The redirect and cache-header renderers, for a `format` writer function. */
  static renderRedirects = renderRedirects
  static renderRedirectsJson = renderRedirectsJson
  static renderFirebaseRedirects = renderFirebaseRedirects
  static renderVercelRedirects = renderVercelRedirects
  static renderHtaccessRedirects = renderHtaccessRedirects
  static renderCacheHeadersJson = renderCacheHeadersJson
  static renderHeadersBlock = renderHeadersBlock
  static renderFirebaseCacheHeaders = renderFirebaseCacheHeaders
  /** The markup decomposition, for converting a single-file site. */
  static splitDocument = splitDocument
  static parseHtml = parseHtml
  static findTag = findTag

  /** @private */
  _stack = []
  /** @private */
  _promises = []
  /** @private */
  _generating = []
  // Promises returned by generate()/sitemap() callbacks, already given their
  // own catch by _runCallback, so _drain() can await them without rejecting.
  /** @private */
  _callbacks = []
  // How many complete() calls are currently draining. A depth counter rather
  // than a flag: the two calls of the nested pattern can settle in either
  // order, and a saved-and-restored flag left the later one setting it back.
  /** @private */
  _drainDepth = 0
  // Whether the caller has ever asked for a render pass. complete() finishes
  // an unfinished one; it never starts one that was never asked for.
  /** @private */
  _generateRequested = false
  /** @private */
  _registrations = []
  /** @private @type {WeakMap<object, string>} */
  _registrationDirectories = new WeakMap()
  // Registrations scan() created, held by identity rather than by a key on the
  // registration itself: `_registrations` entries are spread into `page()` on
  // replay, so any own key would reach the render context and (every key but
  // `config`) the dev-mode `.json` sibling.
  /** @private */
  _scanned = new WeakSet()
  /** @private */
  _scanning = false
  /** @private */
  _scanRequested = false
  /** @private */
  _partialNames = []
  /**
   * Which pages rendered which partials, learned from rendering. Read by
   * `_handleChange` to scope a partial edit; cleared by `_replay()`.
   * @type {DependencyGraph} @private
   */
  _graph = new DependencyGraph()
  // Page identity resolved over the *live* `_stack`, memoised: `{ byId,
  // withdrawn }`. Never a snapshot — `_replay()` replaces `_stack` with a new
  // array, and a page registered after another has already rendered changes the
  // answer — so it is invalidated on every `_preparePage` push and reset by
  // `_replay()`. `_idNoticed` keeps a collision notice to one line per id per
  // build, since the index is rebuilt many times as registration proceeds.
  /** @private @type {{ byId: Map<string, any>, withdrawn: Map<string, string[]> }|null} */
  _idIndex = null
  /** @private */
  _idNoticed = new Set()
  // The site's own helpers, imported and registered by kiss. Declared here
  // rather than only assigned in the constructor so `@private` sits in its own
  // JSDoc block: a second comment displaces it and the field lands in the
  // published `types/`, which `test/unit/types.test.js` rejects.
  /** @private @type {Promise<void>} */
  _helpersReady = Promise.resolve()
  // Every partial transform's `setup`, run once from the constructor and
  // awaited by `generate()` like the helpers. Never rejects.
  /** @private @type {Promise<void>} */
  _transformsReady = Promise.resolve()
  // The extensions whose `setup` failed. Shared with every registered partial,
  // which reads it when it renders: registration is synchronous, the setups
  // settle later, and a page renders only after they have.
  /** @private @type {Map<string, Error>} */
  _transformFailures = new Map()

  /**
   * What the site's own registrar registered on its last load, as
   * `{ name, prior }` pairs, so a reload can undo exactly what that load did
   * — restoring what each registration displaced rather than deleting the
   * name. A kiss built-in the registrar overrode is displaced, not owned, and
   * deleting it silently removed the built-in.
   *
   * @type {import('./site-helpers.js').OwnedHelper[]}
   * @private
   */
  _siteHelpers = []

  /**
   * The helper names kiss itself registered, snapshotted before the site's
   * own registrar can run. Overriding one of these is a legitimate thing for
   * a site to do; re-registering anything else that is already there means
   * the registrar has been run twice.
   *
   * @type {string[]}
   * @private
   */
  _builtinHelperNames = []

  /**
   * Whether the author named `folders.helpers` or kiss defaulted to it. Read
   * from the config as supplied, before `resolveConfig` fills the default in,
   * because by then the two are indistinguishable — and they mean opposite
   * things when the folder turns out not to hold a registrar.
   *
   * @type {boolean}
   * @private
   */
  _helpersExplicit = false
  // The aikb verdict and the redirect findings from the settle that produced
  // them. `_refreshReport()` reuses both: neither an asset re-copy nor a
  // helpers reload can change a map of pages and partials or a set of page
  // aliases, so re-deriving them would be cost with no answer attached.
  /** @private */
  _aikbVerdict = null
  /** @private */
  _finishedAt = null

  /** @private */
  _failures = []
  // The `_failures` entries a whole-site replay must carry rather than drop,
  // marked by their producer at the moment it pushes them. See above.
  /** @private */
  _carriedFailures = new WeakSet()
  // The failure each stack entry's last render recorded, so the next render of
  // that entry can drop it. Keyed on the entry rather than on its `view`,
  // which is the template TEXT for an inline page and is not unique.
  /** @private */
  _pageFailures = new WeakMap()
  // The Sass failures each `.copyAssets()` owns, keyed on its resolved
  // (source, target) pair and holding the very objects it pushed onto
  // `_failures`. A copy clears exactly what it recorded last time before
  // recording this time — see `copyAssets()` for why identity cannot be a
  // prefix of the view string.
  /**
   * @type {Map<string, Set<any>>}
   * @private
   */
  _sassFailures = new Map()
  // The `.copyAssets()` calls whose stylesheets have an outstanding failure
  // (and only those: `lib/asset-copy.js` drops a copy's entry once it
  // compiles cleanly), keyed the same way and holding the arguments as the
  // caller gave them — the UNSTAGED target, so a replay re-applies staging
  // rather than baking in a staging path that has since been promoted.
  /**
   * @type {Map<string, { sourceDir: string, targetDir: string }>}
   * @private
   */
  _assetCopies = new Map()
  // Every source folder this instance has been asked to copy, resolved:
  // the default asset copy and each `.copyAssets()`. `kiss-ssg images` reads
  // it so a photo in a folder only copied still keeps the width this
  // instance's `{{image}}` recipe needs.
  /** @private @type {Set<string>} */
  _copySources = new Set()
  /** @private @type {string|null} */
  _imageCacheDir = null
  /** @private @type {Map<string, {sourceDir: string, targetDir: string}>} */
  _restorableAssets = new Map()
  /** @private @type {{sourceDir: string, targetDir: string, directory: string}} */
  _defaultAssetCopy
  // Whether this build's failures have already been reported by a complete()
  // call. Reset with `_failures`.
  /** @private */
  _failuresReported = false
  /** @private */
  _replaying = false
  // Build-dir paths a replay could not sweep because it threw before it had
  // re-queued the site. The next replay adds them back to its own `previous`.
  /** @private */
  _unswept = []
  // The rebuild queue: one in-flight slot, one pending slot. The pending slot
  // is a set of scoped targets plus a "replay" bit that supersedes them.
  /** @private */
  _rebuildInFlight = null
  /** @private */
  _pendingReplay = false
  /** @private */
  _pendingTargets = new Set()
  /** @private */
  _pendingAssets = new Map()
  /** @private @type {OutputRegistry} */
  _outputs
  /** @private */
  _closing = false
  /** @private */
  _sitemapRequest = null
  /** @private */
  _llmsRequest = null
  // The standing `.feed()` request, recorded like the two above so a watch
  // replay can re-issue it. Deliberately not reset by `_replay()`, for the same
  // reason neither of the other two is: it is the request, not the result.
  /** @private */
  _feedRequest = null
  // The standing `.robots()` request, and its result. Like the feed's, the
  // request survives `_replay()` so a watch rebuild re-issues it; unlike the
  // feed's, the result is an object rather than a path, because `Disallow: /`
  // is a fact the report has to carry and a path cannot say.
  /** @private */
  _robotsRequest = null
  /** @private @type {BuildRobots|null} */
  _robotsResult = null
  /** @private */
  _watcher = null
  /** @private */
  _devServer = null
  /** @private */
  _keepFolder = false
  // The queue only sequences copies; what a copy resolves to is not part of
  // the chain's contract, so the field is typed on that rather than on
  // whatever `copyAssets` happens to return. `@private` shares the block: a
  // second JSDoc comment would displace it and emit the field into types/.
  /** @private @type {Promise<any>} */
  _assetQueue = Promise.resolve()
  // The site's `config.assets.pipeline`, and what its steps did on the last
  // run. The object owns the watch processes too, so it outlives one build and
  // is torn down in close(). `@private` shares each block, or the field lands
  // in the published types/.
  /** @private @type {ReturnType<typeof createPipeline>|null} */
  _pipeline = null
  /** @private @type {import('./pipeline.js').PipelineResult[]} */
  _pipelineResults = []
  // Under `cleanBuild: 'atomic'`: the staging sibling every write goes to
  // until complete() promotes it, the real build folder it is promoted into,
  // and whether this build has already promoted or discarded it. `_stagingDir`
  // is cleared only by a promotion, so close() can still remove a discarded
  // one that a later write recreated.
  /** @private */
  _stagingDir = null

  // The folder this build WRITES into: the staging sibling while one is
  // active, the author's folder otherwise. `config.folders.build` is never
  // repointed at staging — it used to be, which routed every write in one
  // move and also handed the staging path to everything that reads config:
  // a site's `complete()` callback under check (a check never promotes, so
  // nothing pointed it back — measured on student-handbooks, whose callback
  // printed `./handbooks/test.kiss-staging-…`), a template rendering
  // `{{config.folders.build}}` under `'atomic'`, the `KISS_BUILD` a pipeline
  // step sees. The write root is the engine's; config stays the author's.
  /** @private */
  get _writeRoot() {
    return writeRoot(this)
  }

  // `config` as a writer module (sitemap, llms, feed, redirects, robots)
  // should see it: `folders.build` is the write root. The same object as
  // `config` when nothing is staged, so the ordinary build allocates nothing.
  /** @private */
  get _writeConfig() {
    return writeConfig(this)
  }
  /** @private */
  _oldDir = null
  /** @private */
  _buildTarget = null
  /** @private */
  _buildSettled = false
  // The build report's `duration` is measured from construction, not from the
  // first page: a model that takes ten seconds to fetch is part of the build.
  /** @private */
  _startedAt = Date.now()
  // The last settled build's report — assembled once per build, reset with
  // `_failures` on a watch replay, and handed out by `report()`.
  /** @private */
  _report = null
  // Where this build wrote sitemap.xml, if it wrote one.
  /** @private */
  _sitemapPath = null
  // Where this build wrote llms.txt, if it wrote one.
  /** @private */
  _llmsPath = null
  // The last three report keys, and the one path behind `redirects.file`. Each
  // is filled by a module of its own — `lib/links.js`, `lib/redirects.js`,
  // `lib/feed.js` — and is `null` until that module has run, which is not the
  // same as "it ran and found nothing". `_feedPath` and `_redirectsPath` are
  // the files as written, so they carry a staging prefix under `'atomic'` and
  // under check and are mapped into the report exactly like `_sitemapPath` and
  // `_llmsPath` are. `@private` shares each block, or an annotated field lands
  // in the published types/.
  /** @private */
  _feedPath = null
  /** @private @type {BuildLinks|null} */
  _links = null
  // The launch-readiness audit's result, latched and reset exactly as `_links`
  // is and for the same reasons; `null` when none ran (dev, `audit.check:
  // false`, a failed build), which is not "it ran and found nothing".
  /** @private @type {import('./build-report.js').BuildAudit|null} */
  _audit = null
  // Whether `viewStats()` has put `debug.json` — every page's options and
  // models — into this build. State rather than disk, because that write is
  // not awaited and an audit that looked for the file would race it.
  /** @private */
  _debugWritten = false
  // Whether this instance owns its build folder — the author's `cleanBuild`,
  // read before check mode replaces it with `'atomic'`. Under `cleanBuild:
  // false` the folder is shared, so the audit's three folder-walk checks skip.
  /** @private */
  _ownsFolder = true
  /** @private */
  _redirectsPath = null
  // The IR beside it, and the two facts a reader of the report needs to know
  // what was actually emitted: which format ran, and every file it wrote.
  // `format` is `'custom'` for a writer function — naming the function would
  // put a source-code detail in a machine-readable report.
  /** @private */
  _redirectsJsonPath = null
  /** @private @type {string[]} */
  _redirectsFormats = []
  /** @private @type {string[]} */
  _redirectsFiles = []
  /** @private @type {BuildRedirects|null} */
  _redirectsResult = null
  // The one `_redirects` write of this build, held as its promise so the two
  // complete() calls of the nested pattern cannot write the file twice — the
  // second of them would be writing into a staging folder the first has
  // already discarded, recreating it. `_links` and `_report` latch for the
  // same reason.
  /** @private */
  _redirectsRun = null
  // Whether this build's redirects writer had aliases and no format chosen:
  // the audit's `host-unset` reads it.
  /** @private */
  _redirectsUnset = false
  // The learning packages of this build (`lib/packages.js`), latched as their
  // promise for the reason `_redirectsRun` is; their report, or `null` when no
  // page is in a package, packaging is off, or the build failed.
  /** @private */
  _packagesRun = null
  /** @private @type {import('./packages.js').PackageResult[]|null} */
  _packagesResult = null
  /** @private @type {Map<string, string>} each consent banner's text, by hash */
  _bannerTexts = new Map()
  // The one `consent-banners.json` write of this build, latched as
  // `_redirectsRun` is and reset with it per build.
  /** @private */
  _bannerRegistryRun = null
  // The one write of the consent client's cached file, latched the same way.
  /** @private */
  _consentClientRun = null
  // The one CSS purge of this build (`assets.purge`), latched the same way;
  // what it purged, or `null` when it did not run.
  /** @private */
  _purgeRun = null
  /** @private @type {import('./css-purge.js').PurgeResult[]|null} */
  _purgeResult = null
  // What this build's `{{image}}` calls asked for (`lib/images.js`), reset
  // when a replay starts a new build. One object for the life of the
  // instance, because the helpers hold it.
  /** @private */
  _imageIndex = createImageIndex()
  // The one image encode of this build, latched as the purge is; its report,
  // or `null` when no `{{image}}` was rendered or the encode did not run.
  /** @private */
  _imagesRun = null
  /** @private @type {import('./build-report.js').BuildImages|null} */
  _imagesResult = null
  // Every variant the last encode wrote, absolute: the next one removes those
  // no page asks for any more.
  /** @private @type {Set<string>} */
  _imageOutputs = new Set()
  // The one write of the cache-header files, latched the same way; its
  // report, or `null` when nothing was written.
  /** @private */
  _cacheHeadersRun = null
  /** @private @type {import('./build-report.js').BuildCacheHeaders|null} */
  _cacheHeadersResult = null
  // Said once per instance: a dev build writes no packages.
  /** @private */
  _packagesDevNoticed = false
  // The next page registration's place in the order pages were registered
  // in, which the stack does not keep (`lib/page-registry.js`).
  /** @private */
  _registrationSeq = 0
  // The staging folder a promotion has already swept away. `_stagingDir` is
  // cleared by `_promote()`, but the dependency graph's page keys were recorded
  // while the pages were still being written into staging, so `_finishBuild`
  // needs the old prefix to map them back. Not used by the report, whose paths
  // are already real by then.
  /** @private */
  _promotedFrom = null
  // Whether KISS_CHECK asked for a dry run: build into staging, report, and
  // discard — the real build folder is neither emptied nor written.
  /** @private */
  _checkMode = false
  // The run's mode, read again by `_start()`, and whether that has run.
  /** @private @type {'build'|'dev'|'check'|null} */
  _mode = null
  /** @private */
  _started = false

  /**
   * Resolves the config, sets up this instance's Handlebars environment,
   * Markdown renderer and asset manifest, creates the folders and registers
   * helpers and partials. The pipeline, the asset copy and, in `dev` mode,
   * the dev server and the file watcher start with the first call on the
   * instance.
   *
   * @param {KissConfigInput} [config]
   * @throws if the config is invalid — see `resolveConfig`
   */
  constructor(config) {
    this._helpersExplicit = config?.folders?.helpers !== undefined
    /** @type {KissConfig} */
    this.config = resolveConfig(config)
    // The encode cache, resolved here, in the directory `resolveConfig` just
    // checked it against: a script that changes directory before complete()
    // must not write, report and so prune another folder's cache (Codex
    // adversarial review, 2026-11-05; measured, the other site's committed
    // entry was deleted).
    this._imageCacheDir = this.config.assets.images.cache
      ? path.resolve(this.config.assets.images.cache)
      : null
    this._defaultAssetCopy = {
      directory: process.cwd(),
      sourceDir:
        this.config.folders.assets && path.resolve(this.config.folders.assets),
      targetDir: path.resolve(this.config.folders.build),
    }
    // The site's logger, through `stagingLogger`: while a build is staged,
    // a path it logs names the build folder, not the staging sibling.
    this.logger = stagingLogger(
      this.config.logger || createLogger({ verbose: this.config.verbose }),
      this,
    )
    this.verbose = !!this.config.verbose
    this._outputs = new OutputRegistry(this.logger)

    // Each Kiss owns its own Handlebars environment and Markdown renderer, so
    // partials and helpers never leak between instances.
    /**
     * This instance's own Handlebars environment — register your own helpers
     * on it. Helpers registered on the `handlebars` module itself are not seen.
     * @type {typeof Handlebars}
     */
    this.handlebars = Handlebars.create()
    this.handlebars.registerHelper(layouts(this.handlebars))
    // What each asset copy emitted, read back by the `asset` helper. Per
    // instance for the same reason the Handlebars environment is: two sites in
    // one process must never link each other's files.
    /** @private */
    this._assetManifest = createAssetManifest()
    /**
     * This instance's own Markdown renderer, behind `.md` partials and the
     * `markdown` helper: a markdown-it instance. Typed `any` because
     * `markdown-it` ships no types.
     * @type {any}
     */
    // `config.markdown` is resolved over `DEFAULT_MARKDOWN` and handed straight
    // to markdown-it, so a site sets the options it wants and kiss stays out of
    // the way. Built here, before `registerPartials()` below, which binds the
    // built-in `md` transform to it.
    this.markdown = new MarkdownIt({ ...this.config.markdown })

    // Read once, applied over the resolved config before a single folder is
    // created: staging is what keeps the real build folder untouched, and
    // `dev` cannot survive it — a check has to exit, and a dev server degrades
    // `'atomic'` back to a wipe in place. What the command asked is
    // `currentRun()`'s: the preload's request, or the `KISS_*` aliases.
    const { mode, restart } = currentRun()
    this._mode = mode
    this._checkMode = mode === 'check'
    // A dev restart builds in place over the folder the last child left: an
    // edit that throws after `new Kiss` must not wipe what is being served.
    this._keepFolder = mode === 'dev' && restart === true
    // Captured before check mode rewrites `cleanBuild`: whether this instance
    // owns its build folder is the author's statement, and `check` has to
    // audit it the way the real build will, not the way the staging does.
    this._ownsFolder = this.config.cleanBuild !== false
    // A `dev` the script passed, read from the constructor's own argument as
    // `_helpersExplicit` is: against a mode that says the opposite it is two
    // statements by the author that disagree, and the engine guesses neither
    // way (spec § 4.3). A check forces it off silently: it publishes nothing.
    if (config?.dev !== undefined) {
      if (mode === 'build' && config.dev) throw new Error(devRefusal('build'))
      if (mode === 'dev' && !config.dev) throw new Error(devRefusal('dev'))
    }
    if (this._checkMode) {
      this.config.cleanBuild = 'atomic'
      this.config.dev = false
    } else if (mode === 'build') this.config.dev = false
    else if (mode === 'dev') this.config.dev = true

    this.logger.banner('            Starting Kiss            \n')
    // The header values are redacted, the names kept: `fetch.headers` is where
    // kiss documents an API token, and this line reaches CI logs. A copy, so
    // the live config still sends them.
    this.logger.debug('config: ', redactFetchHeaders(this.config))

    this._setupFolders()
    if (this._checkMode)
      this.logger.notice(
        `KISS_CHECK: checking the build — ${this._buildTarget} is not written to, and the staged build is discarded when complete() settles`,
      )

    registerHandlebarsHelpers(this.handlebars, this.config, {
      markdown: this.markdown,
      logger: this.logger,
      assets: this._assetManifest,
      // A bound function, not the stack and not an index built here: helpers
      // are registered once, in this constructor, and are never re-registered —
      // not even by `_replay()`, which replaces `_stack` outright. Anything
      // captured here would serve the first build's registry for the life of
      // the session.
      lookupPage: (id) => this._lookupPage(id),
      // The ids a link may name, read live for the same reason.
      pageIds: () => this._idIndexFor().byId.keys(),
      // Every banner text rendered, by its hash, for `consent-banners.json`.
      // It only grows: the registry takes the hashes the written pages carry,
      // so a text from an earlier render is never written.
      recordBanner: (hash, text) => this._bannerTexts.set(hash, text),
      // `{{image}}`'s view of the build: the copied source by the name a
      // template asks for, under the write root as it is at the call (the
      // staging folder under `'atomic'` and check), and this build's index.
      images: {
        locate: (name) => {
          const emitted = this._assetManifest.lookup(name)
          return emitted
            ? { file: path.join(this._writeRoot, emitted), emitted }
            : null
        },
        recipe: () => this.config.assets.images,
        index: this._imageIndex,
      },
    })
    // Captured after the built-ins are registered and before anything the
    // site owns can be: it is what lets `_loadHelpers` tell a deliberate
    // override of a kiss helper from a registrar the build script has already
    // run by hand.
    this._builtinHelperNames = Object.keys(this.handlebars.helpers)
    this.registerPartials()
    this._transformsReady = this._setupTransforms()

    // The site's own helpers, imported and registered by kiss rather than by
    // a `registerHelpers(kiss)` line in the build script. Started here and
    // awaited by `generate()` rather than awaited here, because the
    // constructor is synchronous — safe because Handlebars resolves a helper
    // from the registry at render time, so anything registered before the
    // first render counts. A failure is recorded like any other build
    // failure rather than thrown through `new Kiss()`.
    this._helpersReady = this._loadHelpers()

    // Last, once the instance is whole: from here the run state knows it, and
    // a process that ends with its build unsettled says so (spec § 4.5).
    register(this)
    // A script that calls nothing else still starts when its tick ends.
    queueMicrotask(() => this._start())
  }

  // The build starts here, once: at the first public call, which puts the
  // default copy first, or at the constructor's microtask. Not after close().
  /** @private */
  _start() {
    if (this._started || this._closing) return
    this._started = true
    // Every non-dev page is minified, so the minifier's ~155ms import is a
    // fixed cost of the build; started here, unawaited, it overlaps everything
    // between now and the first render instead of sitting on the critical
    // path at that render. Dev never minifies, so dev never loads it.
    if (!this.config.dev) preloadMinifier()

    // The pipeline is created before the first copy is queued and torn down in
    // close(): its `run` steps are what produce the files that copy is about
    // to pick up, and in dev mode it owns the watch processes for the session.
    this._pipeline = createPipeline({
      steps: this.config.assets.pipeline,
      logger: this.logger,
      dev: !!this.config.dev,
      // Under `kiss-ssg dev` the command ends these groups if it has to kill
      // this process, which runs no exit guard (spec § 5.4).
      report:
        this._mode === 'dev' && typeof process.send === 'function'
          ? (message) => {
              if (process.connected) process.send?.(message)
            }
          : undefined,
    })
    this._queuePipeline()
    // The directory of construction, which the script may have left since.
    const { directory } = this._defaultAssetCopy
    this._copyAssets(
      this.config.folders.assets,
      this.config.folders.build,
      false,
      directory,
    )

    if (this.config.dev) {
      // Unlike live reload, which is optional, there is nothing useful to do
      // without the HTTP server: the old non-fatal path left the process up,
      // serving nothing, behind a "Serving" line that had already been printed.
      const devServerFailed = async (error) => {
        this.logger.error(error.message)
        this.logger.debug(error.stack)
        this._failures.push(
          this._carry({ view: '<dev server>', buildTo: null, error }),
        )
        // The watcher and the livereload server would otherwise hold the
        // process open long after the consumer has handled the rejection.
        await this.close().catch((err) => this.logger.debug(err.stack))
      }
      // Under `kiss-ssg dev` the servers are the command's: this instance asks
      // over the channel, and the command watches the script (spec § 5.3).
      const linked = this._mode === 'dev' && typeof process.send === 'function'
      try {
        const root = path.resolve(directory, this.config.folders.build)
        this._devServer = linked
          ? linkDevServer(
              {
                root,
                port: this.config.port,
                host: this.config.devHost,
                livereloadPort: this.config.livereloadPort,
              },
              {
                send: (message) => process.send?.(message),
                onMessage: (listener) => {
                  process.on('message', listener)
                  return () => process.off('message', listener)
                },
              },
            )
          : startDevServer(root, this.config.port, {
              logger: this.logger,
              livereloadPort: this.config.livereloadPort,
              host: this.config.devHost,
            })
        // Tracked as build work so complete() cannot resolve before the bind
        // has settled — a small site otherwise races the 'error' event.
        this._generating.push(this._devServer.ready.catch(devServerFailed))
        this.watch(linked ? { entry: null } : {})
        // Nothing watches the build folder any more, so a browser left open
        // across a restart is told once, when this first build has settled.
        // Under the command only a build with no failure says so: a page that
        // failed keeps its previous file, and the browser keeps the page it had.
        this._settle(false)
          .then(() => {
            if (!linked || this._failures.length === 0) this._reload()
          })
          .catch((err) => this.logger.debug(err.stack))
      } catch (error) {
        this._generating.push(devServerFailed(error))
      }
    }

    this.logger.info('Generating:')
  }

  /**
   * What the command that started this process asked of kiss: `'build'`,
   * `'dev'` or `'check'`, or `null` under a plain `node router.js`. Read it
   * before `new Kiss` to decide what the script builds. After construction the
   * answer is `kiss.config.dev`.
   *
   * @returns {'build'|'dev'|'check'|null}
   */
  static get mode() {
    return currentRun().mode
  }

  /** @private */
  _setupFolders() {
    if (this.config.cleanBuild === 'atomic') {
      if (this.config.dev) {
        this.logger.notice(
          "cleanBuild: 'atomic' promotes a staging folder when complete() resolves, which only applies to one-shot builds — dev mode builds in place, as cleanBuild: true",
        )
      } else {
        this._buildTarget = this.config.folders.build
        this._sweepStaleSiblings()
        const { stagingDir, oldDir } = stagingSiblings(this._buildTarget)
        // `_stagingDir` is what routes *every* write — pages,
        // their debug siblings, the asset copy, sitemap.xml, viewStats' dump
        // — into staging in one move, since each of them reads it (directly,
        // or through the buildDir a page is prepared with) — through `_writeRoot`,
        // never by repointing `config.folders.build`, which stays the folder the
        // author named so that nothing reading config (a complete() callback
        // under check, a template, a pipeline step's KISS_BUILD) sees this path.
        this._stagingDir = stagingDir
        this._oldDir = oldDir
      }
    }

    foldersToEnsure({ ...this.config.folders, build: this._writeRoot }).forEach(
      (f) => fs.ensureDirSync(f),
    )

    if (this.config.cleanBuild && !this._keepFolder) {
      try {
        fs.emptyDirSync(this._writeRoot)
      } catch (err) {
        this.logger.error(err.message)
      }
    }
    fs.ensureDirSync(this._writeRoot)
  }

  // The names the last pass registered, so the next one can unregister whatever
  // has since left disk — Handlebars keeps a registration forever otherwise.
  /**
   * Re-registers every partial and layout from disk, unregistering any name
   * whose file has since gone. Runs at construction and on every watch rebuild.
   *
   * @returns {string[]} the names now registered
   */
  registerPartials() {
    // Each pass re-derives the collisions from disk, so this pass's replace the
    // last one's, as `_loadHelpers` does for `<site helpers>`.
    this._failures = this._failures.filter((f) => f.view !== '<partials>')
    const { names, collisions } = registerPartials(
      this.handlebars,
      this.config,
      {
        markdown: this.markdown,
        logger: this.logger,
        graph: this._graph,
        failed: this._transformFailures,
      },
      this._partialNames,
    )
    this._partialNames = names
    for (const { error } of collisions)
      this._failures.push({ view: '<partials>', buildTo: null, error })
    return this._partialNames
  }

  /**
   * Runs every partial transform's `setup` once (`config.transforms`). A
   * failure is recorded as `<transform .ext>` and carried across a replay —
   * a setup is never re-run, so it stays true — and every page that calls a
   * partial of that extension fails, naming it.
   *
   * @returns {Promise<void>}
   * @private
   */
  async _setupTransforms() {
    const failed = await setupTransforms(this.config.transforms || {})
    for (const [ext, error] of failed) {
      this._transformFailures.set(ext, error)
      this.logger.error(
        `The .${ext} transform's setup failed: ${error.message}`,
      )
      this._failures.push(
        this._carry({ view: `<transform .${ext}>`, buildTo: null, error }),
      )
    }
  }

  /**
   * Imports `config.folders.helpers`' entry and registers what it exports.
   * A folder that is not there is the ordinary case and says nothing; a
   * folder that fails to load is a build failure, recorded as
   * `<site helpers>` so `complete()` rejects rather than shipping a site
   * whose templates silently lost their helpers.
   *
   * @param {boolean} [fresh] bust the module caches (a watch reload)
   * @returns {Promise<void>}
   * @private
   */
  async _loadHelpers(fresh = false) {
    // `_failures` is cleared by `_replay()` and by nothing else, and a helpers
    // reload is a scoped rebuild rather than a replay — so a broken save used
    // to leave a `<site helpers>` entry in `report()` for the rest of the
    // session, long after the file was fixed. This load's outcome replaces the
    // last one's: a stale failure is worse than none, because `failures` is
    // the one thing a consumer reads to decide whether the build is good.
    this._failures = this._failures.filter((f) => f.view !== '<site helpers>')
    const { entry, error, registered } = await loadSiteHelpers(
      this.config.folders.helpers,
      {
        kiss: this,
        logger: this.logger,
        fresh,
        previous: this._siteHelpers,
        required: this._helpersExplicit,
        builtins: this._builtinHelperNames,
      },
    )
    // The entry was deleted: the site has no helpers any more, so neither does
    // the running build. Leaving them registered would render pages against a
    // registrar that no longer exists on disk — the same dishonesty as keeping
    // a helper the edited entry dropped.
    //
    // What that produces is worth stating exactly, because "the pages fail
    // loudly" was measured and is only half true. `{{shout "hi"}}` throws
    // `Missing helper: "shout"`, which `KissPage.generate()` logs before
    // rethrowing — loud. `{{copyright}}`, with no arguments, is a missing
    // *property* to Handlebars, not a missing helper: it renders empty and
    // says nothing. And either way `_rebuild` catches the rejection per page,
    // so the previously written file stays on disk: the console is loud, the
    // served bytes are stale.
    if (!entry && this._siteHelpers.length) {
      for (const { name, prior } of this._siteHelpers) {
        if (prior === undefined) this.handlebars.unregisterHelper(name)
        else this.handlebars.registerHelper(name, prior)
      }
      this.logger.notice(
        `The helpers entry is gone: dropped ${this._siteHelpers.map((h) => h.name).join(', ')}`,
      )
      this._siteHelpers = []
    }
    if (registered) this._siteHelpers = registered
    if (error)
      this._failures.push(
        this._carry({
          view: '<site helpers>',
          buildTo: entry,
          error,
        }),
      )
    // Same reason as the asset copy: a helpers reload is a scoped rebuild, so
    // it changes the failure list without settling a build.
    this._refreshReport()
  }

  // What a step's command inherits on top of `process.env`: where this build
  // writes, where its assets are read from, and whether a dev server is up —
  // enough for a tool to aim its own output at the right folder without the
  // site having to repeat the paths in the command. Read per run rather than
  // captured once: a staged build's write root becomes the real folder the
  // moment complete() promotes it. KISS_BUILD names the STAGING folder while
  // one is active, on purpose — a tool's output has to land in the build
  // being staged, or the swap would leave it behind.
  /** @private */
  _pipelineEnv() {
    return {
      KISS_BUILD: this._writeRoot ?? '',
      KISS_ASSETS: this.config.folders.assets ?? '',
      KISS_DEV: this.config.dev ? '1' : '0',
    }
  }

  // The steps run before the asset copy because they write the files it
  // copies, and they are chained onto `_assetQueue` — the one thing that
  // already orders every copy — so "before" needs no second mechanism.
  //
  // Deliberately *not* on `_promises`: those entries are the `data` array
  // generate()/complete() hand back, whose first entry is documented as the
  // default asset copy. `_generating` is drained by _settle() just
  // the same, and the copy that follows on the queue cannot start until the
  // steps have finished either way.
  /** @private */
  _queuePipeline() {
    if (!this._pipeline || this.config.assets.pipeline.length === 0) return
    const run = this._assetQueue
      .then(async () => {
        const steps = this.config.assets.pipeline
        const root = this._writeRoot ?? this.config.folders.build
        // A declared output must be this run's: delete each first, so one that
        // exists after a successful step was written by it, not left by an
        // earlier build (cleanBuild: false).
        for (const step of steps)
          for (const output of step.outputs ?? [])
            await fs.remove(path.join(root, output))
        const results = await this._pipeline.run(this._pipelineEnv())
        this._pipelineResults = results
        // Each declared output of a step that succeeded is claimed, and is an
        // asset named as itself (never hashed: the file is the tool's), before
        // the copy runs, so a copy of the same file is a reported collision.
        results.forEach((result, i) => {
          const outputs = steps[i]?.outputs ?? []
          if (outputs.length === 0) return
          const owner = `<pipeline: ${result.name}>`
          // A step that failed, or left a declared output unwritten, gives up
          // what an earlier run of it claimed: its outputs were deleted above,
          // and a mapping left behind would resolve `{{asset}}`, and pack, a
          // file that is not there.
          const forget = () => {
            for (const output of outputs)
              this._outputs.release(path.join(root, output), owner)
            this._assetManifest.reconcile(`${owner}#${i}`, new Map())
          }
          if (!result.ok) return forget()
          const missing = outputs.filter(
            (output) => !fs.existsSync(path.join(root, output)),
          )
          if (missing.length) {
            result.ok = false
            result.error = new Error(
              `declared output not written: ${missing.join(', ')}`,
            )
            return forget()
          }
          for (const output of outputs)
            this._outputs.claim(path.join(root, output), owner, 'pipeline')
          // The asset manifest replaces an owner's mappings at each reconcile,
          // and two unnamed steps share a name (`node`), so each step owns its
          // own by its position too.
          this._assetManifest.reconcile(
            `${owner}#${i}`,
            new Map(outputs.map((output) => [output, output])),
          )
        })
        // A failed step is a build failure like a failed page: complete()
        // rejects and the report names it. The copy and the pages still run,
        // so one broken tool does not hide everything else that is wrong.
        for (const result of results) {
          if (result.ok) continue
          this._failures.push({
            view: `<pipeline: ${result.name}>`,
            buildTo: null,
            error: result.error,
          })
        }
      })
      // `run()` never rejects, but `_assetQueue` must stay a promise nothing
      // can leave unhandled: every copy chains onto it, and one rejection here
      // would reject each of them in turn.
      .catch((error) => {
        this.logger.error(error.message)
        this._failures.push({ view: '<pipeline>', buildTo: null, error })
      })
    this._assetQueue = run
    this._generating.push(run)
  }

  // Copies run one after another in registration order: a later copy may
  // write into a directory an earlier one is still walking (student-handbooks
  // copies into its own assets folder), which races fs.copy otherwise.
  /**
   * Compiles every `*.scss`/`*.sass` under `sourceDir` to a sibling `.css` and
   * copies everything else straight through. Runs once at the first call for
   * `folders.assets` → `folders.build`; call it again for extra asset
   * directories. Calls run one after another, in registration order.
   *
   * @param {string} sourceDir
   * @param {string} targetDir
   * @returns {this}
   */
  copyAssets(sourceDir, targetDir) {
    this._start()
    this._copyAssets(sourceDir, targetDir)
    return this
  }

  // The queued copy and what it owns: `lib/asset-copy.js` (AIKB/asset-copy.md).
  /** @private */
  _copyAssets(sourceDir, targetDir, watch, directory) {
    return copyAssetFolder(this, sourceDir, targetDir, watch, directory)
  }

  /**
   * Records a page's render failure, and remembers which stack entry owns it.
   *
   * The ownership is the point. A page failure is the one kind that a later
   * event can prove wrong — the author fixes the view and it re-renders — so
   * something has to be able to find and drop it, and that something must not
   * be a string match on `view`: an inline template's `view` IS the template
   * text, and two pages can share one. The entry itself is the identity, held
   * in a `WeakMap` so a replay discarding the stack discards these with it.
   *
   * @param {any} entry
   * @param {Error} error
   * @private
   */
  _recordPageFailure(entry, error) {
    const failure = { view: entry.view, buildTo: entry.buildTo, error }
    this._pageFailures.set(entry, failure)
    this._failures.push(failure)
  }

  /**
   * Drops the failure a previous render of this entry recorded, if any —
   * called by whatever is about to re-render it.
   *
   * @param {any} entry
   * @private
   */
  _clearPageFailure(entry) {
    const prior = this._pageFailures.get(entry)
    if (!prior) return
    this._failures = this._failures.filter((failure) => failure !== prior)
    this._pageFailures.delete(entry)
  }

  /**
   * Marks a failure as one a whole-site replay carries rather than drops,
   * and returns it so the caller can push it in one expression.
   *
   * The bar is that the failure must still be TRUE after a replay — which is
   * satisfied either by a producer that re-checks it (`copyAssets`,
   * `_loadHelpers`) or by one whose failure is terminal and can never stop
   * being true (`<dev server>`: startup runs once and nothing
   * retries it). An earlier version of this block said only the first half,
   * which made the one deliberate terminal case read as a mistake.
   *
   * @template {{ view: string }} T
   * @param {T} failure
   * @returns {T}
   * @private
   */
  _carry(failure) {
    this._carriedFailures.add(failure)
    return failure
  }

  /**
   * Records an output the build asked for (`.sitemap()`, `.llms()`,
   * `.robots()`, `.feed()`) that could not be written, or was skipped for a
   * missing input, as a build failure. Not carried across a replay: the
   * replay re-issues the request, which fails again if it still must. Like a
   * callback's failure it can land after a build settled, so the report is
   * re-derived in place.
   *
   * @param {string} view the pseudo-view naming the output, e.g. `<sitemap>`
   * @param {Error} error
   * @private
   */
  _recordOutputFailure(view, error) {
    this.logger.error(error.message)
    this._failures.push({ view, buildTo: null, error })
    this._refreshReport()
  }

  // The staging folder of a `cleanBuild: 'atomic'` build: `lib/staging.js`
  // (AIKB/staging.md). Each method is the module function of the same name
  // over this instance; the documentation lives there.
  /** @private */
  _sweepStaleSiblings() {
    sweepStaleSiblings(this)
  }
  /** @private */
  _stagedPath(target, directory) {
    return stagedPath(this, target, directory)
  }
  /** @private */
  _reportedPath(target) {
    return toReportedPath(this, target)
  }
  /** @private */
  _renameForPromote(from, to, folder) {
    return renameForPromote(from, to, folder)
  }
  /** @private */
  _restorePrevious(old, target) {
    return restorePrevious(this, old, target)
  }
  /** @private */
  _promote() {
    return promote(this)
  }
  /** @private */
  _swapIn(staging, target) {
    return swapIn(this, staging, target)
  }
  /** @private */
  _discardStaging() {
    return discardStaging(this)
  }
  /** @private */
  _abandonStaging(staging) {
    return abandonStaging(this, staging)
  }
  /** @private */
  _removeStaging(staging, which) {
    return removeStaging(this, staging, which)
  }

  // What a settled build says about itself — the report, the link scan, the
  // audit, the redirect files and findings, the knowledge-base record:
  // `lib/build-finish.js` (AIKB/build-finish.md). Each method is the module
  // function over this instance; the documentation lives there.
  /** @private */
  _finishBuild() {
    return finishBuild(this)
  }
  /** @private */
  _reportInputs() {
    return reportInputs(this)
  }
  /** @private */
  _refreshReport() {
    return refreshReport(this)
  }
  /** @private */
  _buildAikb() {
    return buildAikb(this)
  }
  /** @private */
  _checkLinks(options) {
    // Where the pages that failed would have been written: a link to one is
    // its failure again, which the build already reports.
    const failedPages = this._stack
      .filter((entry) => this._pageFailures.has(entry))
      .map((entry) => entry.buildTo)
    return runLinkCheck(this, { ...options, failedPages })
  }
  /** @private */
  _runAudit(options) {
    return runAudit(this, options)
  }
  /** @private */
  _writeRedirects() {
    return writeAliasRedirects(this)
  }
  /** @private */
  _writePackages() {
    return writeLearningPackages(this)
  }
  /** @private */
  _writeBannerRegistry() {
    return writeBannerRegistry(this)
  }
  /** @private */
  _writeConsentClient() {
    return writeConsentClient(this)
  }
  /** @private */
  _writeCacheHeaders() {
    return writeHostCacheHeaders(this)
  }
  /** @private */
  _purgeAssets() {
    return purgeAssets(this)
  }
  /** @private */
  _checkIntegrity() {
    return checkPageIntegrity(this)
  }
  /** @private */
  _encodeImages() {
    return encodeImages(this)
  }
  /** @private */
  _lastBuildRecord() {
    return lastBuildRecord(this)
  }
  /** @private */
  _redirectFindings() {
    return findRedirectChanges(this)
  }

  // Pages from registration to the stack, and their identity:
  // `lib/page-registry.js` (AIKB/page-registry.md). Each method is the module
  // function over this instance; the documentation lives there.
  /** @private */
  _preparePage(options, origin, idPrefix, directory, order) {
    return preparePage(this, options, origin, idPrefix, directory, order)
  }
  /** @private */
  _idIndexFor() {
    return idIndexFor(this)
  }
  /** @private */
  _lookupPage(id) {
    return lookupPage(this, id)
  }
  /** @private */
  _stackForRecord() {
    return stackForRecord(this)
  }
  /** @private */
  _prepareMultiplePages(options, data, fresh, origin, directory, registration) {
    return prepareMultiplePages(
      this,
      options,
      data,
      fresh,
      origin,
      directory,
      registration,
    )
  }
  /**
   * @private
   * @param {PageOptions} options
   * @param {string} directory
   * @returns {this}
   */
  _page(options, directory) {
    registerPage(this, options, directory)
    return this
  }

  /**
   * Queues one page. Nothing is rendered until `.generate()`.
   *
   * @param {PageOptions} options `options.view` is required
   * @returns {this}
   */
  page(options) {
    this._start()
    return this._page(options, process.cwd())
  }

  /**
   * Queues one page per item of an array model, appending `-N` to the slug
   * unless the controller sets one. A bad item fails only its own page.
   *
   * @param {PagesOptions} options
   * @returns {this}
   */
  pages(options) {
    options.dynamic = true
    this.page(options)
    return this
  }

  /**
   * Queues every `.hbs` under `config.folders.pages` not already registered by
   * `view`, with default options. Repeated on every whole-site watch rebuild,
   * so page files added or deleted mid-session are picked up.
   *
   * @returns {this}
   */
  scan() {
    this._start()
    scanPages(this)
    return this
  }

  /**
   * Logs the queued-promise and prepared-page counts, and — with
   * `verbose: true` — writes `debug.json` into the build folder.
   *
   * @returns {this}
   */
  viewStats() {
    this._start()
    logViewStats(this)
    return this
  }

  // Waits until every queued promise (page chains, assets, generate/sitemap
  // runs, and the promises callbacks themselves returned) has settled,
  // re-checking because callbacks can queue more work. `skipCallbacks` drops
  // the callback list for a complete() called from inside a callback, which
  // would otherwise wait on the very callback it is running in.
  /** @private */
  async _drain(skipCallbacks = false) {
    const queued = () =>
      skipCallbacks
        ? [this._assetQueue, ...this._promises, ...this._generating]
        : [
            this._assetQueue,
            ...this._promises,
            ...this._generating,
            ...this._callbacks,
          ]
    let seen = -1
    let assetQueue
    while (seen !== queued().length || assetQueue !== this._assetQueue) {
      const waiting = queued()
      assetQueue = this._assetQueue
      seen = waiting.length
      await Promise.all(waiting)
    }
  }

  // Renders every stack entry no generate() pass has reached — a page queued
  // after the last one iterated the stack, which would otherwise be silently
  // dropped from a build that reports success. `runCount` is incremented as
  // the entry is picked, so a concurrent pass cannot render it twice. Tracked
  // on `_generating` like a generate() run; returns null when there is
  // nothing pending.
  /** @private */
  _generatePending() {
    const pending = []
    this._stack.forEach((entry) => {
      if (entry.runCount > 0) return
      entry.runCount++
      pending.push(
        entry.page.generate().catch((error) => {
          this._recordPageFailure(entry, error)
        }),
      )
    })
    if (pending.length === 0) return null
    const run = Promise.all(pending)
    this._generating.push(run)
    return run
  }

  // Drains, renders whatever the drain left unrendered, and repeats until the
  // stack is stable — rendering can only follow work that has settled, and
  // settled work can queue more pages.
  /** @private */
  async _settle(skipCallbacks) {
    for (;;) {
      await this._drain(skipCallbacks)
      const run = this._generateRequested ? this._generatePending() : null
      if (!run) return
      await run
    }
  }

  // A generate()/sitemap() callback is the consumer's code: its failure is a
  // build failure of its own, recorded here rather than left to the enclosing
  // catch, which would mislabel it as "Error generating site". A promise the
  // callback returns is never awaited here — that is what keeps the run this
  // callback belongs to from waiting on a complete() called inside it — but it
  // is recorded on `_callbacks`, with its own catch, so complete()'s drain
  // waits for pages the callback queues after an await.
  /** @private */
  _runCallback(label, callback, arg) {
    const record = (error) => {
      this.logger.error(`Error in ${label} callback`)
      this.logger.error(error)
      this._failures.push({ view: `<${label} callback>`, buildTo: null, error })
      // A callback can run after an earlier build has already settled, and
      // then its failure lands on `_failures` with nothing to re-derive the
      // verdict — `complete()` rejecting while `report().ok` stayed true.
      this._refreshReport()
    }
    try {
      const result = callback.call(this, arg)
      if (result && typeof result.then === 'function')
        this._callbacks.push(Promise.resolve(result).catch(record))
    } catch (error) {
      record(error)
    }
  }

  /**
   * Renders and writes every queued page exactly once, then fires `callback`.
   * Page failures do not surface here — they surface from `.complete()`.
   *
   * @param {(data: BuildData) => void|Promise<void>} [callback] fires once every
   * page has been attempted; a throw (or a rejection) in it is a build failure
   * of its own, reported by `.complete()` as `<generate callback>`
   * @returns {this}
   */
  generate(callback) {
    this._start()
    this._generateRequested = true
    // Helper and transform readiness and the current asset slot are awaited but
    // discarded: `data` is the documented array whose entry 0 is the
    // default asset copy, and renumbering it would break every site
    // using `getModelByID`.
    const run = Promise.all([
      this._helpersReady,
      this._transformsReady,
      this._assetQueue,
      ...this._promises,
    ])
      .then(async ([, , , ...data]) => {
        const pending = []
        this._stack.forEach((entry) => {
          // One page failing must not stop the others: each attempt is caught
          // here and recorded, and `complete()` reports the collected set.
          if (entry.runCount === 0)
            pending.push(
              entry.page.generate().catch((error) => {
                this._recordPageFailure(entry, error)
              }),
            )
          entry.runCount++
        })
        await Promise.all(pending)
        if (callback) this._runCallback('generate', callback, data)
      })
      .catch((err) => {
        this.logger.error('Error generating site')
        this.logger.error(err)
      })
    this._generating.push(run)
    return this
  }

  /**
   * Awaits the whole build — every queued page, anything a callback queued, any
   * `.sitemap()` — rendering whatever no `.generate()` pass reached. Under
   * `cleanBuild: 'atomic'` this is the moment the staged build is promoted.
   *
   * @param {(data: BuildData) => void} [callback] never fired for a failed build
   * @returns {Promise<BuildData>} one entry per queued model, in registration order
   * @throws {BuildError} rejects — once per build — if any page, controller or
   * callback failed; `err.failures` is the whole list
   */
  complete(callback) {
    this._start()
    // Read synchronously, before anything awaits: a complete() started from
    // inside a callback while another one is draining must not wait on the
    // callback list — its own entry is in it, and waiting on it would deadlock.
    const nested = this._drainDepth > 0
    this._drainDepth++
    return this._settle(nested)
      .then(async () => {
        // Page, controller and callback failures are collected as they happen
        // rather than thrown where they occur, so the whole site still builds;
        // they surface here as an AggregateError. Once per build: a second
        // complete() in the same build resolves instead, because the documented
        // "complete() inside a generate callback" pattern has two calls racing
        // one failure and the loser's rejection has nothing attached to it.
        // The callback fires for neither call — a failed build never runs it.
        // Read `_failures`, not the report-once latch: a second complete()
        // after a failed build resolves, and must still never promote.
        //
        // The link scan goes first, above the branch rather than inside each of
        // its three arms: every one of them either discards the staging folder
        // or promotes it, and the scan needs the written pages where they were
        // written. One call site dominating all three is also what keeps a
        // fourth branch from quietly forgetting it.
        //
        // `_redirects` goes first, for the same reason and one more: it is a
        // file this build publishes, so it has to be inside the staging folder
        // before the swap — written after it, the site would be live for a
        // moment with none of its redirects. It is also on disk before the
        // scan, so a page that links to it resolves.
        // The CSS purge first of all: every page is written, and nothing that
        // reads a stylesheet's name (the links, the audit, the cache headers,
        // the report) has run yet.
        await this._purgeAssets()
        // The image variants `{{image}}` named, encoded or copied from the
        // committed cache: files this build publishes, so before the cache
        // headers that make them immutable, the packages that carry them,
        // and the link scan and audit that read them.
        await this._encodeImages()
        await this._writeRedirects()
        // The consent banner registry, for `_redirects`' reason: a file this
        // build publishes, inside the staging folder before the swap.
        await this._writeBannerRegistry()
        // The consent client's cached file, for the same reason; before the
        // link scan, so every page's reference to it resolves.
        await this._writeConsentClient()
        // The cache-header files, after the consent client they name, for
        // `_redirects`' reason: files this build publishes.
        await this._writeCacheHeaders()
        // Every byte the pages load is final now (minified on the copy,
        // purged and encoded above), so a page's integrity attributes are
        // checked against it here, before the packages carry it anywhere.
        this._checkIntegrity()
        // The learning packages, for `_redirects`' reasons: files this build
        // publishes, so inside the staging folder before the swap, and read
        // from where the pages were written. After the redirects, so a
        // redirects failure is the one failure reported; the writer skips a
        // build that has already failed.
        await this._writePackages()
        this._checkLinks({ quiet: Boolean(this._rebuildInFlight) })
        // Directly after the scan, for the scan's reason: above the three-way
        // branch, while the written pages are still where they were written.
        this._runAudit({ quiet: Boolean(this._rebuildInFlight) })
        if (this._failures.length > 0) {
          await this._discardStaging()
          await this._finishBuild()
          if (!this._failuresReported) {
            this._failuresReported = true
            const failures = this._failures
            const err = new AggregateError(
              failures.map((f) => f.error),
              // "page(s)" was a lie for every pseudo-view on `_failures` —
              // `<site helpers>`, `<pipeline>`, `<redirects>`, `<dev server>`
              // — and a helpers module reported as a failing PAGE sends the
              // author to look at their pages. A pseudo-view names itself
              // here even when it has a `buildTo`, because the label is the
              // useful half and the path is already in the logged error.
              `${failures.length} build failure${failures.length === 1 ? '' : 's'}: ${failures
                .map((f) =>
                  f.view?.startsWith('<')
                    ? f.view
                    : (this._reportedPath(f.buildTo) ?? f.view),
                )
                .join(', ')}`,
            )
            // `failures` and `report` are kiss's own additions to the error —
            // documented on the rejection, absent from the built-in type.
            const annotated = /** @type {any} */ (err)
            // Copies, with the build path a reader can open: `buildTo` on
            // `_failures` is the staging path under `'atomic'` and check, a
            // folder that is gone by now.
            annotated.failures = failures.map((f) =>
              f.buildTo ? { ...f, buildTo: this._reportedPath(f.buildTo) } : f,
            )
            annotated.report = this._report
            // The mark `lib/run-preload.js` reads to tell a build failure the
            // engine already logged from a bug in the script. A global
            // symbol, so a preload from another copy recognises it; not
            // enumerable, so it stays out of the dump.
            Object.defineProperty(err, Symbol.for('kiss-ssg.buildFailure'), {
              value: true,
            })
            throw err
          }
        } else if (this._checkMode) {
          // A check builds exactly as an atomic build does and then throws the
          // staging folder away: the answer is the report, not the output.
          await this._discardStaging()
          await this._finishBuild()
          // Said in terms of the BUILD folder, and naming the knowledge base
          // when one was recorded: under `kiss-ssg aikb` this line used to say
          // "nothing was written" straight after AIKB/ had been, and a
          // clean-room run read it as the recording having failed.
          const aikb = this._report?.aikb
          this.logger.notice(
            aikb?.written
              ? `Recorded the knowledge base in ${aikb.folder}. The build itself was checked and thrown away: nothing was written to ${this._buildTarget}`
              : `Checked ${this._buildTarget}: the build succeeded and nothing was written to it`,
          )
        } else {
          await this._promote()
          await this._finishBuild()
        }
        const data = await Promise.all(this._promises)
        if (callback && this._failures.length === 0) callback.call(this, data)
        return data
      })
      .finally(() => {
        this._drainDepth--
        // Settled, resolved or rejected, once the outermost call is done: a
        // nested `complete()` inside a callback is the drain still running.
        if (!nested) {
          settled(this)
          // Nothing for close() to do (no watcher, server, staging or aside
          // folder): stop retaining the instance for the life of the process.
          // A failed atomic build keeps `_stagingDir`, so it stays live.
          if (
            !this.config.dev &&
            !this._watcher &&
            !this._devServer &&
            !this._stagingDir &&
            !this._oldDir
          )
            released(this)
        }
      })
  }

  /**
   * The last **settled** build, as data: what `.complete()` resolved or
   * rejected with, in a JSON-safe shape a script can act on. `null` until the
   * first `.complete()` has settled. The same object is on the rejection as
   * `err.report`.
   *
   * A whole-site replay replaces it with its own. Anything else that puts a
   * failure on the list without settling a build — a watch asset re-copy, a
   * helpers reload, a callback that runs after an earlier settle — refreshes
   * it in place (`_refreshReport()`), so the verdict never trails the
   * failures: a stylesheet broken by a save is on `failures` and `ok` is
   * `false` as soon as the copy that found it finishes.
   *
   * That now includes a scoped page re-render, which used to catch each
   * page's rejection and record nothing — the one path that put nothing on
   * the list at all, so a page that started failing under `.watch()` was loud
   * in the console and absent from both. It records them like any other
   * failure, and drops a page's previous failure before re-rendering it, so a
   * page the author fixes goes green rather than staying red for the session.
   * The cost is accepted deliberately: a transient mid-edit render error does
   * move `ok` to `false` until the next save.
   *
   * What a refresh does not move is the metadata of the build it describes:
   * `duration` and `startedAt` still name the settle that produced it. It is
   * the last settled build with a current verdict, not a new build.
   *
   * @returns {BuildReport|null}
   */
  report() {
    return this._report
  }

  /**
   * Writes `sitemap.xml` into the build folder, one `<url>` per registered page.
   * Requires `config.siteUrl` — without it the build fails, as it does when
   * the file cannot be written.
   *
   * @param {SitemapOptions|null} [options]
   * @param {(urls: SitemapUrl[]) => void|Promise<void>} [callback] not fired
   * when the sitemap failed for want of a `siteUrl`
   * @returns {this}
   */
  sitemap(options, callback) {
    this._start()
    // Remembered so a watch rebuild can re-run it against the new stack;
    // idempotent, since the replay's own call re-records the same request.
    this._sitemapRequest = { options, callback }
    const overwrite = !options || options.overwrite !== false
    const run = Promise.all(this._promises)
      .then(async () => {
        const { status, urls } = await writeSitemap(this._stack, {
          config: this._writeConfig,
          logger: this.logger,
          outputs: this._outputs,
          overwrite,
        })
        if (status !== 'written' && status !== 'skipped') {
          this._recordOutputFailure(
            '<sitemap>',
            outputInputError(status, 'sitemap.xml', 'sitemap'),
          )
          return
        }
        // Where the file went, for the build report. A staged build records the
        // staging path and the report maps it back to the real folder, like
        // every other path in it.
        this._sitemapPath = `${this._writeRoot}/sitemap.xml`
        if (callback) this._runCallback('sitemap', callback, urls)
      })
      .catch((err) => {
        this.logger.error('Error creating sitemap.xml')
        this.logger.warn(err)
        this._recordOutputFailure('<sitemap>', err)
      })
    this._generating.push(run)
    return this
  }

  /**
   * Writes the Markdown copy of every written page that should have one and
   * has none: pages that rendered before the build called `.llms()`. A copy
   * that cannot be made fails its page, as it would have at render.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _writeMissingCopies() {
    for (const entry of this._stack) {
      const page = entry.page
      if (!page) continue
      try {
        await page.writeMarkdownCopy()
      } catch (error) {
        this.logger.error(`Error creating the Markdown copy of ${page.buildTo}`)
        this.logger.error(error)
        this._failures.push({ view: page.view, buildTo: page.buildTo, error })
      }
    }
  }

  /**
   * Writes `llms.txt` into the build folder — the llmstxt.org index an answer
   * engine reads first — from the same registry, titles and URLs the sitemap is
   * built from, so the two can never disagree. Requires `config.siteUrl`, and
   * `options.title`/`options.summary`; without any of them, or when the file
   * cannot be written, the build fails. Like `.sitemap()`, it can be called
   * before or after `.generate()`, and it is re-run by a whole-site watch
   * rebuild.
   *
   * @param {LlmsOptions} options
   * @param {(text: string) => void|Promise<void>} [callback] receives the
   * rendered file; not fired when llms.txt failed for want of an option
   * @returns {this}
   */
  llms(options, callback) {
    this._start()
    // Remembered so a watch rebuild can re-run it against the new stack, the
    // same way `_sitemapRequest` is — the replay's own call re-records it.
    this._llmsRequest = { options, callback }
    const overwrite = !options || options.overwrite !== false
    // The renders already under way when this is called. Waited for, so a
    // page that rendered before the build asked for llms.txt (from a
    // generate() callback) is caught up below rather than linked to a copy
    // it never wrote. Settled, not awaited: a failed run is its own failure.
    const earlier = [...this._generating]
    const run = Promise.all(this._promises)
      .then(() => Promise.allSettled(earlier))
      .then(async () => {
        await this._writeMissingCopies()
        const { status, text } = await writeLlms(this._stack, {
          config: this._writeConfig,
          logger: this.logger,
          outputs: this._outputs,
          options: options || {},
          overwrite,
        })
        // A missing siteUrl, title or summary wrote nothing and there is
        // nothing to hand a callback; a skip left an existing file in place,
        // which is still the build's llms.txt.
        if (status !== 'written' && status !== 'skipped') {
          this._recordOutputFailure(
            '<llms>',
            outputInputError(status, 'llms.txt', 'llms'),
          )
          return
        }
        // A staged build records the staging path and the report maps it back
        // to the real folder, like every other path in it.
        this._llmsPath = `${this._writeRoot}/llms.txt`
        if (callback) this._runCallback('llms', callback, text)
      })
      .catch((err) => {
        this.logger.error('Error creating llms.txt')
        this.logger.warn(err)
        this._recordOutputFailure('<llms>', err)
      })
    this._generating.push(run)
    return this
  }

  /**
   * Writes `robots.txt` into the build folder. The `Sitemap:` line is the
   * point: it is built by the same `toAbsoluteUrl` join as every `<loc>`, so
   * the sitemap a crawler is pointed at is character-for-character the one
   * `.sitemap()` wrote — and it is emitted **only** when this build actually
   * writes a sitemap, because advertising one that does not exist is a fetch
   * error in every crawler that reads the line.
   *
   * Called with no options it writes the file the hand-written ones usually
   * say — one `*` block allowing everything — plus that line. Unlike
   * `_redirects` there is a method to call, because a crawl policy is a
   * statement about the whole site rather than a property of a page: nothing
   * in the stack could imply it. A `robots.txt` a site keeps in `src/assets/`
   * is therefore untouched unless it asks for this, and `overwrite: false`
   * leaves the copied file alone even then.
   *
   * **`Disallow: '/'` removes the site from search.** It is logged as a
   * `notice` on every build that emits it and carried on `report().robots`,
   * so a staging policy promoted to production is visible in a `kiss-ssg
   * check` diff rather than in Search Console a month later. It is never
   * inferred: `ignoreSitemap` deliberately does **not** imply a `Disallow`,
   * because blocking a crawler stops it fetching the page and so stops it
   * seeing a `noindex`, which leaves the URL indexed with no snippet.
   *
   * Like `.sitemap()`, `.llms()` and `.feed()` it can be called before or
   * after `.generate()`, in any order relative to `.sitemap()`, and it is
   * re-run by a whole-site watch rebuild. A write failure fails the build
   * (`<robots>`), as it does for the sitemap, the feed and `llms.txt`.
   *
   * @param {import('./robots.js').RobotsOptions} [options]
   * @param {(text: string) => void|Promise<void>} [callback] receives the
   * rendered file; not fired when an existing file was left in place
   * @returns {this}
   */
  robots(options, callback) {
    this._start()
    // Remembered so a watch rebuild re-issues it, the same way the other three
    // requests are — the replay's own call re-records it.
    this._robotsRequest = { options, callback }
    const overwrite = !options || options.overwrite !== false
    const run = Promise.all(this._promises)
      .then(async () => {
        const result = await writeRobots({
          config: this._writeConfig,
          logger: this.logger,
          outputs: this._outputs,
          options: options || {},
          // Read here rather than at call time so `.robots().sitemap()` and
          // `.sitemap().robots()` agree: both are recorded synchronously on
          // the chain, and this runs after the queue has drained.
          hasSitemap: this._sitemapRequest !== null,
          overwrite,
        })
        const { status, text, agents, disallowAll, blocked, sitemaps } = result
        // A staged build records the staging path; the report maps it back to
        // the real folder, like every other path in it.
        this._robotsResult = {
          file: `${this._writeRoot}/robots.txt`,
          agents,
          disallowAll,
          blocked,
          sitemaps,
        }
        if (disallowAll)
          this.logger.notice(
            'robots.txt disallows the whole site (Disallow: /) to every crawler or a search engine — search will not index it',
          )
        else if (blocked.length)
          this.logger.info(
            `robots.txt keeps ${blocked.join(', ')} out of the whole site; search crawlers are still allowed`,
          )
        if (status !== 'written') return
        if (callback) this._runCallback('robots', callback, text)
      })
      .catch((err) => {
        this.logger.error('Error creating robots.txt')
        this.logger.warn(err)
        this._recordOutputFailure('<robots>', err)
      })
    this._generating.push(run)
    return this
  }

  /**
   * Writes an RSS 2.0 feed into the build folder — the third file derived from
   * the same registry as `sitemap.xml` and `llms.txt`, so an item can never
   * name a URL the site does not serve. One `<item>` per page that carries a
   * date, newest first. Requires `config.siteUrl` and `options.title`; without
   * either, or when the file cannot be written, the build fails. Like
   * `.sitemap()` and `.llms()`, it can be called before or after
   * `.generate()`, and it is re-run by a whole-site watch rebuild.
   *
   * @param {FeedOptions} options
   * @param {(text: string) => void|Promise<void>} [callback] receives the
   * rendered document; not fired when the feed failed for want of an option
   * @returns {this}
   */
  feed(options, callback) {
    this._start()
    // Remembered so a watch rebuild can re-run it against the new stack, the
    // same way `_sitemapRequest` and `_llmsRequest` are — the replay's own
    // call re-records it.
    this._feedRequest = { options, callback }
    const overwrite = !options || options.overwrite !== false
    const run = Promise.all(this._promises)
      .then(async () => {
        const { status, text } = await writeFeed(this._stack, {
          config: this._writeConfig,
          logger: this.logger,
          outputs: this._outputs,
          options: options || {},
          overwrite,
        })
        // A missing siteUrl or title wrote nothing and there is nothing to hand
        // a callback; a skip left an existing file in place, which is still the
        // build's feed.
        if (status !== 'written' && status !== 'skipped') {
          this._recordOutputFailure(
            '<feed>',
            outputInputError(status, feedFileName(options || {}), 'feed'),
          )
          return
        }
        // A staged build records the staging path and the report maps it back
        // to the real folder, like every other path in it.
        this._feedPath = `${this._writeRoot}/${feedFileName(options || {})}`
        if (callback) this._runCallback('feed', callback, text)
      })
      .catch((err) => {
        this.logger.error('Error creating the feed')
        this.logger.warn(err)
        this._recordOutputFailure('<feed>', err)
      })
    this._generating.push(run)
    return this
  }

  /**
   * Pulls one resolved model out of the array `.generate()`/`.complete()` hand
   * back — the way to read a model without relying on its position.
   *
   * @param {string} id the model filename or URL you passed
   * @param {BuildData} data
   * @returns {any} the resolved model, or `{ error }` if there is no such id
   */
  getModelByID(id, data) {
    const result = data.find((d) => d.id === id)
    if (result) return result.data
    return { error: 'No data found for: ' + id }
  }

  // The watch session — the watcher's events, the one serial rebuild queue,
  // a whole-site replay or a scoped re-render, one live reload per settled
  // rebuild: `lib/rebuild.js` (AIKB/rebuild.md). Each method is the module
  // function over this instance; the documentation lives there.
  /** @private */
  _replay() {
    return replaySession(this)
  }
  /** @private */
  _requestReplay() {
    return requestReplay(this)
  }
  /** @private */
  _requestRebuild(entries) {
    return requestRebuild(this, entries)
  }
  /** @private */
  _runRebuildQueue() {
    return runRebuildQueue(this)
  }
  /** @private */
  _rebuild(entries) {
    return rebuildEntries(this, entries)
  }
  /** @private */
  _handleChange(event, changedPath) {
    return handleChange(this, event, changedPath)
  }
  /** @private */
  _builtAssetPath(changed) {
    return builtAssetPath(this, changed)
  }
  /** @private */
  _reload(changed) {
    return reload(this, changed)
  }

  /**
   * Starts the file watcher (once). Only meaningful with `dev: true`, which
   * also starts the dev server. Started for you in dev mode.
   *
   * @param {WatchOptions} [options]
   * @returns {this}
   */
  watch({ entry = process.argv[1] } = {}) {
    this._start()
    startWatching(this, entry)
    // A released instance has a watcher for close() to stop again.
    track(this)
    return this
  }

  // Quiesce before tearing down: a caller that awaits close() must be able to
  // clean or deploy the build dir without racing a rebuild that is still
  // writing. Watchers go first so no new requests arrive, then the queue is
  // drained in a loop — the pending slot can start one more run before
  // `_closing` is seen. A closed instance stays closed.
  /**
   * Stops the watcher and dev server, and removes an un-promoted staging
   * folder. Resolves once any in-flight rebuild has finished, so nothing is
   * written after it. A closed instance stays closed.
   *
   * @returns {Promise<void>}
   */
  async close() {
    this._closing = true
    closed(this)
    if (this._watcher) await this._watcher.close()
    this._watcher = null
    while (this._rebuildInFlight) await this._rebuildInFlight
    if (this._devServer) await this._devServer.close()
    this._devServer = null
    // Last, and unconditional: a dev-mode watch process (a `--watch` compiler)
    // is a child of this process and would keep running — and keep the event
    // loop alive — long after the site stopped being served.
    if (this._pipeline) await this._pipeline.close()
    // A staged build nothing promoted — no complete(), or a failed one — is
    // this instance's litter, and the last moment to clear it is here.
    if (this._stagingDir) {
      await this._removeStaging(this._stagingDir, 'unpromoted')
      this._stagingDir = null
    }
    // Only while the build folder is back in place: a renamed-aside folder the
    // restore could not put back is the sole copy of the previous output.
    if (this._oldDir && (await fs.pathExists(this._buildTarget))) {
      await fs.remove(this._oldDir).catch((err) => {
        this.logger.debug(err.stack)
      })
      this._oldDir = null
    }
  }
}

export default Kiss
export { Kiss as 'module.exports' }
export { utils }

// The redirect renderers, re-exported because `config.redirects.format`'s
// writer function is an extension point and an extension point you cannot
// build on is a wall with a door painted on it. Before this, a site that
// needed a host kiss does not encode had to reimplement an encoding kiss
// already had — and could not even copy it, because the `exports` map makes
// `kiss-ssg/lib/redirects.js` an `ERR_PACKAGE_PATH_NOT_EXPORTED`. That was a
// straight violation of this package's own stated rule, in llms.txt: one
// entry in the map, and everything public reachable from `'kiss-ssg'` itself.
//
// Flat rather than a `redirects` namespace object (the shape `utils` uses)
// for one reason: a site reads `config.redirects` in the same file, and
// `redirects.renderRedirects(...)` inside `redirects: { format: ... }` is a
// sentence nobody should have to parse. The names are already unambiguous on
// their own, and they are the same functions `AIKB/redirects.md` documents —
// one vocabulary, not a second set of aliases for the same code.
export {
  renderRedirects,
  renderRedirectsJson,
  renderFirebaseRedirects,
  renderVercelRedirects,
  renderHtaccessRedirects,
}

// The cache-header renderers, re-exported for the redirect renderers' reason:
// `config.cacheHeaders.format` takes a writer function, and a writer for a
// host kiss does not encode composes these rather than reimplementing them.
export {
  renderCacheHeadersJson,
  renderHeadersBlock,
  renderFirebaseCacheHeaders,
}

// The markup decomposition: the mechanical half of converting a single-file
// site, exported for the same reason and under the same rule — the agent doing
// that conversion runs in the *consuming* project, where
// `kiss-ssg/lib/html-split.js` is an ERR_PACKAGE_PATH_NOT_EXPORTED, and a tool
// nothing can import is a tool nobody uses. The page's stylesheet stays whole,
// inline in the layout where the page had it; a stylesheet splitter shipped
// on this branch and was removed before release (2026-10-02), because SCSS
// reads plain CSS differently in more places than a translation could keep up
// with, and the operator judged the split not worth it. `findTag` rides along with `parseHtml` because a caller that parses a
// document almost always wants one element out of it — the `<body>`, to
// compare a conversion's output against its input. Added when
// `examples/12-from-a-single-file/tools/compare.mjs` reached for it and found
// the export list one function short of useful: the alternative was every
// caller hand-rolling the same breadth-first walk.
export { splitDocument, parseHtml, findTag }
