import fs from 'fs-extra'
import path from 'node:path'
import { isHashable } from './asset-manifest.js'
import { posixPath } from './utils.js'
import {
  collectAliases,
  describeDroppedAlias,
  droppedAliasPage,
} from './aliases.js'
import { renderRedirectsJson } from './redirects.js'
import {
  BLOCK_END,
  BLOCK_START,
  cacheHeaderRules,
  firebaseLookalikes,
  mergeHeadersFile,
  renderCacheHeadersJson,
  renderFirebasePatterns,
  renderHeadersBlock,
} from './cache-headers.js'
import {
  SECURITY_BLOCK,
  SECURITY_HEADERS,
  renderFirebaseSecurityHeaders,
  renderSecurityBlock,
  securityHeaders,
  siteHeaderNames,
} from './security-headers.js'
import {
  CACHE_HEADER_FORMATS,
  HOST_FORMATS,
  HOST_NO_CACHE_HEADERS,
  HOST_NO_SECURITY_HEADERS,
  SECURITY_HEADER_FORMATS,
  resolveCacheHeaderFormats,
  resolveRedirectFormats,
} from './host-adapters.js'

// The host files a build writes: redirects, cache headers and security
// headers. The one module of the five host modules that touches the disk;
// the encodings it writes are `lib/redirects.js`', `lib/cache-headers.js`' and
// `lib/security-headers.js`', and which file each format writes is
// `lib/host-adapters.js`' (the contract plan's move 3, 2026-12-04).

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
 * @property {string[]} stale kiss's redirect files in the folder that this
 * run did not write and nothing else claimed (`staleFiles`), for the build to
 * warn about
 */

// Every redirect file kiss can write, build-relative: the IR, then each
// host's. A custom writer's paths are the site's own and are not named.
const REDIRECT_FILES = [
  ...new Set([
    'redirects.json',
    ...Object.values(HOST_FORMATS).map((host) => host.file),
  ]),
]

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
  // An earlier build's redirect files left under `cleanBuild: false`: named,
  // never deleted, as the cache and security header files are.
  const stale = (written) =>
    staleFiles({ root: buildDir, files: REDIRECT_FILES, written, outputs })
  if (rules.length === 0)
    return {
      status: 'none',
      rules,
      files: [],
      formats: names,
      unset: false,
      stale: stale([]),
    }

  /** @type {{ file: string, contents: string }[]} */
  const targets = [
    {
      file: `${buildDir}/redirects.json`,
      contents: renderRedirectsJson(rules),
    },
  ]
  for (const entry of formats) {
    if (typeof entry === 'function') {
      // Awaited inside the promise `lib/hosting.js`'s redirects step catches, so a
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
    // Under overwrite:false a file left alone was not written but is not
    // stale either: it is the one this build would have written.
    stale: stale([...files, ...targets.map((target) => target.file)]),
  }
}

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
export function hashedFiles({ manifest, immutable = [], images = [], root }) {
  const names = Object.entries(manifest)
    .filter(([name, output]) => isHashable(name) && name !== output)
    .map(([, output]) => output)
  names.push(...immutable.map((file) => file.path))
  names.push(...images)
  const found = new Set()
  for (const name of names) {
    const rel = posixPath(name).replace(/^\/+/, '')
    // A path with whitespace would write more than one line of `_headers`.
    if (/\s/.test(rel) || rel.startsWith('..')) continue
    if (!fs.existsSync(path.join(root, rel))) continue
    found.add(`/${rel}`)
  }
  return [...found].sort()
}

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
export async function staleHeaders({ root, markers, files, written, outputs }) {
  const stale = []
  const headers = path.join(root, '_headers')
  if (!written.includes(headers) && fs.existsSync(headers)) {
    const text = await fs.readFile(headers, 'utf8')
    if (text.includes(markers.start)) stale.push('_headers')
  }
  return [...stale, ...staleFiles({ root, files, written, outputs })]
}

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
export function staleFiles({ root, files, written, outputs }) {
  const wrote = new Set(written.map((file) => path.resolve(file)))
  return files.filter((name) => {
    const file = path.join(root, name)
    return (
      !wrote.has(path.resolve(file)) &&
      fs.existsSync(file) &&
      !outputs?.kind?.(file)
    )
  })
}

