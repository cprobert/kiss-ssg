/**
 * @typedef {Object} SitePart
 * @property {import('./config.js').KissConfig} config the resolved config, the same object as `kiss.config`
 * @property {ReturnType<typeof import('./logger.js').createLogger>} logger the same logger as `kiss.logger`: the site's own, through `stagingLogger`
 * @property {typeof import('handlebars')} handlebars the same environment as `kiss.handlebars`
 * @property {boolean} verbose the same as `kiss.verbose`
 * @property {import('./kiss.js').default} api the public instance: the `this` of a site's callback, the site helpers' registrar argument, and a replay
 * @property {Readonly<import('./run-state.js').RunRequest>} run the request this build was made under, read once at construction
 * @property {boolean} checkMode whether the run asked for a check: build into staging, report, and discard; the real build folder is neither emptied nor written
 * @property {boolean} ownsFolder whether this instance owns its build folder: the author's `cleanBuild`, read before check mode replaces it with `'atomic'`. Under `cleanBuild: false` the folder is shared, so the audit's three folder-walk checks skip
 * @property {boolean} keepFolder a dev restart, which builds in place over the folder the last child left
 * @property {boolean} helpersExplicit whether the author named `folders.helpers` or kiss defaulted to it. Read from the config as supplied, before `resolveConfig` fills the default in, because by then the two are indistinguishable, and they mean opposite things when the folder turns out not to hold a registrar
 * @property {string|null} imageCacheDir the encode cache, resolved in the directory of construction
 */
/**
 * @typedef {Object} LifecyclePart
 * @property {boolean} started whether the build has started (`start(state)` in `lib/kiss.js`)
 * @property {boolean} closing set by `close()`; a closed instance stays closed
 * @property {number} drainDepth how many `complete()` calls are draining. A depth counter rather than a flag: the two calls of the nested pattern can settle in either order, and a saved-and-restored flag left the later one setting it back
 * @property {boolean} generateRequested whether the caller has ever asked for a render pass. `complete()` finishes an unfinished one; it never starts one that was never asked for
 */
/**
 * @typedef {Object} StagingPart
 * @property {string|null} stagingDir the staging sibling every write goes to until `complete()` promotes it. Cleared only by a promotion, so `close()` can still remove a discarded one that a later write recreated
 * @property {string|null} oldDir the sibling the previous output is renamed aside to during the swap
 * @property {string|null} buildTarget the real build folder the staging folder is promoted into
 * @property {boolean} settled whether this build has already promoted or discarded the staging folder
 * @property {string|null} promotedFrom the staging folder a promotion has already swept away. `stagingDir` is cleared by `promote`, but the dependency graph's page keys were recorded while the pages were still being written into staging, so `finishBuild` needs the old prefix to map them back. Not used by the report, whose paths are already real by then
 */
/**
 * One registered page on the stack, as `preparePage` (`lib/page-registry.js`) builds it.
 *
 * @typedef {Object} StackEntry
 * @property {string} view
 * @property {string|null} buildTo
 * @property {import('./kiss-page.js').KissPage} page
 * @property {number} runCount
 * @property {string|null} id
 * @property {boolean} explicit
 * @property {{ model: string, controller: string }} origin
 * @property {number[]} order `[registration, item]`: the order the page was registered in
 */
/**
 * @typedef {Object} FailuresPart
 * @property {import('./kiss.js').BuildFailure[]} list this build's failures. Reassigned, never held: read it at the point of use
 * @property {boolean} reported whether a complete() call has already reported this build's failures. Reset with `list`
 * @property {WeakSet<object>} carried the `list` entries a whole-site replay must carry rather than drop, marked by their producer at the moment it pushes them (`lib/kiss.js`)
 * @property {WeakMap<StackEntry, import('./kiss.js').BuildFailure>} byPage the failure each stack entry's last render recorded, so the next render of that entry can drop it. Keyed on the entry rather than on its `view`, which is the template TEXT for an inline page and is not unique
 */
