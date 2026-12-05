export function defaultIdForView(view: any): string;
/**
 * The default identity of a page under `config.ids: 'path'`: where it is
 * served, as a key. `.html` is removed, because it is the extension the served
 * URL hides, and then a trailing `/index`, because a directory index is
 * served at its folder. Every other extension stays, so `about.html` and
 * `about.json` never compete for one id. The home page is `index`, as under
 * `'view'`, because an empty string is not an id. Not `utils.toURLKey`: that
 * removes any extension and reduces the home page to `''`.
 * @param {string} pageURL `KissPage.pageURL()`, build-relative
 * @returns {string}
 */
export function defaultIdForPath(pageURL: string): string;
export function explicitIdOf(options: any): string;
/**
 * Whether an explicit id was built from a slug as given rather than as
 * written: the slug `toSlug` changed (a trailing space, a leading `-`, a
 * capital), and the id ends in the unchanged one. The id is kept as written,
 * because a `{{link}}` built from the same data has to keep finding it, so
 * this only says that the two disagree, as the audit's `id-slug-mismatch`
 * (diploma-msc, 2026-11-05: seven Orchard slugs). An id that merely differs
 * from the slug says nothing: `id: 'home'` on `index` is a choice.
 * @param {string|null} id the explicit id, or `null` for a default one
 * @param {unknown} given `options.slug` as the page or its controller gave it
 * @param {string} written the slug the page was written under
 * @returns {string|null} the finding's detail, or `null`
 */
export function idSlugMismatch(id: string | null, given: unknown, written: string): string | null;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {ReturnType<typeof pageOrigin>} [origin]
 * @param {string|null} [idPrefix] given only by `prepareMultiplePages`: what
 * this fan-out's items prefix their default ids with, in place of the view
 * route. Its presence is also what tells a fan-out item from a `.page()` page.
 * @param {string} [directory]
 * @param {number[]} [order] `[registration, item]`: the order the page was
 * registered in, the position the entry takes in the stack whenever its model
 * resolved. A learning package lists its pages by it (`lib/packages.js`).
 */
export function preparePage(state: Pick<BuildState, "site" | "staging" | "failures" | "registry" | "render" | "assets" | "build">, options: PageOptions, origin?: ReturnType<typeof pageOrigin>, idPrefix?: string | null, directory?: string, order?: number[]): {
    view: any;
    buildTo: string;
    page: KissPage;
    runCount: number;
    id: string;
    explicit: boolean;
    origin: {
        model: string;
        controller: string;
    };
    order: number[];
};
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 */
export function idIndexFor(state: Pick<BuildState, "site" | "build">): {
    byId: Map<string, import("./build-state.js").StackEntry>;
    withdrawn: Map<string, string[]>;
};
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 * @param {string} id
 * @returns {{ entry: any }|{ withdrawn: true, views: string[] }|null}
 */
export function lookupPage(state: Pick<BuildState, "site" | "build">, id: string): {
    entry: any;
} | {
    withdrawn: true;
    views: string[];
} | null;
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 */
export function stackForRecord(state: Pick<BuildState, "site" | "build">): import("./build-state.js").StackEntry[];
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {unknown} data
 * @param {boolean} [fresh]
 * @param {ReturnType<typeof pageOrigin>} [origin]
 * @param {string} [directory]
 * @param {number} [registration]
 * @param {import('./kiss.js').KissSchema} [schema] the registration's `schema`, checked against each item
 * @param {string[]} [files] a folder model's file per item, from the read that resolved it, for `schema` to name a failing item by
 */
export function prepareMultiplePages(state: Pick<BuildState, "site" | "staging" | "failures" | "registry" | "render" | "assets" | "build">, options: PageOptions, data: unknown, fresh?: boolean, origin?: ReturnType<typeof pageOrigin>, directory?: string, registration?: number, schema?: import("./kiss.js").KissSchema, files?: string[]): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {string} directory
 */
export function registerPage(state: Pick<BuildState, "site" | "staging" | "failures" | "registry" | "render" | "assets" | "build">, options: PageOptions, directory: string): void;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * Queues every `.hbs` under `config.folders.pages` not already registered by
 * `view`, with default options. Repeated on every whole-site watch rebuild,
 * so page files added or deleted mid-session are picked up.
 *
 */
export function scanPages(state: Pick<BuildState, "site" | "staging" | "failures" | "registry" | "render" | "assets" | "build">): void;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'assets'|'build'>} state
 * Logs the queued-promise and prepared-page counts, and — with
 * `verbose: true` — writes `debug.json` into the build folder: each page's
 * view, output path, run count and options, the options without `config`.
 *
 */
export function logViewStats(state: Pick<BuildState, "site" | "staging" | "assets" | "build">): void;
export type PageOptions = import("./kiss.js").PageOptions;
export type BuildState = import("./build-state.js").BuildState;
export type StackEntry = import("./build-state.js").StackEntry;
import { pageOrigin } from './aikb.js';
import { KissPage } from './kiss-page.js';
