/**
 * Hosting as a built-in extension (the contract plan's move 3, 2026-12-04):
 * how the four hosting keys, `host`, `redirects`, `cacheHeaders` and
 * `securityHeaders`, are resolved, and the formats `host` implies for a
 * concern the site left unset; the two settle steps that write the host files
 * (`redirects`, and `cacheHeaders` with the security headers inside it); the
 * `cacheHeaders` report section; and the audit's `host-unset`, contributed.
 * `lib/host-adapters.js` says which hosts and formats exist, and
 * `lib/host-writers.js` writes the files; this file says when.
 *
 * Not here, and core's: the keys' places and their defaults
 * (`DEFAULT_REDIRECTS`, `DEFAULT_CACHE_HEADERS` and `securityHeaders: false`
 * in `lib/config.js`), where each resolver is called (`host` where the config
 * literal is built, the other three after `fetch`, so a site with two bad keys
 * hears about the same one it did before), and the site-facing type unions
 * (`KissHost`, `RedirectFormat`, `CacheHeaderFormat`); where the steps run
 * (`SETTLE_ORDER`); and the `redirects` report section, which
 * `lib/build-finish.js` assembles once per build from the fields the
 * redirects step writes (`paths.redirects`, `paths.redirectsJson`,
 * `redirectsFormats`, `redirectsFiles`), because its rename findings read the
 * previous `last-build.json` before the build replaces it.
 *
 * An extension file: it imports only leaf modules, and what it needs of core
 * arrives in its resolvers' tools and its steps' context.
 */
import {
  CACHE_HEADER_FORMAT_NAMES,
  HOSTS,
  REDIRECT_FORMATS,
  SECURITY_HEADER_NOTICES,
} from './host-adapters.js'
import {
  writeCacheHeaders,
  writeRedirects,
  writeSecurityHeaders,
} from './host-writers.js'
import { schemaOf, throwFirst, validateSync } from './validation.js'

/** @typedef {import('./build-state.js').BuildState} BuildState */
/** @typedef {import('./config.js').KissHost} KissHost */
/** @typedef {import('./extensions.js').ConfigTools} ConfigTools */
/** @typedef {import('./extensions.js').StepContext} StepContext */

/**
 * One build's hosting state, reset with the build.
 *
 * @typedef {Object} HostingBuildState
 * @property {{ redirects: Promise<void>|null, cacheHeaders: Promise<void>|null }} runs the one run of each writer in this build, held as its promise so the two complete() calls of the nested pattern cannot write a file twice — the second of them would be writing into a staging folder the first has already discarded, recreating it
 * @property {import('./build-report.js').BuildCacheHeaders|null} cacheHeaders the report's `cacheHeaders` section, `null` when the writer wrote nothing or did not run
 * @property {boolean} redirectsUnset whether this build's redirects writer had aliases and no format chosen: `host-unset` reads it
 */

const quoted = (names) => names.map((name) => `'${name}'`).join(', ')

// `host` as a list. A name kiss does not know is refused with every known one
// listed: `'netlfy'` would otherwise derive no format and write no host file,
// silently. `htaccess` is a redirects format, not a host, and `HOSTS` has no
// row for it.
const hostSchema = schemaOf((/** @type {*} */ host) => {
  if (host === undefined || host === null) return null
  for (const entry of Array.isArray(host) ? host : [host])
    if (typeof entry !== 'string' || !Object.hasOwn(HOSTS, entry))
      return `config.host must be one of ${quoted(Object.keys(HOSTS))}, or an array of those (received ${JSON.stringify(entry)})`
  return null
})

/**
 * `config.host` as given, checked, as a list with each host once.
 *
 * @param {*} host the `host` key as supplied
 * @returns {KissHost[]|null}
 */
function resolveHost(host) {
  throwFirst(validateSync(hostSchema, host, 'config.host'))
  if (host === undefined || host === null) return null
  return [...new Set(Array.isArray(host) ? host : [host])]
}

