/**
 * The header names a `_headers` file sets, for any path, lower-cased. Any
 * path, not only `/*`: a header the site sets on `/private/*` would otherwise
 * be joined by kiss's `/*` value, which the host combines with it and a
 * browser may read last (Codex review, 2026-11-06). kiss's own blocks are left
 * out: they are rewritten on every build.
 *
 * @param {string|null} file the `_headers` text
 * @returns {Set<string>}
 */
export function siteHeaderNames(file: string | null): Set<string>;
/**
 * The baseline less every header the site's `_headers` already sets.
 *
 * @param {Set<string>} siteNames from `siteHeaderNames`
 * @returns {{ headers: Record<string, string>, skipped: string[] }}
 */
export function securityHeaders(siteNames: Set<string>): {
    headers: Record<string, string>;
    skipped: string[];
};
/**
 * kiss's security block for a `_headers` file: one `/*` rule.
 *
 * @param {Record<string, string>} headers
 * @returns {string}
 */
export function renderSecurityBlock(headers: Record<string, string>): string;
/**
 * The Firebase fragment, to merge into `firebase.json`'s `headers` array.
 * Firebase overwrites HSTS on its own `*.web.app` subdomains; only a custom
 * domain serves this value.
 *
 * @param {Record<string, string>} headers
 * @returns {string}
 */
export function renderFirebaseSecurityHeaders(headers: Record<string, string>): string;
/** The baseline, in the order it is written. */
export const SECURITY_HEADERS: Readonly<{
    'Strict-Transport-Security': "max-age=63072000";
    'X-Content-Type-Options': "nosniff";
    'Referrer-Policy': "strict-origin-when-cross-origin";
    'Permissions-Policy': "geolocation=(), camera=(), microphone=()";
}>;
/** The marker lines around kiss's security block in `_headers`. */
export const SECURITY_BLOCK: Readonly<{
    start: "# kiss-ssg: security headers (generated, do not edit)";
    end: "# kiss-ssg: end of security headers";
}>;
