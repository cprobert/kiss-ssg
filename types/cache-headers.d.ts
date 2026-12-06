/**
 * @param {string[]} files from `hashedFiles`
 * @returns {CacheHeaderRule[]}
 */
export function cacheHeaderRules(files: string[]): CacheHeaderRule[];
/**
 * The host-neutral list: `{ version, rules }`, sorted and newline-terminated,
 * so two identical builds write identical bytes.
 *
 * @param {CacheHeaderRule[]} rules
 * @returns {string}
 */
export function renderCacheHeadersJson(rules: CacheHeaderRule[]): string;
/**
 * kiss's block for a `_headers` file (Netlify and Cloudflare Pages): one path
 * per hashed file, its header indented below it, between the two marker lines.
 *
 * @param {CacheHeaderRule[]} rules
 * @returns {string}
 */
export function renderHeadersBlock(rules: CacheHeaderRule[]): string;
/**
 * The site's own `_headers` with kiss's block appended. A block an earlier
 * build left (under `cleanBuild: false`) is replaced, never repeated. With no
 * site file, kiss's block is the whole file. `markers` names the block's two
 * lines, so the security headers (`lib/security-headers.js`) keep a block of
 * their own beside this one.
 *
 * @param {string|null} existing the site's file, or `null` when it has none
 * @param {string} block from `renderHeadersBlock`
 * @param {{ start: string, end: string }} [markers]
 * @returns {string}
 */
export function mergeHeadersFile(existing: string | null, block: string, markers?: {
    start: string;
    end: string;
}): string;
/**
 * A `_headers` file with kiss's block taken out, and the blank line
 * `mergeHeadersFile` put before it, so a merge and a removal undo each other.
 *
 * @param {string} existing
 * @param {{ start: string, end: string }} [markers]
 * @returns {string}
 */
export function removeHeadersBlock(existing: string, markers?: {
    start: string;
    end: string;
}): string;
/**
 * The Firebase fragment: patterns, never paths, because a person merges it
 * into `firebase.json` once and a hashed name changes on every edit. One
 * pattern for kiss's hash shape, one for the consent client when the site has
 * one.
 *
 * @param {{ consent: boolean }} options
 * @returns {string}
 */
export function renderFirebaseCacheHeaders({ consent }: {
    consent: boolean;
}): string;
/**
 * The Firebase fragment for kiss's hash shape and one pattern per other file
 * a host may cache for a year, in the order given: what the writer renders
 * from each extension's declared `immutableFiles`. Internal; a site renders
 * through `renderFirebaseCacheHeaders`.
 *
 * @param {string[]} patterns
 * @returns {string}
 */
export function renderFirebasePatterns(patterns: string[]): string;
/**
 * The files in the build folder that the Firebase pattern matches but kiss did
 * not hash: a host would cache each for a year, with no way to change it.
 *
 * @param {string[]} built every file under the build folder, `/`-rooted
 * @param {string[]} hashed from `hashedFiles`
 * @returns {string[]} sorted
 */
export function firebaseLookalikes(built: string[], hashed: string[]): string[];
/** The value every hashed file is served with. */
export const IMMUTABLE: "public, max-age=31536000, immutable";
/** How many hex characters the consent client's name carries. */
export const CONSENT_HASH_LENGTH: 10;
/**
 * The block kiss appends to a `_headers` the site keeps in its assets. Between
 * these two lines is kiss's; everything else is the site's, kept byte for
 * byte.
 */
export const BLOCK_START: "# kiss-ssg: cache headers for hashed files (generated, do not edit)";
export const BLOCK_END: "# kiss-ssg: end of cache headers";
/**
 * One cache-header rule: an exact path (Netlify, Cloudflare Pages) or a
 * pattern (Firebase), and the headers it sets.
 */
export type CacheHeaderRule = {
    /**
     * a build-relative URL path, `/`-rooted
     */
    path?: string;
    /**
     * an RE2 pattern over the request path (Firebase)
     */
    regex?: string;
    headers: Record<string, string>;
};
