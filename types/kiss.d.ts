export default Kiss;
export type BuildReport = import("./build-report.js").BuildReport;
export type BuildPage = import("./build-report.js").BuildPage;
export type BuildAsset = import("./build-report.js").BuildAsset;
export type BuildReportFailure = import("./build-report.js").BuildReportFailure;
export type BuildPipelineStep = import("./build-report.js").BuildPipelineStep;
export type BuildAikb = import("./build-report.js").BuildAikb;
export type BuildLinks = import("./build-report.js").BuildLinks;
export type BuildBrokenLink = import("./build-report.js").BuildBrokenLink;
export type BuildRedirects = import("./build-report.js").BuildRedirects;
export type BuildRobots = import("./build-report.js").BuildRobots;
export type SiteMap = import("./aikb.js").SiteMap;
export type PipelineStep = import("./pipeline.js").PipelineStep;
export type KissConfig = import("./config.js").KissConfig;
export type KissConfigInput = import("./config.js").KissConfigInput;
export type KissFolders = import("./config.js").KissFolders;
/**
 * The documented options of one page. Only `view` is required. Any key not
 * listed here is allowed too — `PageOptions` adds an index signature for them —
 * and reaches the template as top-level render context.
 */
export type PageOptionsKnown = {
    /**
     * a `.hbs` filename relative to `config.folders.pages`, or a template string
     */
    view: string;
    /**
     * this page's identity, what `{{link "<id>"}}` resolves. Default: the view's route without its extension (`blog/listing.hbs` → `blog/listing`); on a `.pages()` fan-out the registration's `id` is the *prefix* its items' default ids use (`<prefix>/<slug>`) and a *record*'s own `id` wins outright, the way `aliases` belongs to the record. An inline template and a `generate: false` page have no id
     */
    id?: string;
    /**
     * a `.json` filename, a models folder name, an `http(s)://` URL, a plain object or an array — and the resolved data itself by the time a controller sees it
     */
    model?: any;
    /**
     * a `.js` filename relative to `config.folders.controllers`, or the function itself
     */
    controller?: string | KissController;
    /**
     * filled from `model.title` when the model has one and this is unset
     */
    title?: string;
    description?: string;
    /**
     * output folder, inferred from `view` when omitted
     */
    path?: string;
    /**
     * output filename, inferred from `view` when omitted
     */
    slug?: string;
    /**
     * output extension, default `html`
     */
    ext?: string;
    /**
     * `false` skips building this one page entirely
     */
    generate?: boolean;
    /**
     * per-page config overrides, merged over the site config for this page alone
     */
    config?: KissConfigInput;
    /**
     * keep this page out of `sitemap.xml`
     */
    ignoreSitemap?: boolean;
    /**
     * omitted from the XML unless set (Google ignores it)
     */
    sitemapPriority?: string;
    /**
     * omitted from the XML unless set (Google ignores it)
     */
    sitemapChangefreq?: string;
    /**
     * the page's `<lastmod>`, written as given; without it the page's `updated`, then its `date`, and otherwise no `<lastmod>` at all
     */
    sitemapLastmod?: string;
    /**
     * when the page last changed; the sitemap's `<lastmod>` before `date`, read from the options and then the model
     */
    updated?: Date | number | string;
    /**
     * keep this page out of `llms.txt`
     */
    ignoreLlms?: boolean;
    /**
     * the `llms.txt` section this page is listed under, overriding its path
     */
    llmsSection?: string;
    /**
     * keep this page out of the `.feed()` document
     */
    ignoreFeed?: boolean;
    /**
     * the page's date; `.feed()` orders by it and leaves out a page without one (the field name is `.feed()`'s `dateField`)
     */
    date?: Date | number | string;
    /**
     * the learning package this page is a member of, a lowercase slug (`espresso-basics`); the page then needs an `id`, which its package identifiers are made from (GUIDE.md § Learning packages)
     */
    package?: string;
    /**
     * the heading this page is grouped under in its package's table of contents
     */
    packageSection?: string;
    /**
     * old URL paths this page now answers (`['/old-slug']`); each becomes one `301` line in `<build>/_redirects`. On a `.pages()` fan-out it belongs to the *record*, not to the registration
     */
    aliases?: string[];
};
/**
 * The options `.page()` takes: {@link PageOptionsKnown} plus any extra keys of
 * your own, which the page renders with.
 */