/**
 * @typedef {Object} RegistryPart
 * @property {import('./kiss.js').PageOptions[]} registrations every page registration as the caller passed it, before any mutation, so a watch replay can re-register each page from its original options
 * @property {WeakMap<object, string>} directories the working directory each registration was made in
 * @property {WeakSet<object>} scanned the registrations `scan()` created, held by identity rather than by a key on the registration itself: `registrations` entries are spread into a re-registration on replay, so any own key would reach the render context and (every key but `config`) the dev-mode `.json` sibling
 * @property {boolean} scanning set while `scanPages` registers, read synchronously by `registerPage`
 * @property {boolean} scanRequested whether `scan()` was called, so a watch replay scans again and picks up new page files
 * @property {boolean} replaying set while a replay re-registers, read synchronously by `registerPage`
 * @property {number} seq the next page registration's place in the order pages were registered in, which places each entry in the stack (`lib/page-registry.js`)
 * @property {{ sitemap: { options: import('./kiss.js').SitemapOptions|null, callback: (urls: import('./kiss.js').SitemapUrl[]) => void|Promise<void> }|null, llms: { options: import('./kiss.js').LlmsOptions, callback: (text: string) => void|Promise<void> }|null, feed: { options: import('./kiss.js').FeedOptions, callback: (text: string) => void|Promise<void> }|null, robots: { options: import('./robots.js').RobotsOptions, callback: (text: string) => void|Promise<void> }|null }} requests the standing `.sitemap()`, `.llms()`, `.feed()` and `.robots()` requests, so a watch replay re-issues each. Not reset by a replay: each is the request, not the result, and the replay's own call re-records it
 */
/**
 * @typedef {Object} RenderPart
 * @property {DependencyGraph} graph which pages rendered which partials, learned from rendering. Read by `handleChange` to scope a partial edit; cleared by a replay, never replaced, because the partials hold it
 * @property {Map<string, string>} bannerTexts each consent banner's text, by hash
 * @property {ReturnType<typeof createImageIndex>} imageIndex what this build's `{{image}}` calls asked for (`lib/images.js`), reset when a replay starts a new build. One object for the life of the instance, because the helpers hold it
 * @property {string[]} partialNames the names the last `registerPartials()` pass registered, so the next one can unregister whatever has since left disk: Handlebars keeps a registration forever otherwise
 * @property {Map<string, Error>} transformFailures the extensions whose `setup` failed. Shared with every registered partial, which reads it when it renders: registration is synchronous, the setups settle later, and a page renders only after they have
 * @property {import('./site-helpers.js').OwnedHelper[]} siteHelpers what the site's own registrar registered on its last load, as `{ name, prior }` pairs, so a reload can undo exactly what that load did — restoring what each registration displaced rather than deleting the name. A kiss built-in the registrar overrode is displaced, not owned, and deleting it silently removed the built-in
 * @property {string[]} builtinHelperNames the helper names kiss itself registered, snapshotted before the site's own registrar can run. Overriding one of these is a legitimate thing for a site to do; re-registering anything else that is already there means the registrar has been run twice
 * @property {Promise<void>} helpersReady the site's own helpers, imported and registered by kiss, awaited by `generate()`. Never rejects
 * @property {Promise<void>} transformsReady every partial transform's `setup`, run once from the constructor and awaited by `generate()` like the helpers. Never rejects
 */
