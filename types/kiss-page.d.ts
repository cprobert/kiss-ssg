/**
 * A page's options as the two debug files write them — the dev-mode `.json`
 * sibling and `viewStats()`'s `debug.json`: every own key but `config`. Both
 * files land in the build folder, which is served and can be deployed, and
 * `config` is the site's whole resolved config, which is not what these dumps
 * are for. It drops that one key by name and nothing else: a controller that
 * copies the config under another name (`{ ...options, site: options.config }`)
 * gets it into both files. What keeps the API token out of that copy, and out
 * of the page itself, is the redaction at the source — each page's
 * `options.config` already carries `fetch.headers` with every value
 * `'[redacted]'` (`redactFetchHeaders`, where `lib/page-registry.js` makes the
 * copy); this is the second line of defence. A shallow copy, so
 * `options.config` itself is untouched for the templates and controllers that
 * read it.
 * @param {Record<string, any>} options a page's options
 * @returns {Record<string, any>} the same keys without `config`
 */
export function withoutConfig(options: Record<string, any>): Record<string, any>;
/**
 * What the link scan, the audit, the packager's walk and the integrity check
 * read from a page's written bytes, in one pass at the write. Both write
 * sites call it (`generate()` and `replaceInOutput()`), so a purge rewrite
 * cannot leave one fact stale. `links` and `audit` come from the string as
 * rendered. `references` and `integrity` replace a read of the file, so they
 * come from what such a read gives back: the UTF-8 round trip, which turns a
 * lone surrogate into U+FFFD as the write does.
 *
 * @param {string} html the bytes written, as a string
 * @param {string} outputPath where they were written
 * @param {{ packaged: boolean, integrity: boolean }} wants `packaged`: the page
 *   is in a learning package; `integrity`: the build checks integrity (not dev)
 * @returns {{ links: string[], audit: import('./audit.js').PageFacts, references: { needs: string[], anchors: string[], base: string|null }|null, integrity: { ref: string, integrity: string }[]|null }}
 */
export function describeOutput(html: string, outputPath: string, wants: {
    packaged: boolean;
    integrity: boolean;
}): {
    links: string[];
    audit: import("./audit.js").PageFacts;
    references: {
        needs: string[];
        anchors: string[];
        base: string | null;
    } | null;
    integrity: {
        ref: string;
        integrity: string;
    }[] | null;
};
export function loadMinifier(): Promise<any>;
export function preloadMinifier(): void;
export class KissPage {
    /**
     * @param {string} view a `.hbs` filename under `pagesDir`, or inline template
     *   source
     * @param {{ hbs?: any, logger?: any, directory?: string, graph?: import('./dependency-graph.js').DependencyGraph, outputs?: import('./output-registry.js').OutputRegistry, reportedText?: (text: string) => string }} [deps]
     * `reportedText` writes a staged build's paths as the report does (the
     * identity when the build is not staged), for the messages this page throws
     */
    constructor(view: string, { hbs, logger, graph, outputs, reportedText, directory, }?: {
        hbs?: any;
        logger?: any;
        directory?: string;
        graph?: import("./dependency-graph.js").DependencyGraph;
        outputs?: import("./output-registry.js").OutputRegistry;
        reportedText?: (text: string) => string;
    });
    /** @private @type {string} */
    private _directory;
    /** @private @type {string|null} */
    private _outputPath;
    /** @private @type {string} */
    private _buildDir;
    _path: string;
    _slug: string;
    _ext: string;
    _extLess: boolean;
    _buildTo: string;
    _dev: boolean;
    _debug: boolean;
    view: any;
    options: {};
    /** @type {string|null} */
    hash: string | null;
    /** @type {string[]|null} */
    links: string[] | null;
    /** @type {import('./audit.js').PageFacts|null} */
    audit: import("./audit.js").PageFacts | null;
    /** @type {{ needs: string[], anchors: string[], base: string|null }|null} */
    references: {
        needs: string[];
        anchors: string[];
        base: string | null;
    } | null;
    /** @type {{ ref: string, integrity: string }[]|null} */
    integrity: {
        ref: string;
        integrity: string;
    }[] | null;
    /** @type {{ selector: string, withLlms?: boolean }|null} */
    markdownCopy: {
        selector: string;
        withLlms?: boolean;
    } | null;
    /** @type {() => boolean} */
    llmsRequested: () => boolean;
    /** @type {string|null} */
    markdown: string | null;
    set buildDir(value: string);
    get buildDir(): string;
    pagesDir: string;
    /** @type {number} */
    livereloadPort: number;
    _reportedText: (text: string) => string;
    hbs: any;
    logger: any;
    graph: import("./dependency-graph.js").DependencyGraph;
    outputs: import("./output-registry.js").OutputRegistry;
    set path(path: any);
    set slug(slug: string);
    get slug(): string;
    set ext(extension: any);
    set extLess(val: any);
    get buildTo(): string;
    /** @returns {string|null} */
    get markdownTo(): string | null;
    get outputPath(): string;
    get outputOwner(): string;
    pageURL(): string;
    set isDev(dev: any);
    set debug(dev: any);
    prepare(): this;
    /**
     * Writes the Markdown copy of a page that has already been written but has
     * none, from the HTML on disk: the page rendered before the build called
     * `.llms()` (from a `generate()` callback, say), and `markdownTo` now names
     * a copy that `llms.txt` will link. The conversion and the claim are a
     * render's own. Does nothing for a page that is not written, has its copy
     * already, or should have none.
     *
     * @returns {Promise<void>}
     */
    writeMarkdownCopy(): Promise<void>;
    /**
     * Rewrites one string in the bytes this page wrote, and re-derives what
     * describes those bytes (hash and `describeOutput`'s facts) from the new ones. The
     * settle's CSS purge (`lib/css-purge.js`) re-hashes a stylesheet after
     * every page linked the old name; this is how each page follows it.
     *
     * @param {string} from the exact string to replace, a build-relative output
     * @param {string} to its replacement
     * @returns {Promise<boolean>} whether the page held `from` and was rewritten
     */
    replaceInOutput(from: string, to: string): Promise<boolean>;
    /**
     * What `describeOutput` is asked for, the same at both write sites.
     * @private
     */
    private _wants;
    generate(): Promise<string>;
    _getTemplate(view: any): any;
}