export type PageOptions = PageOptionsKnown & Record<string, any>;
/**
 * The options `.pages()` takes. Identical to {@link PageOptions}: the fan-out
 * requirement is that the model *resolves* to an array — a `.json` file or
 * models folder holding one, a URL that returns one, or an array passed
 * directly — which is a property of the resolved data, not of the option.
 */
export type PagesOptions = PageOptions;
/**
 * What a controller returns: any subset of the page's options, merged over
 * them. Returning nothing leaves the options as they were.
 */
export type PageOptionsPatch = Partial<PageOptionsKnown> & Record<string, any>;
/**
 * A page's controller, run once its model has resolved and before the page is
 * prepared. Synchronous: the patch is spread over the options as it is
 * returned, so a promise would be spread rather than awaited. A controller that
 * throws fails that page and makes `complete()` reject.
 */
export type KissController = (options: PageOptions) => PageOptionsPatch | void;
/**
 * One entry of the array `.generate()` and `.complete()` hand back: one
 * resolved model, in registration order. The default asset copy is
 * queued first, so entry 0 is that copy rather than your first page — look
 * models up with `.getModelByID()` instead of by position.
 */
export type BuildDatum = {
    /**
     * the model filename or URL; an object model gets a hash, a page with no model has no id
     */
    id?: string;
    /**
     * the resolved model, or `null` when it failed to resolve
     */
    data: any;
    /**
     * why the model failed to resolve
     */
    error?: Error;
};
export type BuildData = BuildDatum[];
/**
 * One thing that failed to build. `buildTo` is `null` when the failure happened
 * before the page had an output path — a controller, a `.pages()` item, a
 * `generate`/`sitemap` callback, or the dev server.
 */
export type BuildFailure = {
    view: string;
    buildTo: string | null;
    error: Error;
};
/**
 * What `complete()` rejects with when anything failed to build: an
 * `AggregateError` over the underlying errors, carrying the whole list on
 * `failures` and the same build as data on `report`.
 */
export type BuildError = AggregateError & {
    failures: BuildFailure[];
    report: BuildReport;
};
/**
 * One `<url>` of the sitemap, as handed to `.sitemap()`'s callback.
 */
export type SitemapUrl = {
    loc: string;
    /**
     * only when the page states a date (`sitemapLastmod`, `updated` or `date`)
     */
    lastmod?: string;
    /**
     * only when the page sets `sitemapPriority`
     */
    priority?: string;
    /**
     * only when the page sets `sitemapChangefreq`
     */
    changefreq?: string;
};
export type SitemapOptions = {
    /**
     * default `true`; `false` leaves an existing `sitemap.xml` alone
     */
    overwrite?: boolean;
};
/**
 * The options `.llms()` takes. `title` and `summary` are required — without
 * either, the build fails with that named, exactly as it does for a sitemap
 * with no `siteUrl`.
 */
export type LlmsOptions = {
    /**
     * the site's name — the file's `# ` heading
     */
    title: string;
    /**
     * what the site is, as a `> ` blockquote: the text itself, or a path (relative to `process.cwd()`) to a `.md`/`.txt` file holding it
     */
    summary: string;
    /**
     * a trailing `## Notes` section; same text-or-file rule as `summary`
     */
    notes?: string;
    /**
     * top-level path segment → section heading (`{ courses: 'Courses' }`); the key `root` names the section holding pages with no path (default `Pages`). An unmapped segment is title-cased.
     */
    sections?: Record<string, string>;
    /**
     * default `true`; `false` leaves an existing `llms.txt` alone
     */
    overwrite?: boolean;
};
/**
 * The options `.feed()` takes. `title` is required — without it the build
 * fails with that named, exactly as it does for a sitemap with no `siteUrl`.
 */