/**
 * One build's work. A replay starts a new one.
 *
 * @typedef {Object} BuildPart
 * @property {StackEntry[]} stack every prepared page. A replay replaces the array
 * @property {Promise<import('./kiss.js').BuildDatum>[]} promises the page chains and registration asset copies: the `data` array `generate()` and `complete()` hand back
 * @property {Promise<unknown>[]} generating render runs, output writes and the pipeline: drained by the settle, never handed back
 * @property {Promise<unknown>[]} callbacks promises returned by generate()/sitemap() callbacks, already given their own catch by `runCallback`, so `drain` can await them without rejecting
 * @property {Promise<unknown>} assetQueue the chain every asset copy and pipeline run is queued on, so they run one after another. Typed on sequencing only: what a copy resolves to is not part of the chain's contract
 * @property {{ byId: Map<string, StackEntry>, withdrawn: Map<string, string[]> }|null} idIndex page identity resolved over the live `stack`, memoised. Never a snapshot — a replay replaces `stack` with a new array, and a page registered after another has already rendered changes the answer — so it is invalidated on every `preparePage` push and reset by a replay
 * @property {Set<string>} idNoticed the ids whose collision notice has been logged, one line per id per build, since the index is rebuilt many times as registration proceeds
 * @property {number} startedAt when this build started. The build report's `duration` is measured from construction, not from the first page: a model that takes ten seconds to fetch is part of the build
 * @property {boolean} debugWritten whether `viewStats()` has put `debug.json` — every page's options and models — into this build. State rather than disk, because that write is not awaited and an audit that looked for the file would race it
 * @property {number|null} finishedAt when this build settled, captured once by `finishBuild`
 * @property {import('./build-report.js').BuildReport|null} report the last settled build's report — assembled once per build, reset with `failures.list` on a watch replay, and handed out by `report()`
 * @property {import('./pipeline.js').PipelineResult[]} pipelineResults what the `config.assets.pipeline` steps did on the last run
 * @property {{ sitemap: string|null, llms: string|null, feed: string|null, redirects: string|null, redirectsJson: string|null }} paths where this build wrote sitemap.xml, llms.txt, the feed, the first host redirects file and `redirects.json`, if it wrote each. Each is filled by a module of its own and is `null` until that module has run, which is not the same as "it ran and found nothing". They are the files as written, so they carry a staging prefix under `'atomic'` and under check and are mapped into the report
 * @property {string[]} redirectsFormats which redirect format ran: with `redirectsFiles`, the two facts a reader of the report needs to know what was actually emitted. `format` is `'custom'` for a writer function — naming the function would put a source-code detail in a machine-readable report
 * @property {string[]} redirectsFiles every file the redirects writer wrote
 * @property {boolean} redirectsUnset whether this build's redirects writer had aliases and no format chosen: the audit's `host-unset` reads it
 * @property {{ links: import('./build-report.js').BuildLinks|null, audit: import('./build-report.js').BuildAudit|null, robots: import('./build-report.js').BuildRobots|null, redirects: import('./build-report.js').BuildRedirects|null, purge: import('./css-purge.js').PurgeResult[]|null, images: import('./build-report.js').BuildImages|null, cacheHeaders: import('./build-report.js').BuildCacheHeaders|null, aikb: import('./build-report.js').BuildAikb|null }} results what each settle step and output found, `null` when it did not run, which is not "it ran and found nothing": `audit` in dev, under `audit.check: false` and on a failed build; `images` when no `{{image}}` was rendered or the encode did not run; `cacheHeaders` when nothing was written. `links` and `audit` latch, for the reason `report` does. `robots` is an object rather than a path, because `Disallow: /` is a fact the report has to carry and a path cannot say. The aikb verdict and the redirect findings are reused by `refreshReport`: neither an asset re-copy nor a helpers reload can change a map of pages and partials or a set of page aliases, so re-deriving them would be cost with no answer attached
 * @property {{ redirects: Promise<void>|null, bannerRegistry: Promise<void>|null, consentClient: Promise<void>|null, cacheHeaders: Promise<void>|null, purge: Promise<void>|null, images: Promise<void>|null }} runs the one run of each settle writer in this build, held as its promise so the two complete() calls of the nested pattern cannot write a file twice — the second of them would be writing into a staging folder the first has already discarded, recreating it
 * @property {{ packages: import('./learning-packages.js').PackagesBuildState }} extensions each extension's state for this build, by name (`lib/extensions.js`): its settle step's latch and result, reset with the rest of the part
 */
/**
 * @typedef {Object} AssetsPart
 * @property {import('./output-registry.js').OutputRegistry} outputs which writer owns each written file
 * @property {ReturnType<typeof import('./asset-manifest.js').createAssetManifest>} manifest what each asset copy emitted, read back by the `asset` helper. Per instance for the same reason the Handlebars environment is: two sites in one process must never link each other's files
 * @property {Set<string>} imageOutputs every variant the last encode wrote, absolute: the next one removes those no page asks for any more
 * @property {{sourceDir: string, targetDir: string, directory: string}} defaultCopy the default asset copy, `folders.assets` → `folders.build`, resolved in the directory of construction
 * @property {Set<string>} copySources every source folder this instance has been asked to copy, resolved: the default asset copy and each `.copyAssets()`. `kiss-ssg images` reads it so a photo in a folder only copied still keeps the width this instance's `{{image}}` recipe needs
 * @property {ReturnType<typeof import('./pipeline.js').createPipeline>|null} pipeline the site's `config.assets.pipeline`. The object owns the watch processes too, so it outlives one build and is torn down in close()
 * @property {Map<string, Set<any>>} sassFailures the Sass failures each `.copyAssets()` owns, keyed on its resolved (source, target) pair and holding the very objects it pushed onto `failures.list`. A copy clears exactly what it recorded last time before recording this time — see `copyAssets()` for why identity cannot be a prefix of the view string
 * @property {Map<string, { sourceDir: string, targetDir: string }>} copies the `.copyAssets()` calls whose stylesheets have an outstanding failure (and only those: `lib/asset-copy.js` drops a copy's entry once it compiles cleanly), keyed the same way and holding the arguments as the caller gave them — the UNSTAGED target, so a replay re-applies staging rather than baking in a staging path that has since been promoted
 * @property {Map<string, {sourceDir: string, targetDir: string}>} restorable the copies whose owner still has a producer in the output registry, so a released page claim can restore them
 */
