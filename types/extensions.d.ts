/**
 * The resolved value of a config key an extension owns.
 *
 * @param {string} key
 * @param {unknown} supplied the site's value for it
 * @param {{ defaults: any, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T> }} tools
 */
export function resolveExtensionConfig(key: string, supplied: unknown, tools: {
    defaults: any;
    withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T>;
}): any;
/**
 * The first problem any extension finds with a page's options, or `null`.
 *
 * @param {Record<string, any>} options
 * @returns {string|null}
 */
export function pageOptionProblem(options: Record<string, any>): string | null;
/**
 * The facts this page needs read from its written bytes.
 *
 * @param {{ dev: boolean, options: Record<string, any>|undefined }} page
 * @returns {PageFact[]}
 */
export function wantedPageFacts(page: {
    dev: boolean;
    options: Record<string, any> | undefined;
}): PageFact[];
/**
 * Registers every extension's helpers. `registerHandlebarsHelpers` calls it
 * at `scormBridge`'s position, so `kiss.handlebars.helpers` keeps its order.
 *
 * @param {typeof import('handlebars')} hbs
 * @param {{ config: import('./config.js').KissConfig, logger: ReturnType<typeof import('./logger.js').createLogger> }} context
 */
export function registerExtensionHelpers(hbs: typeof import("handlebars"), context: {
    config: import("./config.js").KissConfig;
    logger: ReturnType<typeof import("./logger.js").createLogger>;
}): void;
/**
 * The raw value of the report key an extension fills.
 *
 * @param {string} key
 * @param {Pick<BuildState, 'site'|'build'>} state
 * @param {ReportContext} context
 * @returns {unknown}
 */
export function collectReportSection(key: string, state: Pick<BuildState, "site" | "build">, context: ReportContext): unknown;
/** @returns {ExtensionStep[]} every extension's settle steps */
export function extensionSteps(): ExtensionStep[];
/**
 * Each extension's state for one build, by name: built by `freshBuild()`, so a
 * replay resets it.
 *
 * @returns {Record<string, object>}
 */
export function freshExtensionBuildState(): Record<string, object>;
/**
 * Each extension's state for one instance, by name: built once, outside the
 * build's reset.
 *
 * @returns {Record<string, object>}
 */
export function freshExtensionInstanceState(): Record<string, object>;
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
export const BUILT_IN_EXTENSIONS: readonly Extension[];
/**
 * Every settle step, core's and each extension's, in the order `complete()`
 * walks them (`lib/build-finish.js` builds `SETTLE_STEPS` from it). Names, not
 * functions, so a person reads the whole order here.
 */
export const SETTLE_ORDER: readonly string[];
export type BuildState = import("./build-state.js").BuildState;
/**
 * What core hands an extension's settle step, so the extension file need not
 * import a core module (the contract's §2 leaf rule).
 */
export type StepContext = {
    stackForRecord: typeof import("./page-registry.js").stackForRecord;
    writeRoot: typeof import("./staging.js").writeRoot;
    packageSize: typeof import("./build-report.js").packageSize;
};
export type ExtensionStep = {
    /**
     * its name in `SETTLE_ORDER`
     */
    name: string;
    stage: "finalise" | "verify";
    /**
     * its own latch and its own skip conditions are inside it
     */
    run: (state: BuildState, context: StepContext) => Promise<unknown> | void;
};
/**
 * A fact an extension reads from each written HTML page, in the one pass
 * `describeOutput` makes (`lib/kiss-page.js`).
 */
export type PageFact = {
    /**
     * the key under `page.facts`
     */
    name: string;
    /**
     * whether this page needs it
     */
    wants: (page: {
        dev: boolean;
        options: Record<string, any> | undefined;
    }) => boolean;
    /**
     * from the bytes as a read of the file gives them back (the UTF-8 round trip)
     */
    extract: (read: string) => unknown;
};
/**
 * What core hands an extension's report `collect`.
 */
export type ReportContext = {
    stackForRecord: typeof import("./page-registry.js").stackForRecord;
};
/**
 * An extension's section of the build report: the raw value core puts at
 * `key`. Core keeps the key's position, the mapping out of staging, the
 * failure rule and the summary lines (`lib/build-report.js`, which imports
 * no extension, so no command loads one).
 */
export type ReportSection = {
    /**
     * the report key it fills
     */
    key: string;
    /**
     * read at every assembly of the report, `refreshReport()` included
     */
    collect: (state: Pick<BuildState, "site" | "build">, context: ReportContext) => unknown;
};
/**
 * A built-in extension. Every slot is optional.
 */
export type Extension = {
    name: string;
    /**
     * resolves a config key core declares; `key` is its path, dotted for a nested key (`'assets.purge'`), matched as a string
     */
    config?: {
        key: string;
        resolve: (supplied: any, tools: {
            defaults: any;
            withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T>;
        }) => any;
    };
    /**
     * per page option, the problem with its value, or `null`
     */
    pageOptions?: Record<string, (value: unknown) => string | null>;
    pageFacts?: PageFact[];
    helpers?: (hbs: typeof import("handlebars"), context: {
        config: import("./config.js").KissConfig;
        logger: ReturnType<typeof import("./logger.js").createLogger>;
    }) => void;
    steps?: ExtensionStep[];
    /**
     * each build's state (reset with the build) and the instance's (kept)
     */
    state?: {
        build?: () => object;
        instance?: () => object;
    };
    report?: ReportSection;
};
