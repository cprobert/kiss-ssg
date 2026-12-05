/**
 * Every host encoding this build should emit, as a list.
 *
 * The IR is the baseline and is written whatever this returns, including for
 * an empty list — `redirects.json` is the portable fact and `format` only ever
 * says which *vendor encodings* to put beside it. So the list is allowed to be
 * empty and that is the default: a site states its hosts, rather than
 * inheriting one.
 *
 * A list rather than a single value because a site can legitimately deploy to
 * more than one host — Netlify previews and Firebase production is a real
 * shape — and picking one at build time would mean building twice. A bare
 * string and a bare function are each a list of one, the way `aliases` takes
 * either. `'none'` is kept as a readable spelling of `[]` and is dropped from
 * the list rather than dispatched, which is why `HOST_FORMATS` has no row for
 * it.
 *
 * Duplicates collapse: two entries naming one format would render the same
 * file twice, and the second write would be the one on disk.
 *
 * @param {*} format `config.redirects.format`
 * @returns {(string|Function)[]} the encodings to emit, in order, each either a
 * `HOST_FORMATS` key or a writer function
 */
export function resolveRedirectFormats(format: any): (string | Function)[];
/**
 * The formats to run, as a list: `[]` for `undefined`, `null` and `'none'`; a
 * bare name or function as a list of one; duplicates collapsed, so `netlify`
 * and `cloudflare` together write `_headers` once.
 *
 * @param {*} format `config.cacheHeaders.format`
 * @returns {Array<string|Function>}
 */
export function resolveCacheHeaderFormats(format: any): Array<string | Function>;
/** @type {Readonly<Record<string, HostAdapter>>} */
export const ADAPTERS: Readonly<Record<string, HostAdapter>>;
/**
 * The redirect formats, each with the file it writes beside `redirects.json`
 * and its renderer. `'none'` has no row on purpose: the writer reads a missing
 * row as "no host file", so it writes the IR alone.
 */
export const HOST_FORMATS: Readonly<Record<string, {
    file: string;
    render: (rules: import("./redirects.js").RedirectRule[]) => string;
}>>;
/** The cache-header formats, each with the file it writes and how. */
export const CACHE_HEADER_FORMATS: Readonly<Record<string, {
    file: string;
    kind: "headers-file" | "firebase";
}>>;
/** The hosts with no cache-header encoding yet (`vercel`). */
export const HOST_NO_CACHE_HEADERS: Set<string>;
/** The hosts with no security-header encoding yet (`vercel`). */
export const HOST_NO_SECURITY_HEADERS: Set<string>;
/** The security headers' encoding per host that has one. */
export const SECURITY_HEADER_FORMATS: Readonly<Record<string, {
    file: string;
    kind: "headers-file" | "firebase";
}>>;
/**
 * What a person still has to do with a host's security-header file, by the
 * format that wrote it (`firebase`: merge the fragment), logged as a notice.
 */
export const SECURITY_HEADER_NOTICES: Readonly<Record<string, string>>;
export const REDIRECT_FORMATS: readonly string[];
export const CACHE_HEADER_FORMAT_NAMES: readonly string[];
export const HOSTS: Readonly<{
    [k: string]: {
        redirects: any;
        cacheHeaders: any;
    };
}>;
/**
 * How one host, or one format that is not a host, encodes each concern.
 *
 * A concern is an object when kiss writes it, with the format name the report
 * and the config's messages use (an adapter may reuse another's encoding:
 * Cloudflare Pages reads Netlify's `_redirects`, so its redirects report
 * `'netlify'`). It is `'none'` when the host cannot be configured at all (a
 * fact, and silent), `null` when kiss has no encoding for it there yet (the
 * writer warns), and absent on an adapter that is not a host.
 */
export type HostAdapter = {
    /**
     * whether `config.host` accepts this name
     */
    host: boolean;
    /**
     * a format of its own (`file` and `render`), or another adapter's (`format`
     * alone)
     */
    redirects?: {
        format: string;
        file: string;
        render: (rules: import("./redirects.js").RedirectRule[]) => string;
    } | {
        format: string;
    } | "none" | null;
    cacheHeaders?: {
        format: string;
        file: string;
        kind: "headers-file" | "firebase";
    } | {
        format: string;
    } | "none" | null;
    /**
     * `notice`, when set, is logged after the file is written: what a person still
     * has to do with it
     */
    securityHeaders?: {
        file: string;
        kind: "headers-file" | "firebase";
        notice?: string;
    } | "none" | null;
};