/**
 * @typedef {Object} WatchPart
 * @property {ReturnType<typeof import('./watcher.js').createWatcher>|null} watcher the file watcher, started once by `watch()`
 * @property {{ ready: Promise<void>, refresh: (path?: string) => void, close: () => Promise<void> }|null} devServer the dev server, or the command's over the channel under `kiss-ssg dev`
 * @property {Promise<void>|null} inFlight the rebuild queue's one in-flight slot
 * @property {boolean} pendingReplay the pending slot's "replay" bit, which supersedes every scoped target
 * @property {Set<StackEntry>} pendingTargets the pending slot's scoped targets
 * @property {Map<string, string>} pendingAssets the edited assets waiting for the queue, each with its watcher event
 * @property {string[]} unswept build-folder paths a replay could not sweep because it threw before it had re-queued the site. The next replay adds them back to its own `previous`
 */
/**
 * @typedef {Object} BuildState
 * @property {SitePart} site filled by the constructor (`lib/kiss.js`) and fixed after; everything reads it
 * @property {LifecyclePart} lifecycle written by `lib/kiss.js`
 * @property {{ packages: import('./learning-packages.js').PackagesInstanceState }} extensions each extension's state for this instance, by name (`lib/extensions.js`), written by its own steps and kept across builds: never reset by a replay
 * @property {StagingPart} staging written by `lib/staging.js`, under `cleanBuild: 'atomic'` and check; `stagingDir` and `oldDir` are first set by the folder setup in `lib/kiss.js`
 * @property {FailuresPart} failures pushed by every producer (`kiss.js`, `page-registry.js`, `asset-copy.js`, `site-helpers.js`, the settle steps in `build-finish.js`), filtered by a replay (`rebuild.js`) and by the ledger functions below
 * @property {RegistryPart} registry written by `lib/page-registry.js`; the standing requests by `lib/kiss.js`, `replaying` by `lib/rebuild.js`
 * @property {RenderPart} render written by `lib/kiss.js` (setup), `lib/site-helpers.js` (the site's helpers) and `lib/rebuild.js` (a helpers reload); `graph` and `transformFailures` are also written through the references `lib/partials.js` and the helpers hold
 * @property {AssetsPart} assets written by `lib/asset-copy.js`; `outputs`, `manifest` and `defaultCopy` filled by the constructor, `pipeline` by the start, `imageOutputs` by the images step (`lib/build-finish.js`)
 * @property {BuildPart} build one build's work, written by its producers across `lib/`; reset by a replay (`resetBuild`)
 * @property {WatchPart} watch written by `lib/rebuild.js`; the watcher and dev server first set by the start (`lib/kiss.js`)
 */
/**
 * The `build` part at its initial values: a new build's.
 *
 * @returns {BuildPart}
 */
export function freshBuild(): BuildPart;
/**
 * A new state at its initial values. `logger`, `handlebars`, `verbose`,
 * `outputs`, `manifest` and `defaultCopy` are filled in by the constructor:
 * the logger is built over this state.
 *
 * @param {{ config: import('./config.js').KissConfig, api: import('./kiss.js').default, run: import('./run-state.js').RunRequest }} from
 * @returns {BuildState}
 */
export function createBuildState({ config, api, run }: {
    config: import("./config.js").KissConfig;
    api: import("./kiss.js").default;
    run: import("./run-state.js").RunRequest;
}): BuildState;
/**
 * Starts a new build in place: every `build` field back at `freshBuild()`'s
 * value, and the three long-lived indexes cleared by their own methods,
 * because closures hold them by reference. `state.build` keeps its identity.
 *
 * @param {Pick<BuildState, 'build'|'render'|'assets'>} state
 */
export function resetBuild(state: Pick<BuildState, "build" | "render" | "assets">): void;
/**
 * @param {Pick<BuildState, 'build'>} state
 * @param {boolean} [skipCallbacks]
 */
export function drain(state: Pick<BuildState, "build">, skipCallbacks?: boolean): Promise<void>;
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
 * @param {Pick<BuildState, 'failures'>} state
 * @param {StackEntry} entry
 * @param {Error} error
 */
export function recordPageFailure(state: Pick<BuildState, "failures">, entry: StackEntry, error: Error): void;
/**
 * Drops the failure a previous render of this entry recorded, if any —
 * called by whatever is about to re-render it.
 *
 * @param {Pick<BuildState, 'failures'>} state
 * @param {StackEntry} entry
 */
export function clearPageFailure(state: Pick<BuildState, "failures">, entry: StackEntry): void;
/**
 * Marks a failure as one a whole-site replay carries rather than drops,
 * and returns it so the caller can push it in one expression.
 *
 * The bar is that the failure must still be TRUE after a replay — which is
 * satisfied either by a producer that re-checks it (`copyAssets`,
 * `reloadSiteHelpers`) or by one whose failure is terminal and can never stop
 * being true (`<dev server>`: startup runs once and nothing
 * retries it). An earlier version of this block said only the first half,
 * which made the one deliberate terminal case read as a mistake.
 *
 * @template {{ view: string }} T
 * @param {Pick<BuildState, 'failures'>} state
 * @param {T} failure
 * @returns {T}
 */
