/** @typedef {import('./redirects.js').RedirectRule} RedirectRule */
/** @typedef {import('./cache-headers.js').CacheHeaderRule} CacheHeaderRule */
/**
 * What a custom writer asked for, normalised: always a list, always with a
 * string `file` and string `contents`. A writer that returns nothing writes
 * nothing, which is a legitimate answer (it may have posted the rules
 * somewhere itself).
 *
 * An absolute path, or one climbing out of the build folder with `..`, is
 * refused rather than resolved: a redirect writer is site code running in a
 * build, and "write any file on this machine" is not the capability it asked
 * for.
 *
 * @param {*} returned what the writer returned
 * @param {string} buildDir
 * @returns {{ file: string, contents: string }[]}
 */
export function normaliseWriterOutput(returned: any, buildDir: string): {
    file: string;
    contents: string;
}[];
/**
 * Writes the redirects.
 *
 * Two files at most: `redirects.json` (the host-neutral IR, always) and the one
 * `config.redirects.format` names (`_redirects` by default). A custom writer
 * replaces the second with whatever it returns, and still gets the first — the
 * IR is the contract, not a side effect of the Netlify format.
 *
 * A site with no aliases writes **nothing** — not an empty file, not an empty
 * IR — so a `_redirects` a project keeps in `src/assets/` and copies into the
 * build is left exactly as it was. kiss only ever writes these files when it
 * has rules of its own to put in them; it never merges, and it never deletes.
 *
 * @param {{ buildTo: string, page: { options: Record<string, any> } }[]} stack
 * @param {Object} deps
 * @param {any} deps.config the resolved config — `folders.build`, `links.trailingSlash`, `redirects.format`
 * @param {import('./output-registry.js').OutputRegistry} [deps.outputs]
 * @param {any} deps.logger
 * @param {boolean} [deps.overwrite] default `true`
 * @returns {Promise<RedirectWriteResult>}
 */
export function writeRedirects(stack: {
    buildTo: string;
    page: {
        options: Record<string, any>;
    };
}[], { config, logger, outputs, overwrite }: {
    config: any;
    outputs?: import("./output-registry.js").OutputRegistry;
    logger: any;
    overwrite?: boolean;
}): Promise<RedirectWriteResult>;
/**
 * @typedef {Object} CacheHeadersWriteResult
 * @property {'none'|'written'} status `none` when there is no hashed file:
 * nothing is written, not even the list
 * @property {CacheHeaderRule[]} rules the exact-path rules, the list
 * `cache-headers.json` carries
 * @property {string[]} files every path written, `cache-headers.json` first
 * @property {string[]} formats the formats that ran, `'custom'` for a function
 * @property {boolean} unset hashed files exist and no format was chosen, by
 * `host` or by `cacheHeaders.format`
 * @property {boolean} merged a `_headers` the site keeps was appended to
 * @property {string[]} lookalikes unhashed files the Firebase pattern also
 * matches, which a host would cache for a year
 * @property {string[]} uncovered the hosts that have no cache-header
 * encoding yet (`vercel`)
 * @property {string[]} stale kiss's cache output in the folder that this run
 * did not write (`staleHeaders`), for the build to warn about
 */
/**
 * The build-relative paths of every file kiss content-hashed that is in the
 * build folder: the asset manifest's renamed `.css`/`.js` entries, each file
 * an extension declared (`immutableFiles`: the consent client when there is
 * one), and `{{image}}`'s variants. A file that is not on disk under the build
 * folder (a copy into a folder outside it, a variant whose encode failed) is
 * left out, because no host serves it from here.
 *
 * @param {{ manifest: Record<string, string>, immutable?: import('./extensions.js').ImmutableFile[], images?: string[], root: string }} input
 * `manifest` is `assetManifest.toObject()`; `immutable` each extension's
 * declared files; `images` the variants' build-relative paths; `root` is where
 * the build is being written (the staging folder under `'atomic'`)
 * @returns {string[]} `/`-rooted, sorted, without duplicates
 */
export function hashedFiles({ manifest, immutable, images, root }: {
    manifest: Record<string, string>;
    immutable?: import("./extensions.js").ImmutableFile[];
    images?: string[];
    root: string;
}): string[];
/**
 * What is in the build folder that looks like this writer's output but that
 * this run did not write: kiss's block in `_headers`, and each generated file
 * in `files`. Under `cleanBuild: false` the folder is kept, so a header the
 * site has since turned off would stay live; the build warns about each one.
 * It never deletes them: several Kiss instances can share one folder, each
 * with its own output registry, so another instance's headers look the same
 * as an earlier build's (Codex adversarial review, 2026-11-06). A file that
 * anything claimed this build (the asset copy, a pipeline step) is not named.
 *
 * @param {Object} input
 * @param {string} input.root
 * @param {{ start: string, end: string }} input.markers kiss's block in `_headers`
 * @param {string[]} input.files generated file names, build-relative
 * @param {string[]} input.written every path this build wrote
 * @param {{ kind?(file: string): string|null }} [input.outputs]
 * @returns {Promise<string[]>} the build-relative names, `_headers` first
 */
export function staleHeaders({ root, markers, files, written, outputs }: {
    root: string;
    markers: {
        start: string;
        end: string;
    };
    files: string[];
    written: string[];
    outputs?: {
        kind?(file: string): string | null;
    };
}): Promise<string[]>;
/**
 * The generated files, of `files`, an earlier build left in `root` that this
 * build neither wrote nor saw anything else claim: whole files kiss writes,
 * with no marked block to tell them apart. A path is compared resolved, so a
 * `/`-joined write matches a `\`-joined name on Windows.
 *
 * @param {Object} input
 * @param {string} input.root
 * @param {string[]} input.files build-relative names
 * @param {string[]} input.written every path this build wrote
 * @param {{ kind?(file: string): string|null }} [input.outputs]
 * @returns {string[]} the build-relative names, in `files` order
 */