// A misspelled format is the exact failure these keys exist to end:
// `'firbase'` would write no host file at all, report success, and leave every
// old URL 404ing. Refused here with the offending value in the message, the
// way `cleanBuild` is, rather than discovered on the deployed site. Every
// entry of a list is checked, so one typo in an array of four is named rather
// than quietly dropped. `null` and `undefined` are legal: they mean "no host
// format", the default, which writes `redirects.json` or `cache-headers.json`
// alone.
/**
 * @param {'redirects'|'cacheHeaders'} key
 * @param {readonly string[]} names the accepted format names
 */
const formatSchema = (key, names) =>
  schemaOf((/** @type {*} */ format) => {
    if (format === undefined || format === null) return null
    for (const entry of Array.isArray(format) ? format : [format]) {
      if (typeof entry === 'function') continue
      if (names.includes(entry)) continue
      return `config.${key}.format must be one of ${quoted(names)}, a writer function, or an array of those (received ${JSON.stringify(entry)})`
    }
    return null
  })

const redirectsSchema = formatSchema('redirects', REDIRECT_FORMATS)
const cacheHeadersSchema = formatSchema(
  'cacheHeaders',
  CACHE_HEADER_FORMAT_NAMES,
)

/**
 * A concern's formats as `host` implies them: one entry per host that has an
 * encoding, in the hosts' order. A host with none (`null` in `HOSTS`) adds
 * nothing; the writer names it.
 *
 * @param {KissHost[]} hosts
 * @param {'redirects'|'cacheHeaders'} concern
 * @returns {string[]}
 */
function formatsForHosts(hosts, concern) {
  const out = []
  for (const host of hosts) {
    const format = HOSTS[host][concern]
    if (format !== null && !out.includes(format)) out.push(format)
  }
  return out
}

// A block is settings or nothing. Anything else was spread, not refused:
// `redirects: 'netlify'` spread as the string's characters, left the format
// unset and wrote no host file (`packages: 'scorm12'` was the same fault).
/** @param {'redirects'|'cacheHeaders'} concern */
const blockSchema = (concern) =>
  schemaOf((/** @type {*} */ block) =>
    block == null || (typeof block === 'object' && !Array.isArray(block))
      ? null
      : // The way out named, since `false` is the likeliest wrong value: it
        // was read as the default before this check (/code-review, 2026-12-05).
        `config.${concern} must be an object like { format: 'netlify' }, or { format: 'none' } for no host file (received ${JSON.stringify(block)})`,
  )

/**
 * A `redirects` or `cacheHeaders` block: merged one level deep over core's
 * default, its format checked, then, when the site left the format unset and
 * named a host, the formats that host implies. Implied formats come from
 * `HOSTS` and are not checked again. A derived empty list is a decision, not
 * an omission, so a `github-pages` site hears no "set a format" warning.
 *
 * @param {'redirects'|'cacheHeaders'} concern
 * @param {import('./validation.js').StandardSchema} schema
 * @returns {(supplied: any, tools: { defaults: Readonly<{ format: any }>, withoutUndefined: <T extends Record<string, any>>(object: T) => Partial<T>, resolved: Record<string, any> }) => { format: any }}
 */
const resolveBlock =
  (concern, schema) =>
  (supplied, { defaults, withoutUndefined, resolved }) => {
    throwFirst(
      validateSync(blockSchema(concern), supplied, `config.${concern}`),
    )
    const block = { ...defaults, ...withoutUndefined(supplied ?? {}) }
    throwFirst(validateSync(schema, block.format, `config.${concern}.format`))
    const host = resolved.host
    if (host && block.format === null)
      block.format = formatsForHosts(host, concern)
    return block
  }

const securityHeadersSchema = schemaOf((value) =>
  typeof value === 'boolean'
    ? null
    : `config.securityHeaders must be true or false (received ${JSON.stringify(value)})`,
)

/**
 * `config.securityHeaders` over core's default, checked: `null` is a value
 * given, and refused.
 *
 * @param {*} value the merged `securityHeaders`
 * @returns {boolean}
 */
function resolveSecurityHeaders(value) {
  throwFirst(
    validateSync(securityHeadersSchema, value, 'config.securityHeaders'),
  )
  return value
}

// Header output in a kept folder (`cleanBuild: false`) that this run did not
// write: an earlier build's, which would stay live, or another instance's
// sharing the folder. kiss cannot tell which, so it warns and never deletes.
/**
 * @param {Pick<BuildState, 'site'>} state
 * @param {string} what
 * @param {string[]} stale
 */
