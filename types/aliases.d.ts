/** @typedef {import('./redirects.js').RedirectRule} RedirectRule */
/**
 * The three advisory findings about what a rename left behind.
 *
 * @typedef {Object} RedirectFindings
 * @property {string[]} removed sorted **served** paths the last record had, this build does not, and no alias covers — the URLs a browser asked for (`/about.html`, `/courses/`, `/`)
 * @property {string[]} collisions sorted alias paths a live page already answers, plus any alias two pages both claim
 * @property {{ id: string, from: string, to: string }[]} moved sorted by `from`; one page, paired by `id` across the two builds, whose path changed and whose old path no alias covers — `from` and `to` are served paths, like `removed`
 */
/**
 * A page's canonical path, without the origin: `/`, `/courses/`, `/about`.
 *
 * The one join `sitemap.xml`, `llms.txt`, the feed and the `canonical` helper
 * all make — `toAbsoluteUrl(siteUrl, toCanonicalPath(rel))` — with an empty
 * `siteUrl`. `toCanonicalPath` alone is **not** enough: it only drops the last
 * segment's extension, so a directory index would come out as `/courses/index`
 * and the home page as `/index`, and both of those 404 (or 301-chain) on
 * Netlify and Cloudflare Pages. The `index` collapse and the trailing slash
 * live in `toAbsoluteUrl`. Never re-derive this arithmetic — a fourth copy that
 * disagreed would send a redirect to a URL the sitemap does not list.
 *
 * @param {string} buildTo the page's output file, as written
 * @param {string} buildDir the folder it was written into — the same naive
 * prefix slice `buildSitemapEntries` makes, so the two cannot disagree
 * @param {Object} [options]
 * @param {boolean} [options.trailingSlash] `config.links.trailingSlash`
 * @returns {string} the origin-less canonical path, always starting with `/`
 */
export function canonicalPathFor(buildTo: string, buildDir: string, { trailingSlash }?: {
    trailingSlash?: boolean;
}): string;
/**
 * One alias as it will be written: a path with a leading `/` and nothing else
 * touched. The trailing-slash form is **preserved as written**, because
 * `/old/` and `/old` are two different source paths to a host and the author
 * is the one who knows which one used to be linked.
 *
 * @param {unknown} alias
 * @returns {string|null} the normalised path, or `null` for an empty one or one
 * a host could read as anything but one old path
 */
export function normaliseAlias(alias: unknown): string | null;
/**
 * The sentence a dropped alias gets, derived from its reason.
 *
 * @param {string} alias
 * @param {string} page how the build names the page (`droppedAliasPage`)
 * @param {AliasDropReason} reason
 * @returns {string}
 */
export function describeDroppedAlias(alias: string, page: string, reason: AliasDropReason): string;
/**
 * How a dropped alias names its page: the view, else the output path.
 *
 * @param {{ buildTo: string, page: { options: Record<string, any> } }} entry
 * @returns {string}
 */
export function droppedAliasPage(entry: {
    buildTo: string;
    page: {
        options: Record<string, any>;
    };
}): string;
/**
 * Every alias the site declares, as rules, sorted and deduplicated.
 *
 * A `generate: false` page is skipped: there is no file at its canonical path,
 * so a rule pointing at it would redirect one 404 to another. That is the same
 * filter `sitemap.xml`, `llms.txt` and the feed apply, for the same reason.
 *
 * Two pages that claim the **same** `from` are left as two rules rather than
 * silently reduced to one — the file says what the site declared — and the
 * clash is reported by `redirectFindings` as a collision of its own.
 *
 * @param {{ buildTo: string, page: { options: Record<string, any> } }[]} stack
 * @param {Object} [context]
 * @param {string} [context.buildDir] the folder the pages were written into
 * @param {boolean} [context.trailingSlash] `config.links.trailingSlash`: keep a directory index's trailing `/` in the emitted URL
 * @param {(alias: string, entry: any, reason: AliasDropReason) => void} [context.onDrop] called for each non-empty alias `normaliseAlias` refused, with why
 * @returns {RedirectRule[]} sorted by `from`, then `to`
 */