export type FeedOptions = {
    /**
     * the feed's `<title>` — the site's name, or the section's
     */
    title: string;
    /**
     * the feed's `<description>`
     */
    description?: string;
    /**
     * a top-level `path` segment to include (`'blog'`); omit for every page
     */
    section?: string;
    /**
     * default `20`; how many items the feed carries, newest first
     */
    limit?: number;
    /**
     * default `feed.xml`, relative to `config.folders.build`
     */
    filename?: string;
    /**
     * default `'date'`; the page option (or model field) each item's date is read from
     */
    dateField?: string;
    /**
     * default `true`; `false` leaves an existing feed file alone
     */
    overwrite?: boolean;
};
export type WatchOptions = {
    /**
     * the script whose own change triggers a whole-site rebuild; defaults to `process.argv[1]`
     */
    entry?: string;
};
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
declare class Kiss {
    /** The string and path helpers (`toSlug`, `toTitleCase`, …), as `import { utils }` gives them. */
    static utils: {
        trimLines: typeof import("./utils.js").trimLines;
        toSlug: typeof import("./utils.js").toSlug;
        toTitleCase: typeof import("./utils.js").toTitleCase;
        trimPath: typeof import("./utils.js").trimPath;
        sanitizePath: typeof import("./utils.js").sanitizePath;
        posixPath: typeof import("./utils.js").posixPath;
        globFiles: typeof import("./utils.js").globFiles;
        hashId: typeof import("./utils.js").hashId;
        toURLKey: typeof import("./utils.js").toURLKey;
        toAbsoluteUrl: typeof import("./utils.js").toAbsoluteUrl;
        toCanonicalPath: typeof import("./utils.js").toCanonicalPath;
        servedPathFor: typeof import("./utils.js").servedPathFor;
        relativePathFor: typeof import("./utils.js").relativePathFor;
    };
    /** The redirect and cache-header renderers, for a `format` writer function. */
    static renderRedirects: typeof renderRedirects;
    static renderRedirectsJson: typeof renderRedirectsJson;
    static renderFirebaseRedirects: typeof renderFirebaseRedirects;
    static renderVercelRedirects: typeof renderVercelRedirects;
    static renderHtaccessRedirects: typeof renderHtaccessRedirects;
    static renderCacheHeadersJson: typeof renderCacheHeadersJson;
    static renderHeadersBlock: typeof renderHeadersBlock;
    static renderFirebaseCacheHeaders: typeof renderFirebaseCacheHeaders;
    /** The markup decomposition, for converting a single-file site. */
    static splitDocument: typeof splitDocument;
    static parseHtml: typeof parseHtml;
    static findTag: typeof findTag;
    /**
     * What the command that started this process asked of kiss: `'build'`,
     * `'dev'` or `'check'`, or `null` under a plain `node router.js`. Read it
     * before `new Kiss` to decide what the script builds. After construction the
     * answer is `kiss.config.dev`.
     *
     * @returns {'build'|'dev'|'check'|null}
     */
    static get mode(): "build" | "dev" | "check" | null;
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
    constructor(config?: KissConfigInput);
    /** @private */
    private _stack;
    /** @private */
    private _promises;
    /** @private */
    private _generating;
    /** @private */
    private _callbacks;
    /** @private */
    private _drainDepth;
    /** @private */
    private _generateRequested;
    /** @private */
    private _registrations;
    /** @private @type {WeakMap<object, string>} */
    private _registrationDirectories;
    /** @private */
    private _scanned;
    /** @private */
    private _scanning;
    /** @private */
    private _scanRequested;
    /** @private */
    private _partialNames;
    /**
     * Which pages rendered which partials, learned from rendering. Read by
     * `_handleChange` to scope a partial edit; cleared by `_replay()`.
     * @type {DependencyGraph} @private
     */
    private _graph;
    /** @private @type {{ byId: Map<string, any>, withdrawn: Map<string, string[]> }|null} */
    private _idIndex;
    /** @private */
    private _idNoticed;
    /** @private @type {Promise<void>} */
    private _helpersReady;
    /** @private @type {Promise<void>} */
    private _transformsReady;
    /** @private @type {Map<string, Error>} */
    private _transformFailures;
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
    private _siteHelpers;
    /**
     * The helper names kiss itself registered, snapshotted before the site's
     * own registrar can run. Overriding one of these is a legitimate thing for
     * a site to do; re-registering anything else that is already there means
     * the registrar has been run twice.
     *
     * @type {string[]}
     * @private
     */
    private _builtinHelperNames;
    /**
     * Whether the author named `folders.helpers` or kiss defaulted to it. Read
     * from the config as supplied, before `resolveConfig` fills the default in,
     * because by then the two are indistinguishable — and they mean opposite
     * things when the folder turns out not to hold a registrar.
     *
     * @type {boolean}
     * @private
     */
    private _helpersExplicit;
    /** @private */
    private _aikbVerdict;
    /** @private */
    private _finishedAt;
    /** @private */
    private _failures;
    /** @private */
    private _carriedFailures;
    /** @private */
    private _pageFailures;
    /**
     * @type {Map<string, Set<any>>}
     * @private
     */
    private _sassFailures;
    /**
     * @type {Map<string, { sourceDir: string, targetDir: string }>}
     * @private
     */
    private _assetCopies;
    /** @private @type {Set<string>} */
    private _copySources;
    /** @private @type {string|null} */
    private _imageCacheDir;
    /** @private @type {Map<string, {sourceDir: string, targetDir: string}>} */
    private _restorableAssets;
    /** @private @type {{sourceDir: string, targetDir: string, directory: string}} */
    private _defaultAssetCopy;
    /** @private */
    private _failuresReported;
    /** @private */
    private _replaying;
    /** @private */
    private _unswept;
    /** @private */
    private _rebuildInFlight;
    /** @private */
    private _pendingReplay;
    /** @private */
    private _pendingTargets;
    /** @private */
    private _pendingAssets;
    /** @private @type {OutputRegistry} */
    private _outputs;
    /** @private */
    private _closing;
    /** @private */
    private _sitemapRequest;
    /** @private */
    private _llmsRequest;
    /** @private */
    private _feedRequest;
    /** @private */
    private _robotsRequest;
    /** @private @type {BuildRobots|null} */
    private _robotsResult;
    /** @private */
    private _watcher;
    /** @private */
    private _devServer;
    /** @private */
    private _keepFolder;
    /** @private @type {Promise<any>} */
    private _assetQueue;
    /** @private @type {ReturnType<typeof createPipeline>|null} */
    private _pipeline;
    /** @private @type {import('./pipeline.js').PipelineResult[]} */
    private _pipelineResults;
    /** @private */
    private _stagingDir;
    /** @private */
    private get _writeRoot();
    /** @private */
    private get _writeConfig();
    /** @private */
    private _oldDir;
    /** @private */
    private _buildTarget;
    /** @private */
    private _buildSettled;
    /** @private */
    private _startedAt;
    /** @private */
    private _report;
    /** @private */
    private _sitemapPath;
    /** @private */
    private _llmsPath;
    /** @private */
    private _feedPath;
    /** @private @type {BuildLinks|null} */
    private _links;
    /** @private @type {import('./build-report.js').BuildAudit|null} */
    private _audit;
    /** @private */
    private _debugWritten;
    /** @private */
    private _ownsFolder;
    /** @private */
    private _redirectsPath;
    /** @private */
    private _redirectsJsonPath;
    /** @private @type {string[]} */
    private _redirectsFormats;
    /** @private @type {string[]} */
    private _redirectsFiles;
    /** @private @type {BuildRedirects|null} */
    private _redirectsResult;
    /** @private */
    private _redirectsRun;
    /** @private */
    private _redirectsUnset;
    /** @private */
    private _packagesRun;
    /** @private @type {import('./packages.js').PackageResult[]|null} */
    private _packagesResult;
    /** @private @type {Map<string, string>} each consent banner's text, by hash */
    private _bannerTexts;
    /** @private */
    private _bannerRegistryRun;
    /** @private */
    private _consentClientRun;
    /** @private */
    private _purgeRun;
    /** @private @type {import('./css-purge.js').PurgeResult[]|null} */
    private _purgeResult;
    /** @private */
    private _imageIndex;
    /** @private */
    private _imagesRun;
    /** @private @type {import('./build-report.js').BuildImages|null} */
    private _imagesResult;
    /** @private @type {Set<string>} */
    private _imageOutputs;
    /** @private */
    private _cacheHeadersRun;
    /** @private @type {import('./build-report.js').BuildCacheHeaders|null} */
    private _cacheHeadersResult;
    /** @private */
    private _packagesDevNoticed;
    /** @private */
    private _registrationSeq;
    /** @private */
    private _promotedFrom;
    /** @private */
    private _checkMode;
    /** @private @type {'build'|'dev'|'check'|null} */
    private _mode;
    /** @private */
    private _started;
    /** @type {KissConfig} */
    config: KissConfig;
    logger: any;
    verbose: boolean;
    /**
     * This instance's own Handlebars environment — register your own helpers
     * on it. Helpers registered on the `handlebars` module itself are not seen.
     * @type {typeof Handlebars}
     */
    handlebars: typeof Handlebars;
    /** @private */
    private _assetManifest;
    /**
     * This instance's own Markdown renderer, behind `.md` partials and the
     * `markdown` helper: a markdown-it instance. Typed `any` because
     * `markdown-it` ships no types.
     * @type {any}
     */
    markdown: any;
    /** @private */
    private _start;
    /** @private */
    private _setupFolders;
    /**
     * Re-registers every partial and layout from disk, unregistering any name
     * whose file has since gone. Runs at construction and on every watch rebuild.
     *
     * @returns {string[]} the names now registered
     */
    registerPartials(): string[];
    /**
     * Runs every partial transform's `setup` once (`config.transforms`). A
     * failure is recorded as `<transform .ext>` and carried across a replay —
     * a setup is never re-run, so it stays true — and every page that calls a
     * partial of that extension fails, naming it.
     *
     * @returns {Promise<void>}
     * @private
     */
    private _setupTransforms;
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
    private _loadHelpers;
    /** @private */
    private _pipelineEnv;
    /** @private */
    private _queuePipeline;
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
    copyAssets(sourceDir: string, targetDir: string): this;
    /** @private */
    private _copyAssets;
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
    private _recordPageFailure;
    /**
     * Drops the failure a previous render of this entry recorded, if any —
     * called by whatever is about to re-render it.
     *
     * @param {any} entry
     * @private
     */
    private _clearPageFailure;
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
    private _carry;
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
    private _recordOutputFailure;
    /** @private */
    private _sweepStaleSiblings;
    /** @private */
    private _stagedPath;
    /** @private */
    private _reportedPath;
    /** @private */
    private _renameForPromote;
    /** @private */
    private _restorePrevious;
    /** @private */
    private _promote;
    /** @private */
    private _swapIn;
    /** @private */
    private _discardStaging;
    /** @private */
    private _abandonStaging;
    /** @private */
    private _removeStaging;
    /** @private */
    private _finishBuild;
    /** @private */
    private _reportInputs;
    /** @private */
    private _refreshReport;
    /** @private */
    private _buildAikb;
    /** @private */
    private _checkLinks;
    /** @private */
    private _runAudit;
    /** @private */
    private _writeRedirects;
    /** @private */
    private _writePackages;
    /** @private */
    private _writeBannerRegistry;
    /** @private */
    private _writeConsentClient;
    /** @private */
    private _writeCacheHeaders;
    /** @private */
    private _purgeAssets;
    /** @private */
    private _checkIntegrity;
    /** @private */
    private _encodeImages;
    /** @private */
    private _lastBuildRecord;
    /** @private */
    private _redirectFindings;
    /** @private */
    private _preparePage;
    /** @private */
    private _idIndexFor;
    /** @private */
    private _lookupPage;
    /** @private */
    private _stackForRecord;
    /** @private */
    private _prepareMultiplePages;
    /**
     * @private
     * @param {PageOptions} options
     * @param {string} directory
     * @returns {this}
     */
    private _page;
    /**
     * Queues one page. Nothing is rendered until `.generate()`.
     *
     * @param {PageOptions} options `options.view` is required
     * @returns {this}
     */
    page(options: PageOptions): this;
    /**
     * Queues one page per item of an array model, appending `-N` to the slug
     * unless the controller sets one. A bad item fails only its own page.
     *
     * @param {PagesOptions} options
     * @returns {this}
     */
    pages(options: PagesOptions): this;
    /**
     * Queues every `.hbs` under `config.folders.pages` not already registered by
     * `view`, with default options. Repeated on every whole-site watch rebuild,
     * so page files added or deleted mid-session are picked up.
     *
     * @returns {this}
     */
    scan(): this;
    /**
     * Logs the queued-promise and prepared-page counts, and — with
     * `verbose: true` — writes `debug.json` into the build folder.
     *
     * @returns {this}
     */
    viewStats(): this;
    /** @private */
    private _drain;
    /** @private */
    private _generatePending;
    /** @private */
    private _settle;
    /** @private */
    private _runCallback;
    /**
     * Renders and writes every queued page exactly once, then fires `callback`.
     * Page failures do not surface here — they surface from `.complete()`.
     *
     * @param {(data: BuildData) => void|Promise<void>} [callback] fires once every
     * page has been attempted; a throw (or a rejection) in it is a build failure
     * of its own, reported by `.complete()` as `<generate callback>`
     * @returns {this}
     */
    generate(callback?: (data: BuildData) => void | Promise<void>): this;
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
    complete(callback?: (data: BuildData) => void): Promise<BuildData>;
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
    report(): BuildReport | null;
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
    sitemap(options?: SitemapOptions | null, callback?: (urls: SitemapUrl[]) => void | Promise<void>): this;
    /**
     * Writes the Markdown copy of every written page that should have one and
     * has none: pages that rendered before the build called `.llms()`. A copy
     * that cannot be made fails its page, as it would have at render.
     *
     * @private
     * @returns {Promise<void>}
     */
    private _writeMissingCopies;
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
    llms(options: LlmsOptions, callback?: (text: string) => void | Promise<void>): this;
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
    robots(options?: import("./robots.js").RobotsOptions, callback?: (text: string) => void | Promise<void>): this;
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
    feed(options: FeedOptions, callback?: (text: string) => void | Promise<void>): this;
    /**
     * Pulls one resolved model out of the array `.generate()`/`.complete()` hand
     * back — the way to read a model without relying on its position.
     *
     * @param {string} id the model filename or URL you passed
     * @param {BuildData} data
     * @returns {any} the resolved model, or `{ error }` if there is no such id
     */
    getModelByID(id: string, data: BuildData): any;
    /** @private */
    private _replay;
    /** @private */
    private _requestReplay;
    /** @private */
    private _requestRebuild;
    /** @private */
    private _runRebuildQueue;
    /** @private */
    private _rebuild;
    /** @private */
    private _handleChange;
    /** @private */
    private _builtAssetPath;
    /** @private */
    private _reload;
    /**
     * Starts the file watcher (once). Only meaningful with `dev: true`, which
     * also starts the dev server. Started for you in dev mode.
     *
     * @param {WatchOptions} [options]
     * @returns {this}
     */
    watch({ entry }?: WatchOptions): this;
    /**
     * Stops the watcher and dev server, and removes an un-promoted staging
     * folder. Resolves once any in-flight rebuild has finished, so nothing is
     * written after it. A closed instance stays closed.
     *
     * @returns {Promise<void>}
     */
    close(): Promise<void>;
}
import utils from './utils.js';
import { renderRedirects } from './redirects.js';
import { renderRedirectsJson } from './redirects.js';
import { renderFirebaseRedirects } from './redirects.js';
import { renderVercelRedirects } from './redirects.js';
import { renderHtaccessRedirects } from './redirects.js';
import { renderCacheHeadersJson } from './cache-headers.js';
import { renderHeadersBlock } from './cache-headers.js';
import { renderFirebaseCacheHeaders } from './cache-headers.js';
import { splitDocument } from './html-split.js';
import { parseHtml } from './html-split.js';
import { findTag } from './html-split.js';
import Handlebars from 'handlebars';
export { Kiss as 'module.exports', utils, renderRedirects, renderRedirectsJson, renderFirebaseRedirects, renderVercelRedirects, renderHtaccessRedirects, renderCacheHeadersJson, renderHeadersBlock, renderFirebaseCacheHeaders, splitDocument, parseHtml, findTag };