export function carry<T extends {
    view: string;
}>(state: Pick<BuildState, "failures">, failure: T): T;
/**
 * @param {object} kiss
 * @param {BuildState} state
 */
export function bindState(kiss: object, state: BuildState): void;
/**
 * @param {object} kiss
 * @returns {BuildState}
 */
export function stateOf(kiss: object): BuildState;
export type SitePart = {
    /**
     * the resolved config, the same object as `kiss.config`
     */
    config: import("./config.js").KissConfig;
    /**
     * the same logger as `kiss.logger`: the site's own, through `stagingLogger`
     */
    logger: ReturnType<typeof import("./logger.js").createLogger>;
    /**
     * the same environment as `kiss.handlebars`
     */
    handlebars: typeof import("handlebars");
    /**
     * the same as `kiss.verbose`
     */
    verbose: boolean;
    /**
     * the public instance: the `this` of a site's callback, the site helpers' registrar argument, and a replay
     */
    api: import("./kiss.js").default;
    /**
     * the request this build was made under, read once at construction
     */
    run: Readonly<import("./run-state.js").RunRequest>;
    /**
     * whether the run asked for a check: build into staging, report, and discard; the real build folder is neither emptied nor written
     */
    checkMode: boolean;
    /**
     * whether this instance owns its build folder: the author's `cleanBuild`, read before check mode replaces it with `'atomic'`. Under `cleanBuild: false` the folder is shared, so the audit's three folder-walk checks skip
     */
    ownsFolder: boolean;
    /**
     * a dev restart, which builds in place over the folder the last child left
     */
    keepFolder: boolean;
    /**
     * whether the author named `folders.helpers` or kiss defaulted to it. Read from the config as supplied, before `resolveConfig` fills the default in, because by then the two are indistinguishable, and they mean opposite things when the folder turns out not to hold a registrar
     */
    helpersExplicit: boolean;
    /**
     * the encode cache, resolved in the directory of construction
     */
    imageCacheDir: string | null;
};
export type LifecyclePart = {
    /**
     * whether the build has started (`start(state)` in `lib/kiss.js`)
     */
    started: boolean;
    /**
     * set by `close()`; a closed instance stays closed
     */
    closing: boolean;
    /**
     * how many `complete()` calls are draining. A depth counter rather than a flag: the two calls of the nested pattern can settle in either order, and a saved-and-restored flag left the later one setting it back
     */
    drainDepth: number;
    /**
     * whether the caller has ever asked for a render pass. `complete()` finishes an unfinished one; it never starts one that was never asked for
     */
    generateRequested: boolean;
};
export type StagingPart = {
    /**
     * the staging sibling every write goes to until `complete()` promotes it. Cleared only by a promotion, so `close()` can still remove a discarded one that a later write recreated
     */
    stagingDir: string | null;
    /**
     * the sibling the previous output is renamed aside to during the swap
     */
    oldDir: string | null;
    /**
     * the real build folder the staging folder is promoted into
     */
    buildTarget: string | null;
    /**
     * whether this build has already promoted or discarded the staging folder
     */
    settled: boolean;
    /**
     * the staging folder a promotion has already swept away. `stagingDir` is cleared by `promote`, but the dependency graph's page keys were recorded while the pages were still being written into staging, so `finishBuild` needs the old prefix to map them back. Not used by the report, whose paths are already real by then
     */
    promotedFrom: string | null;
};
/**
 * One registered page on the stack, as `preparePage` (`lib/page-registry.js`) builds it.
 */