export function collectAliases(stack?: {
    buildTo: string;
    page: {
        options: Record<string, any>;
    };
}[], { buildDir, trailingSlash, onDrop }?: {
    buildDir?: string;
    trailingSlash?: boolean;
    onDrop?: (alias: string, entry: any, reason: AliasDropReason) => void;
}): RedirectRule[];
/**
 * Whether an alias already answers for an old path.
 *
 * The alias is matched **in canonical form**: the old file's build-relative
 * path is reduced by the same `toAbsoluteUrl('', toCanonicalPath(rel))` join
 * every other URL here goes through, because that is the form `collectAliases`
 * writes a rule's target in and the form an author writes the source in
 * (`/old-post`, not `/old-post.html`). An alias spelled as the file
 * (`/old-post.html`) therefore does **not** cover it — it is a different source
 * path to the host, and saying it covered the loss would be a lie about what
 * the `_redirects` file does.
 *
 * One predicate, called from both loops below, so `removed` and `moved` can
 * never disagree about the same page: two findings for one event, or a page
 * that slips between them.
 *
 * It takes the **file** path. An alias covers it in either the canonical or the
 * served spelling, so the alias a notice recommends always silences the finding
 * that recommended it.
 *
 * @param {string} rel the old page's build-relative path (`/old-post.html`)
 * @param {Set<string>} fromSet every `from` this build's rules declare
 * @returns {boolean}
 */
export function coveredByAlias(rel: string, fromSet: Set<string>, { trailingSlash }?: {
    trailingSlash?: boolean;
}): boolean;
/**
 * What a rename left behind, and what an alias is about to be ignored for.
 *
 * `moved` is the pages the last record wrote at one path and this build writes
 * at another — paired **by id**, so a page that kept its identity and changed
 * its address is reported as the one event it is, with the fix (`aliases`) to
 * hand. `removed` is the pages the last record wrote that this build does not,
 * minus any whose canonical path an alias now covers and minus any whose id
 * paired: a page that vanished with no redirect. `collisions` is the aliases a
 * live page already answers — on both Netlify and Cloudflare Pages a non-forced
 * rule is **silently skipped** when a real file exists at its source, so such a
 * rule does nothing at all — plus any `from` two pages both claim, where only
 * the first line can ever win.
 *
 * All three are advisory: nothing here moves `ok` or an exit code.
 *
 * @param {Object} context
 * @param {RedirectRule[]} [context.rules] this build's rules, from `collectAliases`
 * @param {{ buildTo: string, id?: string|null }[]} [context.currentPages] the pages this build writes, with their identities
 * @param {{ buildDir?: string, ids?: string, pages?: { buildTo?: string, hash?: string|null, id?: string|null }[] }|null} [context.previousPages]
 * the last record — its own `buildDir` and `pages[]`. `null`, or anything
 * unreadable, means there is no baseline and `removed` and `moved` are empty;
 * a record written before ids existed carries none, and degrades to the path
 * comparison alone
 * @param {string} [context.buildDir] this build's folder
 * @param {boolean} [context.trailingSlash] `config.links.trailingSlash`, so a
 * finding names the URL this site actually serves
 * @param {'view'|'path'} [context.ids] `config.ids`: `moved` pairs by id only
 * when the record's `ids` (absent: `'view'`) is the same
 * @returns {RedirectFindings}
 */
export function redirectFindings({ rules, currentPages, previousPages, buildDir, trailingSlash, ids, }?: {
    rules?: RedirectRule[];
    currentPages?: {
        buildTo: string;
        id?: string | null;
    }[];
    previousPages?: {
        buildDir?: string;
        ids?: string;
        pages?: {
            buildTo?: string;
            hash?: string | null;
            id?: string | null;
        }[];
    } | null;
    buildDir?: string;
    trailingSlash?: boolean;
    ids?: "view" | "path";
}): RedirectFindings;
export type RedirectRule = import("./redirects.js").RedirectRule;
/**
 * The three advisory findings about what a rename left behind.
 */
export type RedirectFindings = {
    /**
     * sorted **served** paths the last record had, this build does not, and no alias covers — the URLs a browser asked for (`/about.html`, `/courses/`, `/`)
     */
    removed: string[];
    /**
     * sorted alias paths a live page already answers, plus any alias two pages both claim
     */
    collisions: string[];
    /**
     * sorted by `from`; one page, paired by `id` across the two builds, whose path changed and whose old path no alias covers — `from` and `to` are served paths, like `removed`
     */
    moved: {
        id: string;
        from: string;
        to: string;
    }[];
};
/**
 * Why an alias was refused. A fixed set, because the report carries the code
 * and the warning's wording is derived from it.
 */
export type AliasDropReason = "whitespace" | "pattern" | "query-only";