async function listBuild(root) {
  const entries = await fs.promises.readdir(root, {
    recursive: true,
    withFileTypes: true,
  })
  return entries
    .filter((entry) => entry.isFile())
    .map(
      (entry) =>
        `/${posixPath(path.relative(root, path.join(entry.parentPath, entry.name)))}`,
    )
    .sort()
}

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
export async function writeCacheHeaders({
  config,
  root,
  manifest,
  immutable = [],
  images = [],
  outputs = undefined,
}) {
  const files = hashedFiles({ manifest, immutable, images, root })
  const rules = cacheHeaderRules(files)
  const hosts = config.host ?? []
  const uncovered = hosts.filter((host) => HOST_NO_CACHE_HEADERS.has(host))
  const result = {
    status: /** @type {'none'|'written'} */ ('none'),
    rules,
    files: /** @type {string[]} */ ([]),
    formats: /** @type {string[]} */ ([]),
    unset: false,
    merged: false,
    lookalikes: /** @type {string[]} */ ([]),
    uncovered,
    stale: /** @type {string[]} */ ([]),
  }
  const chosen = config.cacheHeaders?.format
  const formats = resolveCacheHeaderFormats(chosen)
  // No hashed files, or a host dropped: name what an earlier build left.
  const findStale = async () => {
    result.stale = await staleHeaders({
      root,
      markers: { start: BLOCK_START, end: BLOCK_END },
      files: ['cache-headers.json', CACHE_HEADER_FORMATS.firebase.file],
      written: result.files,
      outputs,
    })
  }
  if (rules.length === 0) {
    await findStale()
    return result
  }
  result.status = 'written'
  result.unset = (chosen === undefined || chosen === null) && hosts.length === 0

  const json = path.join(root, 'cache-headers.json')
  await fs.outputFile(json, renderCacheHeadersJson(rules))
  outputs?.claim(json, 'cache headers')
  result.files.push(json)

  for (const format of formats) {
    if (typeof format === 'function') {
      const returned = await format(rules, { buildDir: root, config })
      for (const { file, contents } of normaliseCacheWriterOutput(
        returned,
        root,
      )) {
        await fs.outputFile(file, contents)
        outputs?.claim(file, 'cache headers')
        result.files.push(file)
      }
      result.formats.push('custom')
      continue
    }
    const spec = CACHE_HEADER_FORMATS[format]
    const file = path.join(root, spec.file)
    if (spec.kind === 'headers-file') {
      // Merged into whatever is there, never replaced: under `cleanBuild:
      // false` the file may hold another Kiss instance's security block, and
      // only kiss's cache block is this writer's (Codex review, 2026-11-06).
      const site = fs.existsSync(file) ? await fs.readFile(file, 'utf8') : null
      const owner = outputs?.kind?.(file) ?? null
      await fs.outputFile(
        file,
        mergeHeadersFile(site, renderHeadersBlock(rules)),
      )
      // A merged file stays the asset copy's: the site's lines are in it, and
      // claiming it as generated would report a collision that did not lose
      // anything. A file nothing claimed this build is this writer's.
      if (owner === 'asset') result.merged = true
      else if (owner === null) outputs?.claim(file, 'cache headers')
    } else {
      // One rule per declared file, whether or not it is on disk: the rule
      // always followed the consent client being named, not its write.
      await fs.outputFile(
        file,
        renderFirebasePatterns(immutable.map((entry) => entry.pattern)),
      )
      outputs?.claim(file, 'cache headers')
      result.lookalikes = firebaseLookalikes(await listBuild(root), files)
    }
    result.files.push(file)
    result.formats.push(format)
  }
  await findStale()
  return result
}

/**
 * A custom writer's return value as `[{ file, contents }]`, `file` resolved
 * under the build folder. An absolute path, or one climbing out, throws.
 *
 * @param {*} returned
 * @param {string} root
 * @returns {{ file: string, contents: string }[]}
 */