export type StackEntry = {
    view: string;
    buildTo: string | null;
    page: import("./kiss-page.js").KissPage;
    runCount: number;
    id: string | null;
    explicit: boolean;
    origin: {
        model: string;
        controller: string;
    };
    /**
     * `[registration, item]`: the order the page was registered in
     */
    order: number[];
};
export type FailuresPart = {
    /**
     * this build's failures. Reassigned, never held: read it at the point of use
     */
    list: import("./kiss.js").BuildFailure[];
    /**
     * whether a complete() call has already reported this build's failures. Reset with `list`
     */
    reported: boolean;
    /**
     * the `list` entries a whole-site replay must carry rather than drop, marked by their producer at the moment it pushes them (`lib/kiss.js`)
     */
    carried: WeakSet<object>;
    /**
     * the failure each stack entry's last render recorded, so the next render of that entry can drop it. Keyed on the entry rather than on its `view`, which is the template TEXT for an inline page and is not unique
     */
    byPage: WeakMap<StackEntry, import("./kiss.js").BuildFailure>;
};
export type RegistryPart = {
    /**
     * every page registration as the caller passed it, before any mutation, so a watch replay can re-register each page from its original options
     */
    registrations: import("./kiss.js").PageOptions[];
    /**
     * the working directory each registration was made in
     */
    directories: WeakMap<object, string>;
    /**
     * the registrations `scan()` created, held by identity rather than by a key on the registration itself: `registrations` entries are spread into a re-registration on replay, so any own key would reach the render context and (every key but `config`) the dev-mode `.json` sibling
     */
    scanned: WeakSet<object>;
    /**
     * set while `scanPages` registers, read synchronously by `registerPage`
     */
    scanning: boolean;
    /**
     * whether `scan()` was called, so a watch replay scans again and picks up new page files
     */
    scanRequested: boolean;
    /**
     * set while a replay re-registers, read synchronously by `registerPage`
     */
    replaying: boolean;
    /**
     * the next page registration's place in the order pages were registered in, which places each entry in the stack (`lib/page-registry.js`)
     */
    seq: number;
    /**
     * the standing `.sitemap()`, `.llms()`, `.feed()` and `.robots()` requests, so a watch replay re-issues each. Not reset by a replay: each is the request, not the result, and the replay's own call re-records it
     */
    requests: {
        sitemap: {
            options: import("./kiss.js").SitemapOptions | null;
            callback: (urls: import("./kiss.js").SitemapUrl[]) => void | Promise<void>;
        } | null;
        llms: {
            options: import("./kiss.js").LlmsOptions;
            callback: (text: string) => void | Promise<void>;
        } | null;
        feed: {
            options: import("./kiss.js").FeedOptions;
            callback: (text: string) => void | Promise<void>;
        } | null;
        robots: {
            options: import("./robots.js").RobotsOptions;
            callback: (text: string) => void | Promise<void>;
        } | null;
    };
};
export type RenderPart = {
    /**
     * which pages rendered which partials, learned from rendering. Read by `handleChange` to scope a partial edit; cleared by a replay, never replaced, because the partials hold it
     */
    graph: DependencyGraph;
    /**
     * each consent banner's text, by hash
     */
    bannerTexts: Map<string, string>;
    /**
     * what this build's `{{image}}` calls asked for (`lib/images.js`), reset when a replay starts a new build. One object for the life of the instance, because the helpers hold it
     */
    imageIndex: ReturnType<typeof createImageIndex>;
    /**
     * the names the last `registerPartials()` pass registered, so the next one can unregister whatever has since left disk: Handlebars keeps a registration forever otherwise
     */
    partialNames: string[];
    /**
     * the extensions whose `setup` failed. Shared with every registered partial, which reads it when it renders: registration is synchronous, the setups settle later, and a page renders only after they have
     */
    transformFailures: Map<string, Error>;
    /**
     * what the site's own registrar registered on its last load, as `{ name, prior }` pairs, so a reload can undo exactly what that load did — restoring what each registration displaced rather than deleting the name. A kiss built-in the registrar overrode is displaced, not owned, and deleting it silently removed the built-in
     */
    siteHelpers: import("./site-helpers.js").OwnedHelper[];
    /**
     * the helper names kiss itself registered, snapshotted before the site's own registrar can run. Overriding one of these is a legitimate thing for a site to do; re-registering anything else that is already there means the registrar has been run twice
     */
    builtinHelperNames: string[];
    /**
     * the site's own helpers, imported and registered by kiss, awaited by `generate()`. Never rejects
     */
    helpersReady: Promise<void>;
    /**
     * every partial transform's `setup`, run once from the constructor and awaited by `generate()` like the helpers. Never rejects
     */
    transformsReady: Promise<void>;
};
/**
 * One build's work. A replay starts a new one.
 */
