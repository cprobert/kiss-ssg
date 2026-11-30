/**
 * @typedef {Object} SitePart
 * @property {import('./config.js').KissConfig} config the resolved config, the same object as `kiss.config`
 * @property {ReturnType<typeof import('./logger.js').createLogger>} logger the same logger as `kiss.logger`: the site's own, through `stagingLogger`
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
 * @property {boolean} started whether the build has started (`_start()`)
 * @property {boolean} closing set by `close()`; a closed instance stays closed
 * @property {number} drainDepth how many `complete()` calls are draining. A depth counter rather than a flag: the two calls of the nested pattern can settle in either order, and a saved-and-restored flag left the later one setting it back
 * @property {boolean} generateRequested whether the caller has ever asked for a render pass. `complete()` finishes an unfinished one; it never starts one that was never asked for
 * @property {boolean} packagesDevNoticed said once per instance: a dev build writes no packages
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
 * @property {number} order
 */
/**
 * @typedef {Object} FailuresPart
 * @property {import('./kiss.js').BuildFailure[]} list this build's failures. Reassigned, never held: read it at the point of use
 * @property {boolean} reported whether a complete() call has already reported this build's failures. Reset with `list`
 * @property {WeakSet<object>} carried the `list` entries a whole-site replay must carry rather than drop, marked by their producer at the moment it pushes them (`lib/kiss.js`)
 * @property {WeakMap<StackEntry, import('./kiss.js').BuildFailure>} byPage the failure each stack entry's last render recorded, so the next render of that entry can drop it. Keyed on the entry rather than on its `view`, which is the template TEXT for an inline page and is not unique
 */
/**
 * @typedef {Object} AssetsPart
 * @property {import('./output-registry.js').OutputRegistry} outputs which writer owns each written file
 * @property {ReturnType<typeof import('./asset-manifest.js').createAssetManifest>} manifest what each asset copy emitted, read back by the `asset` helper. Per instance for the same reason the Handlebars environment is: two sites in one process must never link each other's files
 */
/**
 * @typedef {Object} BuildState
 * @property {SitePart} site fixed at configure; everything reads it
 * @property {LifecyclePart} lifecycle written by `lib/kiss.js`
 * @property {StagingPart} staging written by `lib/staging.js`, under `cleanBuild: 'atomic'` and check
 * @property {FailuresPart} failures written through the ledger functions below
 * @property {AssetsPart} assets written by `lib/asset-copy.js`
 */
/**
 * A new state at its initial values. `logger`, `outputs` and `manifest` are
 * filled in by the constructor: the logger is built over this state.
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
 * `_loadHelpers`) or by one whose failure is terminal and can never stop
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
     * whether the build has started (`_start()`)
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
    /**
     * said once per instance: a dev build writes no packages
     */
    packagesDevNoticed: boolean;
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
    order: number;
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
export type AssetsPart = {
    /**
     * which writer owns each written file
     */
    outputs: import("./output-registry.js").OutputRegistry;
    /**
     * what each asset copy emitted, read back by the `asset` helper. Per instance for the same reason the Handlebars environment is: two sites in one process must never link each other's files
     */
    manifest: ReturnType<typeof import("./asset-manifest.js").createAssetManifest>;
};
export type BuildState = {
    /**
     * fixed at configure; everything reads it
     */
    site: SitePart;
    /**
     * written by `lib/kiss.js`
     */
    lifecycle: LifecyclePart;
    /**
     * written by `lib/staging.js`, under `cleanBuild: 'atomic'` and check
     */
    staging: StagingPart;
    /**
     * written through the ledger functions below
     */
    failures: FailuresPart;
    /**
     * written by `lib/asset-copy.js`
     */
    assets: AssetsPart;
};
