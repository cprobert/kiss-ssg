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