export type BuildPart = {
    /**
     * every prepared page. A replay replaces the array
     */
    stack: StackEntry[];
    /**
     * the page chains and registration asset copies: the `data` array `generate()` and `complete()` hand back
     */
    promises: Promise<import("./kiss.js").BuildDatum>[];
    /**
     * render runs, output writes and the pipeline: drained by the settle, never handed back
     */
    generating: Promise<unknown>[];
    /**
     * promises returned by generate()/sitemap() callbacks, already given their own catch by `runCallback`, so `drain` can await them without rejecting
     */
    callbacks: Promise<unknown>[];
    /**
     * the chain every asset copy and pipeline run is queued on, so they run one after another. Typed on sequencing only: what a copy resolves to is not part of the chain's contract
     */
    assetQueue: Promise<unknown>;
    /**
     * page identity resolved over the live `stack`, memoised. Never a snapshot — a replay replaces `stack` with a new array, and a page registered after another has already rendered changes the answer — so it is invalidated on every `preparePage` push and reset by a replay
     */
    idIndex: {
        byId: Map<string, StackEntry>;
        withdrawn: Map<string, string[]>;
    } | null;
    /**
     * the ids whose collision notice has been logged, one line per id per build, since the index is rebuilt many times as registration proceeds
     */
    idNoticed: Set<string>;
    /**
     * when this build started. The build report's `duration` is measured from construction, not from the first page: a model that takes ten seconds to fetch is part of the build
     */
    startedAt: number;
    /**
     * whether `viewStats()` has put `debug.json` — every page's options and models — into this build. State rather than disk, because that write is not awaited and an audit that looked for the file would race it
     */
    debugWritten: boolean;
    /**
     * when this build settled, captured once by `finishBuild`
     */
    finishedAt: number | null;
    /**
     * the last settled build's report — assembled once per build, reset with `failures.list` on a watch replay, and handed out by `report()`
     */
    report: import("./build-report.js").BuildReport | null;
    /**
     * what the `config.assets.pipeline` steps did on the last run
     */
    pipelineResults: import("./pipeline.js").PipelineResult[];
    /**
     * where this build wrote sitemap.xml, llms.txt, the feed, the first host redirects file and `redirects.json`, if it wrote each. Each is filled by a module of its own and is `null` until that module has run, which is not the same as "it ran and found nothing". They are the files as written, so they carry a staging prefix under `'atomic'` and under check and are mapped into the report
     */
    paths: {
        sitemap: string | null;
        llms: string | null;
        feed: string | null;
        redirects: string | null;
        redirectsJson: string | null;
    };
    /**
     * which redirect format ran: with `redirectsFiles`, the two facts a reader of the report needs to know what was actually emitted. `format` is `'custom'` for a writer function — naming the function would put a source-code detail in a machine-readable report
     */
    redirectsFormats: string[];
    /**
     * every file the redirects writer wrote
     */
    redirectsFiles: string[];
    /**
     * whether this build's redirects writer had aliases and no format chosen: the audit's `host-unset` reads it
     */
    redirectsUnset: boolean;
    /**
     * what each settle step and output found, `null` when it did not run, which is not "it ran and found nothing": `audit` in dev, under `audit.check: false` and on a failed build; `images` when no `{{image}}` was rendered or the encode did not run; `cacheHeaders` when nothing was written. `links` and `audit` latch, for the reason `report` does. `robots` is an object rather than a path, because `Disallow: /` is a fact the report has to carry and a path cannot say. The aikb verdict and the redirect findings are reused by `refreshReport`: neither an asset re-copy nor a helpers reload can change a map of pages and partials or a set of page aliases, so re-deriving them would be cost with no answer attached
     */
    results: {
        links: import("./build-report.js").BuildLinks | null;
        audit: import("./build-report.js").BuildAudit | null;
        robots: import("./build-report.js").BuildRobots | null;
        redirects: import("./build-report.js").BuildRedirects | null;
        purge: import("./css-purge.js").PurgeResult[] | null;
        images: import("./build-report.js").BuildImages | null;
        cacheHeaders: import("./build-report.js").BuildCacheHeaders | null;
        aikb: import("./build-report.js").BuildAikb | null;
    };
    /**
     * the one run of each settle writer in this build, held as its promise so the two complete() calls of the nested pattern cannot write a file twice — the second of them would be writing into a staging folder the first has already discarded, recreating it
     */
    runs: {
        redirects: Promise<void> | null;
        bannerRegistry: Promise<void> | null;
        consentClient: Promise<void> | null;
        cacheHeaders: Promise<void> | null;
        purge: Promise<void> | null;
        images: Promise<void> | null;
    };
    /**
     * each extension's state for this build, by name (`lib/extensions.js`): its settle step's latch and result, reset with the rest of the part
     */
    extensions: {
        packages: import("./learning-packages.js").PackagesBuildState;
    };
};
export type AssetsPart = {
    /**
     * which writer owns each written file
     */
    outputs: import("./output-registry.js").OutputRegistry;
    /**
     * what each asset copy emitted, read back by the `asset` helper. Per instance for the same reason the Handlebars environment is: two sites in one process must never link each other's files
     */
    manifest: ReturnType<typeof import("./asset-manifest.js").createAssetManifest>;
    /**
     * every variant the last encode wrote, absolute: the next one removes those no page asks for any more
     */
    imageOutputs: Set<string>;
    /**
     * the default asset copy, `folders.assets` → `folders.build`, resolved in the directory of construction
     */
    defaultCopy: {
        sourceDir: string;
        targetDir: string;
        directory: string;
    };
    /**
     * every source folder this instance has been asked to copy, resolved: the default asset copy and each `.copyAssets()`. `kiss-ssg images` reads it so a photo in a folder only copied still keeps the width this instance's `{{image}}` recipe needs
     */
    copySources: Set<string>;
    /**
     * the site's `config.assets.pipeline`. The object owns the watch processes too, so it outlives one build and is torn down in close()
     */
    pipeline: ReturnType<typeof import("./pipeline.js").createPipeline> | null;
    /**
     * the Sass failures each `.copyAssets()` owns, keyed on its resolved (source, target) pair and holding the very objects it pushed onto `failures.list`. A copy clears exactly what it recorded last time before recording this time — see `copyAssets()` for why identity cannot be a prefix of the view string
     */
    sassFailures: Map<string, Set<any>>;
    /**
     * the `.copyAssets()` calls whose stylesheets have an outstanding failure (and only those: `lib/asset-copy.js` drops a copy's entry once it compiles cleanly), keyed the same way and holding the arguments as the caller gave them — the UNSTAGED target, so a replay re-applies staging rather than baking in a staging path that has since been promoted
     */
    copies: Map<string, {
        sourceDir: string;
        targetDir: string;
    }>;
    /**
     * the copies whose owner still has a producer in the output registry, so a released page claim can restore them
     */
    restorable: Map<string, {
        sourceDir: string;
        targetDir: string;
    }>;
};
export type WatchPart = {
    /**
     * the file watcher, started once by `watch()`
     */
    watcher: ReturnType<typeof import("./watcher.js").createWatcher> | null;
    /**
     * the dev server, or the command's over the channel under `kiss-ssg dev`
     */
    devServer: {
        ready: Promise<void>;
        refresh: (path?: string) => void;
        close: () => Promise<void>;
    } | null;
    /**
     * the rebuild queue's one in-flight slot
     */
    inFlight: Promise<void> | null;
    /**
     * the pending slot's "replay" bit, which supersedes every scoped target
     */
    pendingReplay: boolean;
    /**
     * the pending slot's scoped targets
     */
    pendingTargets: Set<StackEntry>;
    /**
     * the edited assets waiting for the queue, each with its watcher event
     */
    pendingAssets: Map<string, string>;
    /**
     * build-folder paths a replay could not sweep because it threw before it had re-queued the site. The next replay adds them back to its own `previous`
     */
    unswept: string[];
};
export type BuildState = {
    /**
     * filled by the constructor (`lib/kiss.js`) and fixed after; everything reads it
     */
    site: SitePart;
    /**
     * written by `lib/kiss.js`
     */
    lifecycle: LifecyclePart;
    /**
     * each extension's state for this instance, by name (`lib/extensions.js`), written by its own steps and kept across builds: never reset by a replay
     */
    extensions: {
        packages: import("./learning-packages.js").PackagesInstanceState;
    };
    /**
     * written by `lib/staging.js`, under `cleanBuild: 'atomic'` and check; `stagingDir` and `oldDir` are first set by the folder setup in `lib/kiss.js`
     */
    staging: StagingPart;
    /**
     * pushed by every producer (`kiss.js`, `page-registry.js`, `asset-copy.js`, `site-helpers.js`, the settle steps in `build-finish.js`), filtered by a replay (`rebuild.js`) and by the ledger functions below
     */
    failures: FailuresPart;
    /**
     * written by `lib/page-registry.js`; the standing requests by `lib/kiss.js`, `replaying` by `lib/rebuild.js`
     */
    registry: RegistryPart;
    /**
     * written by `lib/kiss.js` (setup), `lib/site-helpers.js` (the site's helpers) and `lib/rebuild.js` (a helpers reload); `graph` and `transformFailures` are also written through the references `lib/partials.js` and the helpers hold
     */
    render: RenderPart;
    /**
     * written by `lib/asset-copy.js`; `outputs`, `manifest` and `defaultCopy` filled by the constructor, `pipeline` by the start, `imageOutputs` by the images step (`lib/build-finish.js`)
     */
    assets: AssetsPart;
    /**
     * one build's work, written by its producers across `lib/`; reset by a replay (`resetBuild`)
     */
    build: BuildPart;
    /**
     * written by `lib/rebuild.js`; the watcher and dev server first set by the start (`lib/kiss.js`)
     */
    watch: WatchPart;
};
import { DependencyGraph } from './dependency-graph.js';
import { createImageIndex } from './images.js';