function warnStale(state, what, stale) {
  if (stale.length === 0) return
  const names = stale
    .map((name) =>
      name === '_headers' ? `kiss's ${what} block in _headers` : name,
    )
    .join(', ')
  state.site.logger.warn(
    `${what}: the build folder still has ${names}, from an earlier build (cleanBuild: false keeps the folder) — this build did not write ${stale.length === 1 ? 'it' : 'them'}. ` +
      'Delete stale output by hand, or leave it if another Kiss instance in this folder wrote it',
  )
}

// Writes the host files that let the content-hashed files be cached for a
// year (`writeCacheHeaders`, `lib/host-writers.js`): `cache-headers.json`, then `_headers` or the
// Firebase fragment, per `cacheHeaders.format` (which `host` sets when the
// site did not). At the top of the settle path after the consent client,
// whose file it names, inside the staging folder before the swap.
//
// Not in dev: nothing serves the headers locally, and a watch re-copy renames
// a stylesheet without settling a build, so a file written here would name
// the old hash until the next settle. Not on a failed build either, as the
// packages: there is nothing to publish. A write failure fails the build,
// for the redirects' reason: a host file that says less than it should is a
// deploy that caches wrongly with nothing to report it.
/**
 * @param {BuildState} state
 * @param {StepContext} context
 */
function writeHostCacheHeaders(state, { writeRoot, immutableFiles }) {
  const own = state.build.extensions.hosting
  if (own.runs.cacheHeaders) return own.runs.cacheHeaders
  own.runs.cacheHeaders = (async () => {
    if (state.site.config.dev || state.failures.list.length > 0) return
    try {
      const result = await writeCacheHeaders({
        config: state.site.config,
        root: writeRoot(state),
        manifest: state.assets.manifest.toObject(),
        // The files other extensions declare (the consent client, named by
        // its step, which runs before this one in `SETTLE_ORDER`), so this
        // step reads no other extension's state.
        immutable: immutableFiles(state),
        // The variants are content-named whatever `assets.hash` says, and
        // stay out of the asset manifest, so they are handed over as their
        // own list.
        images: state.render.imageIndex.variants().map((v) => v.path),
        outputs: state.assets.outputs,
      })
      warnStale(state, 'cache headers', result.stale)
      if (result.status !== 'none') {
        own.cacheHeaders = {
          rules: result.rules,
          files: result.files,
          formats: result.formats,
          unset: result.unset,
          merged: result.merged,
        }
        if (result.uncovered.length > 0)
          state.site.logger.warn(
            `cache headers: kiss has no header file for ${result.uncovered.join(', ')} yet — ` +
              'set the hashed files to `public, max-age=31536000, immutable` in that host’s own config (the list is in cache-headers.json)',
          )
        for (const file of result.lookalikes)
          state.site.logger.warn(
            `cache headers: ${file} is not hashed, but its name matches the Firebase pattern for hashed files, so Firebase will cache it for a year — rename it`,
          )
      }
    } catch (error) {
      state.site.logger.error(
        `Error writing cache headers (config.cacheHeaders.format: ${JSON.stringify(state.site.config.cacheHeaders?.format ?? null)})`,
      )
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<cache-headers>',
        buildTo: null,
        error,
      })
      return
    }
    // The security headers (`writeSecurityHeaders`, `lib/host-writers.js`), after the cache
    // headers so a `_headers` the cache writer made is merged into, and in the
    // same run so a rebuild resets both together. A write failure fails the
    // build, for the same reason.
    try {
      const security = await writeSecurityHeaders({
        config: state.site.config,
        root: writeRoot(state),
        outputs: state.assets.outputs,
      })
      warnStale(state, 'security headers', security.stale)
      if (security.status === 'none') return
      if (security.skipped.length > 0)
        state.site.logger.notice(
          `security headers: the site's _headers already sets ${security.skipped.join(', ')}, so kiss left ${security.skipped.length === 1 ? 'it' : 'them'} to the site`,
        )
      if (security.unset)
        state.site.logger.warn(
          'security headers: no host is set, so kiss wrote only security-headers.json — set `host` to write the host file',
        )
      if (security.uncovered.length > 0)
        state.site.logger.warn(
          `security headers: kiss has no header file for ${security.uncovered.join(', ')} yet — copy the headers in security-headers.json into that host's own config`,
        )
      // A host's own notice, from its adapter (`firebase`: merge the
      // fragment).
      for (const format of security.formats)
        if (SECURITY_HEADER_NOTICES[format])
          state.site.logger.notice(SECURITY_HEADER_NOTICES[format])
    } catch (error) {
      state.site.logger.error('Error writing security headers')
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<security-headers>',
        buildTo: null,
        error,
      })
    }
  })()
  return own.runs.cacheHeaders
}