function normaliseCacheWriterOutput(returned, root) {
  if (!returned) return []
  const list = Array.isArray(returned) ? returned : [returned]
  return list.map((entry) => {
    if (!entry || typeof entry.file !== 'string')
      throw new Error(
        'config.cacheHeaders.format writer returned an entry with no `file`',
      )
    if (typeof entry.contents !== 'string')
      throw new Error(
        `config.cacheHeaders.format writer returned a non-string \`contents\` for ${entry.file}`,
      )
    if (path.isAbsolute(entry.file))
      throw new Error(
        `config.cacheHeaders.format writer returned an absolute path (${entry.file}); paths are relative to the build folder`,
      )
    const file = path.resolve(root, entry.file)
    if (path.relative(root, file).startsWith('..'))
      throw new Error(
        `config.cacheHeaders.format writer returned a path outside the build folder (${entry.file})`,
      )
    return { file, contents: entry.contents }
  })
}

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
export async function writeSecurityHeaders({ config, root, outputs }) {
  const hosts = config.host ?? []
  const result = {
    status: /** @type {'none'|'written'} */ ('none'),
    headers: /** @type {Record<string, string>} */ ({}),
    skipped: /** @type {string[]} */ ([]),
    files: /** @type {string[]} */ ([]),
    formats: /** @type {string[]} */ ([]),
    unset: false,
    uncovered: hosts.filter((host) => HOST_NO_SECURITY_HEADERS.has(host)),
    stale: /** @type {string[]} */ ([]),
  }
  // Turned off, or a host dropped: name what an earlier build left.
  const findStale = async () => {
    result.stale = await staleHeaders({
      root,
      markers: SECURITY_BLOCK,
      files: ['security-headers.json', SECURITY_HEADER_FORMATS.firebase.file],
      written: result.files,
      outputs,
    })
  }
  if (config.securityHeaders !== true) {
    await findStale()
    return result
  }

  const headersFile = path.join(root, '_headers')
  const existing = fs.existsSync(headersFile)
    ? await fs.readFile(headersFile, 'utf8')
    : null
  // What `_headers` gets: the site's own headers win there. The Firebase
  // fragment and the portable list carry the whole baseline, because a host
  // that never reads `_headers` must not lose a header the site set in it.
  const { headers, skipped } = securityHeaders(siteHeaderNames(existing))
  result.status = 'written'
  result.headers = headers
  result.skipped = skipped
  result.unset = hosts.length === 0

  const json = path.join(root, 'security-headers.json')
  await fs.outputFile(
    json,
    `${JSON.stringify({ version: 1, rules: [{ path: '/*', headers: SECURITY_HEADERS }] }, null, 2)}\n`,
  )
  outputs?.claim(json, 'security headers')
  result.files.push(json)

  const formats = []
  for (const host of hosts) {
    const spec = SECURITY_HEADER_FORMATS[host]
    // `netlify` and `cloudflare` both mean `_headers`: write it once.
    if (
      spec &&
      !formats.some((f) => SECURITY_HEADER_FORMATS[f].file === spec.file)
    )
      formats.push(host)
  }
  for (const format of formats) {
    const spec = SECURITY_HEADER_FORMATS[format]
    const file = path.join(root, spec.file)
    if (spec.kind === 'headers-file') {
      // Every header left to the site: nothing of kiss's to add here.
      if (Object.keys(headers).length === 0) continue
      // Merged into whatever is there — the site's own file, the cache
      // headers' block, or both — and claimed only when kiss made the file.
      const current = fs.existsSync(file)
        ? await fs.readFile(file, 'utf8')
        : null
      await fs.outputFile(
        file,
        mergeHeadersFile(current, renderSecurityBlock(headers), SECURITY_BLOCK),
      )
      if (current === null || outputs?.kind?.(file) === null)
        outputs?.claim(file, 'security headers')
    } else {
      await fs.outputFile(file, renderFirebaseSecurityHeaders(SECURITY_HEADERS))
      outputs?.claim(file, 'security headers')
    }
    result.files.push(file)
    result.formats.push(format)
  }
  await findStale()
  return result
}