export function staleFiles({ root, files, written, outputs }: {
    root: string;
    files: string[];
    written: string[];
    outputs?: {
        kind?(file: string): string | null;
    };
}): string[];
/**
 * Write the cache-header files for this build into `root`.
 *
 * @param {Object} input
 * @param {import('./config.js').KissConfig} input.config
 * @param {string} input.root where the build is being written
 * @param {Record<string, string>} input.manifest `assetManifest.toObject()`
 * @param {import('./extensions.js').ImmutableFile[]} [input.immutable] each
 * file an extension declared it wrote this build for a host to cache for a
 * year (the consent client), with the pattern Firebase names it by
 * @param {string[]} [input.images] `{{image}}`'s variants, build-relative
 * @param {{ kind(file: string): string|null, claim(file: string, owner: string): void }} [input.outputs]
 * @returns {Promise<CacheHeadersWriteResult>}
 */
export function writeCacheHeaders({ config, root, manifest, immutable, images, outputs, }: {
    config: import("./config.js").KissConfig;
    root: string;
    manifest: Record<string, string>;
    immutable?: import("./extensions.js").ImmutableFile[];
    images?: string[];
    outputs?: {
        kind(file: string): string | null;
        claim(file: string, owner: string): void;
    };
}): Promise<CacheHeadersWriteResult>;
/**
 * @typedef {Object} SecurityHeadersWriteResult
 * @property {'none'|'written'} status `none` when `securityHeaders` is off
 * @property {Record<string, string>} headers what kiss wrote, after the
 * site's own headers were taken out
 * @property {string[]} skipped headers the site already sets, left to it
 * @property {string[]} files every path written, `security-headers.json` first
 * @property {string[]} formats the formats that ran
 * @property {boolean} unset the headers are on and no host was set
 * @property {string[]} uncovered hosts kiss cannot write headers for
 * @property {string[]} stale kiss's security output in the folder that this
 * run did not write (`staleHeaders`), for the build to warn about
 */
/**
 * Write this build's security headers into `root`. Runs after the cache
 * headers, so a `_headers` the cache writer made is merged into, not replaced.
 *
 * @param {Object} input
 * @param {import('./config.js').KissConfig} input.config
 * @param {string} input.root where the build is being written
 * @param {{ claim(file: string, owner: string): void, kind?(file: string): string|null }} [input.outputs]
 * @returns {Promise<SecurityHeadersWriteResult>}
 */
export function writeSecurityHeaders({ config, root, outputs }: {
    config: import("./config.js").KissConfig;
    root: string;
    outputs?: {
        claim(file: string, owner: string): void;
        kind?(file: string): string | null;
    };
}): Promise<SecurityHeadersWriteResult>;
export type RedirectRule = import("./redirects.js").RedirectRule;
export type CacheHeaderRule = import("./cache-headers.js").CacheHeaderRule;
export type CacheHeadersWriteResult = {
    /**
     * `none` when there is no hashed file:
     * nothing is written, not even the list
     */
    status: "none" | "written";
    /**
     * the exact-path rules, the list
     * `cache-headers.json` carries
     */
    rules: CacheHeaderRule[];
    /**
     * every path written, `cache-headers.json` first
     */
    files: string[];
    /**
     * the formats that ran, `'custom'` for a function
     */
    formats: string[];
    /**
     * hashed files exist and no format was chosen, by
     * `host` or by `cacheHeaders.format`
     */
    unset: boolean;
    /**
     * a `_headers` the site keeps was appended to
     */
    merged: boolean;
    /**
     * unhashed files the Firebase pattern also
     * matches, which a host would cache for a year
     */
    lookalikes: string[];
    /**
     * the hosts that have no cache-header
     * encoding yet (`vercel`)
     */
    uncovered: string[];
    /**
     * kiss's cache output in the folder that this run
     * did not write (`staleHeaders`), for the build to warn about
     */
    stale: string[];
};
export type SecurityHeadersWriteResult = {
    /**
     * `none` when `securityHeaders` is off
     */
    status: "none" | "written";
    /**
     * what kiss wrote, after the
     * site's own headers were taken out
     */
    headers: Record<string, string>;
    /**
     * headers the site already sets, left to it
     */
    skipped: string[];
    /**
     * every path written, `security-headers.json` first
     */
    files: string[];
    /**
     * the formats that ran
     */
    formats: string[];
    /**
     * the headers are on and no host was set
     */
    unset: boolean;
    /**
     * hosts kiss cannot write headers for
     */
    uncovered: string[];
    /**
     * kiss's security output in the folder that this
     * run did not write (`staleHeaders`), for the build to warn about
     */
    stale: string[];
};
export type RedirectWriteResult = {
    /**
     * `none` when no page has an alias
     */
    status: "none" | "skipped" | "written";
    /**
     * what the file says, or would have said
     */
    rules: RedirectRule[];
    /**
     * every path written, build-folder-relative paths made absolute, in write order — `redirects.json` first, then one per format
     */
    files: string[];
    /**
     * the formats that ran, in order: built-in names, and `'custom'` for each writer function; `[]` when only the IR was written
     */
    formats: string[];
    /**
     * whether this build has aliases, emitted no host file, and never chose — the upgrade case worth one notice
     */
    unset: boolean;
    /**
     * kiss's redirect files in the folder that this
     * run did not write and nothing else claimed (`staleFiles`), for the build to
     * warn about
     */
    stale: string[];
};