// Writes `<build>/_redirects` from every page's `aliases` — `lib/host-writers.js`
// does the work; this only decides when it happens and records where it went.
//
// Automatic, with no method of its own: an alias is a property of a page, not
// a file the author asks for, so there is nothing to call. That leaves the
// question of *when*, and there are only two honest answers. A
// `Promise.all(build.promises)` pushed onto `build.generating` — the `.sitemap()`
// shape — needs a call site, and the only one that exists on every build is
// the constructor, where `build.promises` holds the asset copy and not one page:
// the write would run against an empty stack. So it goes at the top of
// `complete()`'s settle path instead, where the drain has finished (the
// sitemap, llms.txt and the feed are already on disk) and the three-way
// branch below has not yet discarded or promoted anything. Provably before
// the folder moves, because it is above the branch that moves it; and free
// on replay, because `replaySession` ends in `complete()`.
//
// Dev builds write it too. Nothing serves `_redirects` locally, but it costs
// one small file and it keeps "what the build folder contains" from
// depending on the mode — unlike the link scan, which is skipped in dev
// because a scoped re-render has genuinely not rewritten every page.
//
// It writes core's fields (`paths.redirects`, `paths.redirectsJson`,
// `redirectsFormats`, `redirectsFiles`), which `lib/build-finish.js`'s
// `findRedirectChanges` reads into the report's `redirects` section.
/**
 * @param {BuildState} state
 * @param {StepContext} context
 */
function writeAliasRedirects(state, { writeRoot, writeConfig }) {
  const own = state.build.extensions.hosting
  if (own.runs.redirects) return own.runs.redirects
  own.runs.redirects = writeRedirects(state.build.stack, {
    config: writeConfig(state),
    logger: state.site.logger,
    outputs: state.assets.outputs,
  })
    .then(({ status, files, formats, unset, stale }) => {
      state.build.redirectsFormats = formats
      own.redirectsUnset = unset
      // Before the `none` return: an earlier build's files outlive a site
      // that has no aliases now, as the cache headers' do.
      warnStale(state, 'redirects', stale)
      // `none` wrote nothing and claims nothing: the report's `file` stays
      // `null`, and a `_redirects` the site copied in from its assets folder
      // is still the build's own.
      if (status === 'none') return
      state.build.redirectsFiles = files
      // The upgrade case, and the one notice this block owes anybody. Before
      // `redirects.format` existed the only behaviour was `_redirects`, so a
      // site that has aliases and never chose a format would otherwise lose
      // its redirects in silence on upgrade — the failure the format block
      // was built to abolish, delivered by the block itself. An explicit
      // `'none'` or `[]` is a decision and says nothing.
      if (unset)
        state.site.logger.warn(
          'aliases written to redirects.json only — set config.redirects.format' +
            " (e.g. 'netlify', 'firebase', or ['netlify','firebase']) to emit a file your host reads",
        )
      // The paths as written — staging paths under `'atomic'` and under
      // check — which `buildReport` maps back to the real folder, exactly as
      // it does for `sitemap`, `llms` and `feed`.
      //
      // `file` stays the *host* file and keeps its meaning from 2.3: the
      // thing the host will read. Under `'none'`, and under a custom writer
      // that wrote nothing there, it is `null` — the honest answer, and the
      // one that stops the report claiming a redirect that no host serves.
      const buildDir = writeRoot(state)
      // The *first* host file, in `formats` order. With one format that is
      // the only one and `file` means what it meant in 2.3; with several it
      // is a lead rather than the whole answer, which is what `files` is
      // for. `null` when no host format ran at all.
      const hostFile = files.find(
        (path) => path !== `${buildDir}/redirects.json`,
      )
      state.build.paths.redirects = hostFile ?? null
      state.build.paths.redirectsJson = files.includes(
        `${buildDir}/redirects.json`,
      )
        ? `${buildDir}/redirects.json`
        : null
    })
    .catch((error) => {
      // A failure of the build, unlike the sitemap, llms.txt and the feed: a
      // site published without its `_redirects` is a site whose old URLs
      // 404, which is the loss the aliases exist to prevent. Pushed onto
      // `failures.list` just above the settle branch that reads it, so the
      // staging folder is discarded and the previous deployment stays live.
      // Names the config key, because with a custom writer the failure is
      // very often in the site's own function rather than in the write.
      state.site.logger.error(
        // The configured value, not `redirectsFormats`, which only the
        // `.then` sets: a rejecting writer never reaches it, so this said
        // `[]` for the very writer it exists to name (/code-review,
        // 2026-12-05). A function shows as `'custom'`, as the report does.
        `Error writing redirects (config.redirects.format: ${JSON.stringify(
          [state.site.config.redirects?.format ?? null]
            .flat()
            .map((entry) => (typeof entry === 'function' ? 'custom' : entry)),
        )})`,
      )
      state.site.logger.warn(error)
      state.failures.list.push({
        view: '<redirects>',
        buildTo: null,
        error,
      })
    })
  return own.runs.redirects
}

