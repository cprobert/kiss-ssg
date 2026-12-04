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
export const HOST_FORMATS: Readonly<{
    netlify: {
        file: string;
        render: typeof renderRedirects;
    };
    firebase: {
        file: string;
        render: typeof renderFirebaseRedirects;
    };
    vercel: {
        file: string;
        render: typeof renderVercelRedirects;
    };
    htaccess: {
        file: string;
        render: typeof renderHtaccessRedirects;
    };
}>;
export const CACHE_HEADER_FORMATS: Readonly<{
    netlify: {
        file: string;
        kind: string;
    };
    cloudflare: {
        file: string;
        kind: string;
    };
    firebase: {
        file: string;
        kind: string;
    };
}>;
export const HOST_NO_CACHE_HEADERS: Set<string>;
export const SECURITY_HEADER_FORMATS: Readonly<{
    netlify: {
        file: string;
        kind: string;
    };
    cloudflare: {
        file: string;
        kind: string;
    };
    firebase: {
        file: string;
        kind: string;
    };
}>;
export const REDIRECT_FORMATS: readonly string[];
export const CACHE_HEADER_FORMAT_NAMES: readonly string[];
export const HOSTS: Readonly<{
    netlify: {
        redirects: string;
        cacheHeaders: string;
    };
    cloudflare: {
        redirects: string;
        cacheHeaders: string;
    };
    firebase: {
        redirects: string;
        cacheHeaders: string;
    };
    vercel: {
        redirects: string;
        cacheHeaders: any;
    };
    'github-pages': {
        redirects: string;
        cacheHeaders: string;
    };
}>;
import { renderRedirects } from './redirects.js';
import { renderFirebaseRedirects } from './redirects.js';
import { renderVercelRedirects } from './redirects.js';
import { renderHtaccessRedirects } from './redirects.js';
