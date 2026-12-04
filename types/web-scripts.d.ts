/**
 * How a browser runs a `<script>` with these `type` and `language` attribute
 * values (`undefined`/`null` for an absent one): as a classic script, as a
 * module, or not at all (a data block such as `application/ld+json`, a gated
 * `text/plain`). The one answer for the gate, the wiring check and the audit,
 * so none of them lets through a type the others would catch.
 *
 * The HTML spec's rule, as Chromium 156 applies it (measured 2026-11-03,
 * `AIKB/upstream.md`): an empty type, or no type and no or an empty
 * `language`, is classic; otherwise the type (or `text/` + the language) is
 * stripped of ASCII whitespace and matched without case against the
 * JavaScript MIME types. `module` is matched without case but not stripped.
 *
 * @param {string|null|undefined} type
 * @param {string|null|undefined} [language]
 * @returns {'classic'|'module'|null}
 */
export function scriptKind(type: string | null | undefined, language?: string | null | undefined): "classic" | "module" | null;
/**
 * Whether a URL is on one of `list`'s hosts (and under its path, when it has one).
 *
 * @param {string} url an absolute URL or a bare origin
 * @param {readonly { host: string, path?: string }[]} list
 * @returns {boolean}
 */
export function matchesHost(url: string, list: readonly {
    host: string;
    path?: string;
}[]): boolean;
/**
 * What kiss knows about third-party scripts on the web, shared by the consent
 * manager and the launch-readiness audit, which neither owns: how a browser
 * runs a `<script>`, which hosts store or track, what marks a page as serving
 * Google's publisher ads, and whether a URL is on a list of hosts. Moved out
 * of `lib/consent.js` (the contract plan's move 2, 2026-12-04) so the audit
 * imports no consent module; `lib/consent.js` re-exports all four, so its
 * callers are unchanged.
 *
 * A leaf: it imports nothing.
 */
/**
 * Hosts whose scripts or frames store or track, for the `consent-missing`
 * finding on a site with no consent manager. A `*.` host matches any
 * subdomain; a `path` must prefix the URL's path.
 *
 * @type {readonly { host: string, path?: string }[]}
 */
export const TRACKER_ORIGINS: readonly {
    host: string;
    path?: string;
}[];
/**
 * What marks a page as serving Google's publisher ads, which need a
 * Google-certified CMP (research §3): a loader host, an inline call, or an
 * ad slot.
 */
export const ADS_CMP_SIGNATURES: Readonly<{
    hosts: readonly ({
        host: string;
        path: string;
    } | {
        host: string;
        path?: undefined;
    })[];
    inline: readonly string[];
    attribute: "data-ad-client";
}>;