// `host-unset`, contributed to the audit (the contract's `auditChecks` slot):
// the concerns whose writer had something for a host to read and found no
// host file chosen, by `host` or by their own `format`. Read from this
// build's hosting state, which the audit hands every contribution. The
// redirects' `warn` line stays as it was; this is the same fact, kept with
// the rest of the audit.
/** @type {import('./audit.js').AuditContribution} */
const hostingAuditChecks = Object.freeze({
  ids: Object.freeze(/** @type {const} */ (['host-unset'])),
  run: (_audited, { extensions }, report) => {
    /** @type {HostingBuildState|undefined} */
    const own = extensions?.hosting
    const unset = [
      ...(own?.cacheHeaders?.unset ? ['cache headers'] : []),
      ...(own?.redirectsUnset ? ['redirects'] : []),
    ]
    if (unset.length > 0) report('host-unset', null, unset.sort().join(', '))
  },
})

/** @type {import('./extensions.js').Extension} */
export const hosting = {
  name: 'hosting',
  config: [
    { key: 'host', resolve: (supplied) => resolveHost(supplied) },
    // These two read the resolved `host`, for the formats it implies.
    { key: 'redirects', resolve: resolveBlock('redirects', redirectsSchema) },
    {
      key: 'cacheHeaders',
      resolve: resolveBlock('cacheHeaders', cacheHeadersSchema),
    },
    {
      key: 'securityHeaders',
      resolve: (supplied) => resolveSecurityHeaders(supplied),
    },
  ],
  steps: [
    // `_redirects` goes above the branch, for the link scan's reason and one
    // more: it is a file this build publishes, so it has to be inside the
    // staging folder before the swap — written after it, the site would be
    // live for a moment with none of its redirects. It is also on disk before
    // the scan, so a page that links to it resolves.
    { name: 'redirects', stage: 'finalise', run: writeAliasRedirects },
    // The cache-header files, after the consent client they name, for
    // `_redirects`' reason: files this build publishes.
    { name: 'cacheHeaders', stage: 'finalise', run: writeHostCacheHeaders },
  ],
  state: {
    /** @returns {HostingBuildState} */
    build: () => ({
      runs: { redirects: null, cacheHeaders: null },
      cacheHeaders: null,
      redirectsUnset: false,
    }),
  },
  // Last, after `consent`, where `buildReport` fixes it: the cache-header
  // files, `null` when the writer wrote nothing or did not run.
  report: {
    key: 'cacheHeaders',
    collect: (state) => state.build.extensions.hosting.cacheHeaders,
  },
  auditChecks: hostingAuditChecks,
}
