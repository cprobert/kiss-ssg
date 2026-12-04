import fs from 'fs-extra'
// The writer's three, until it leaves this module for the hosting writers
// (the contract plan's move 3, slice 3): `lib/aliases.js` imports `sortRules`
// back, a cycle both sides only read at call time.
import {
  collectAliases,
  describeDroppedAlias,
  droppedAliasPage,
} from './aliases.js'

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
export function sortRules(rules) {
  return [...rules].sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  )
}

/**
 * The `_redirects` file's text — the Netlify and Cloudflare Pages format, one
 * `<from> <to> 301` per line. Sorted here as well as in `collectAliases`, so
 * the bytes are the same whatever order the rules arrived in: two identical
 * builds must write an identical file or the site churns in git.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} one line per rule, newline-terminated; `''` for no rules
 */
export function renderRedirects(rules = []) {
  const lines = sortRules(rules).map((rule) => `${rule.from} ${rule.to} 301`)
  return lines.length ? `${lines.join('\n')}\n` : ''
}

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
export function renderRedirectsJson(rules = []) {
  const payload = {
    version: 1,
    rules: sortRules(rules).map((rule) => ({ ...rule, status: 301 })),
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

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
export function renderFirebaseRedirects(rules = []) {
  const payload = {
    redirects: sortRules(rules).map((rule) => ({
      source: rule.from,
      destination: rule.to,
      type: 301,
    })),
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

/**
 * The Vercel encoding, as a fragment to merge into `vercel.json`'s `redirects`
 * array — same reasoning as Firebase's. `permanent: true` is Vercel's spelling
 * of a 308; it is the permanent redirect that platform offers, and the closest
 * honest equivalent of the `301` every other format here writes.
 *
 * @param {RedirectRule[]} rules
 * @returns {string} pretty-printed JSON, newline-terminated
 */
export function renderVercelRedirects(rules = []) {
  const payload = {
    redirects: sortRules(rules).map((rule) => ({
      // Vercel's path-to-regexp reads `:name` as a parameter anywhere in a
      // path, not only at a segment's start as Netlify does, so the colon the
      // alias allow-list keeps inside a segment (`/wiki/Category:News`) is
      // escaped here: `\:` is a literal colon to it.
      source: rule.from.replace(/:/g, '\\:'),
      destination: rule.to,
      permanent: true,
    })),
  }
  return `${JSON.stringify(payload, null, 2)}\n`
}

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
export function renderHtaccessRedirects(rules = []) {
  const lines = sortRules(rules).map(
    (rule) => `Redirect 301 ${rule.from} ${rule.to}`,
  )
  return lines.length ? `${lines.join('\n')}\n` : ''
}

// The file each built-in format writes beside `redirects.json`, and what goes
// in it. `'none'` is absent on purpose rather than mapped to `null`: the
// dispatch below reads a missing entry as "no host file", so adding a format
// is one row here and nothing else.
//
// **This table is the single source of truth for which format names exist.**
// `lib/config.js` derives `REDIRECT_FORMATS` from its keys rather than
// repeating them, because the two lists drifting apart has a silent failure
// mode and only one direction of it is loud: a name the validator accepts and
// this table does not know passes validation, matches nothing below, writes
// only the IR, and reports success — the exact silent no-op the format block
// was built to abolish, moved from the user's path into the maintainer's.
export const HOST_FORMATS = Object.freeze({
  netlify: { file: '_redirects', render: renderRedirects },
  firebase: {
    file: 'redirects.firebase.json',
    render: renderFirebaseRedirects,
  },
  vercel: { file: 'redirects.vercel.json', render: renderVercelRedirects },
  htaccess: { file: 'redirects.htaccess', render: renderHtaccessRedirects },
})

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
export function resolveRedirectFormats(format) {
  if (format === undefined || format === null) return []
  const list = Array.isArray(format) ? format : [format]
  const seen = new Set()
  const resolved = []
  for (const entry of list) {
    if (typeof entry === 'function') {
      // Two references to one function are one writer; two different functions
      // are two, even if they write the same file — that collision is the
      // site's to notice, not this module's to guess at.
      if (seen.has(entry)) continue
      seen.add(entry)
      resolved.push(entry)
      continue
    }
    if (entry === 'none' || entry === undefined || entry === null) continue
    if (seen.has(entry)) continue
    seen.add(entry)
    resolved.push(entry)
  }
  return resolved
}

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
export function normaliseWriterOutput(returned, buildDir) {
  if (returned === undefined || returned === null) return []
  const list = Array.isArray(returned) ? returned : [returned]
  return list.map((entry) => {
    const file = String(entry?.file ?? '')
    const contents = entry?.contents
    if (!file)
      throw new Error(
        'config.redirects.format writer returned an entry with no `file`',
      )
    if (typeof contents !== 'string')
      throw new Error(
        `config.redirects.format writer returned a non-string \`contents\` for ${file}`,
      )
    const normalised = file.replace(/\\/g, '/').replace(/^\/+/, '')
    if (/^[a-zA-Z]:/.test(file) || file.startsWith('/'))
      throw new Error(
        `config.redirects.format writer returned an absolute path (${file}); paths are relative to the build folder`,
      )
    if (normalised.split('/').includes('..'))
      throw new Error(
        `config.redirects.format writer returned a path outside the build folder (${file})`,
      )
    return { file: `${buildDir}/${normalised}`, contents }
  })
}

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
export async function writeRedirects(
  stack,
  { config, logger, outputs = undefined, overwrite = true },
) {
  const buildDir = config.folders.build
  const trailingSlash = config.links?.trailingSlash ?? true
  const configured = config.redirects?.format
  const formats = resolveRedirectFormats(configured)
  // Only here, never in the report's own `collectAliases` call, so a dropped
  // alias is named once per build and not once per caller.
  const rules = collectAliases(stack, {
    buildDir,
    trailingSlash,
    onDrop: (alias, dropped, reason) =>
      logger.warn(
        describeDroppedAlias(alias, droppedAliasPage(dropped), reason),
      ),
  })
  const names = formats.map((entry) =>
    typeof entry === 'function' ? 'custom' : entry,
  )
  // An upgrade from a version whose only behaviour was `_redirects` must not
  // lose it in silence. `undefined`/`null` means the site never chose, so a
  // build that has aliases and no host format is told once, by name, what to
  // set. An explicit `'none'` or `[]` is a choice and says nothing.
  const unset = configured === undefined || configured === null
  if (rules.length === 0)
    return { status: 'none', rules, files: [], formats: names, unset: false }

  /** @type {{ file: string, contents: string }[]} */
  const targets = [
    {
      file: `${buildDir}/redirects.json`,
      contents: renderRedirectsJson(rules),
    },
  ]
  for (const entry of formats) {
    if (typeof entry === 'function') {
      // Awaited inside the promise `writeAliasRedirects` catches, so a
      // writer that throws or rejects fails the build exactly as a failed
      // `_redirects` write does. A writer that dies quietly would put us back
      // where this block started: a redirect feature reporting success while
      // the old URLs 404.
      targets.push(
        ...normaliseWriterOutput(
          await entry(rules, { buildDir, config }),
          buildDir,
        ),
      )
      continue
    }
    const host = HOST_FORMATS[entry]
    if (host)
      targets.push({
        file: `${buildDir}/${host.file}`,
        contents: host.render(rules),
      })
  }

  const files = []
  for (const target of targets) {
    if (!overwrite && fs.existsSync(target.file)) {
      logger.info(`Skipping ${target.file}: already exists`)
      continue
    }
    await fs.outputFile(target.file, target.contents)
    outputs?.claim(target.file, 'redirects')
    logger.success(target.file)
    files.push(target.file)
  }
  return {
    status: files.length ? 'written' : 'skipped',
    rules,
    files,
    formats: names,
    unset: unset && names.length === 0,
  }
}
