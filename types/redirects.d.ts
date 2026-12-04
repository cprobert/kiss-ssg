/**
 * One line of `_redirects`: an old path, and the page that now answers it.
 *
 * @typedef {Object} RedirectRule
 * @property {string} from the old path, with a leading `/`, query and fragment removed
 * @property {string} to the target page's canonical path — what `{{canonical}}` shows, origin stripped
 */
/**
 * Rules in the one order every encoding writes them: by `from`, then `to`.
 * `collectAliases` (`lib/aliases.js`) sorts with it too, so the list on the
 * report and the bytes in each file agree.
 *
 * @param {RedirectRule[]} rules
 * @returns {RedirectRule[]} a sorted copy
 */
export function sortRules(rules: RedirectRule[]): RedirectRule[];
/**
 * The `_redirects` file's text — the Netlify and Cloudflare Pages format, one
 * `<from> <to> 301` per line. Sorted here as well as in `collectAliases`, so
 * the bytes are the same whatever order the rules arrived in: two identical
 * builds must write an identical file or the site churns in git.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} one line per rule, newline-terminated; `''` for no rules
 */
export function renderRedirects(rules?: RedirectRule[]): string;
/**
 * The host-neutral intermediate representation, and the point of the whole
 * block: the rules as data, in the one file every format is derived from.
 *
 * `aliases` is a fact about the site ("this page used to answer `/old`"), and
 * that fact is portable. `_redirects` is not — it is one vendor's encoding of
 * it, and a site on Firebase or Vercel that got only that file got nothing it
 * could use while the report cheerfully said the redirects were written. So
 * the IR is written whatever `format` says, including `'none'`: a build always
 * leaves the list behind in a form the site can read, and `report().redirects.rules`
 * carries the same array for a script that would rather not touch the disk.
 *
 * `version` is there so a consumer can branch on the shape rather than guess
 * it.
 *
 * **`status` is always `301`, and nothing can change it.** It is written out
 * rather than left implicit so a consumer building a Vercel or nginx rule has
 * the code in the data instead of hardcoding it at the other end — that is the
 * whole of its job today. It is per-rule rather than per-file because that is
 * where a `302`, a `308` or a `410` would have to live if the surface ever
 * grew one, but `aliases` is a bare array of path strings and there is no way
 * to say anything but "permanently moved". Do not read this field as evidence
 * that mixed statuses work; they do not, and a reader who assumes otherwise
 * will ship a `301` where they meant a `302`.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} pretty-printed JSON, newline-terminated
 */
export function renderRedirectsJson(rules?: RedirectRule[]): string;
/**
 * The Firebase Hosting encoding, as a **fragment to merge** — the `redirects`
 * array alone, not a `firebase.json`.
 *
 * Firebase does not read `_redirects` at all; it takes redirects from a
 * `redirects` array in `firebase.json`. That file also holds hosting targets,
 * headers, rewrites and often years of hand-maintained history — one real site
 * carries 227 redirects in it — so kiss emits the array it can vouch for and
 * the site merges it on its own terms. A build step that rewrote
 * `firebase.json` would be a build step that can lose a site's deploy config.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} pretty-printed JSON, newline-terminated
 */
export function renderFirebaseRedirects(rules?: RedirectRule[]): string;
/**
 * The Vercel encoding, as a fragment to merge into `vercel.json`'s `redirects`
 * array — same reasoning as Firebase's. `permanent: true` is Vercel's spelling
 * of a 308; it is the permanent redirect that platform offers, and the closest
 * honest equivalent of the `301` every other format here writes.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} pretty-printed JSON, newline-terminated
 */
export function renderVercelRedirects(rules?: RedirectRule[]): string;
/**
 * The Apache encoding, as a **fragment to include** — `Redirect` directives
 * alone, never a `.htaccess`.
 *
 * Same ownership rule as the Firebase and Vercel fragments, for a sharper
 * reason: a real `.htaccess` carries authentication, rewrite rules, caching
 * headers and error documents, and it is the *live* server config rather than
 * a deploy manifest. kiss writes `redirects.htaccess` for the site to
 * `Include` or concatenate, and never touches the file Apache actually reads.
 *
 * `Redirect` (mod_alias), not `RewriteRule`: the source is a literal path, and
 * a directive whose left-hand side is a regex would turn a `.` or a `+` in an
 * alias into a pattern. The alias `/a.b` must redirect `/a.b` and nothing else.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} one directive per line, sorted, newline-terminated
 */
export function renderHtaccessRedirects(rules?: RedirectRule[]): string;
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
 * @typedef {Object} RedirectWriteResult
 * @property {'none'|'skipped'|'written'} status `none` when no page has an alias
 * @property {RedirectRule[]} rules what the file says, or would have said
 * @property {string[]} files every path written, build-folder-relative paths made absolute, in write order — `redirects.json` first, then one per format
 * @property {string[]} formats the formats that ran, in order: built-in names, and `'custom'` for each writer function; `[]` when only the IR was written
 * @property {boolean} unset whether this build has aliases, emitted no host file, and never chose — the upgrade case worth one notice
 */
/**
 * Writes the redirects. The one impure function here.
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
/**
 * One line of `_redirects`: an old path, and the page that now answers it.
 */
export type RedirectRule = {
    /**
     * the old path, with a leading `/`, query and fragment removed
     */
    from: string;
    /**
     * the target page's canonical path — what `{{canonical}}` shows, origin stripped
     */
    to: string;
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
};
