// Pages from registration to the stack: a `.page()` / `.pages()` / `.scan()`
// registration resolved to a model, run through its controller and prepared
// as a `KissPage` on `build.stack`; and a page's identity — its id, the index
// `{{link}}` resolves against, and the stack as the record describes it.
//
// Every function takes the build state as a `Pick` of the parts it reads
// (`lib/build-state.js`), reads them at call time, and calls its siblings
// here directly.
import fs from 'fs-extra'
import path from 'node:path'
import { inspect } from 'node:util'
import utils, { isUrlModel, redactUrl } from './utils.js'
import { KissPage, withoutConfig } from './kiss-page.js'
import { resolveModel } from './model-resolver.js'
import { applyController } from './controller-resolver.js'
import { pageOrigin } from './aikb.js'
import { resolveMarkdownCopies, redactFetchHeaders } from './config.js'
import { pageOptionProblem } from './extensions.js'
import { unstageText, writeRoot } from './staging.js'
import { isSchema, pathOf, validate } from './validation.js'

/** @typedef {import('./kiss.js').PageOptions} PageOptions */
/** @typedef {import('./build-state.js').BuildState} BuildState */
/** @typedef {import('./build-state.js').StackEntry} StackEntry */

// A page's `schema` (the contract plan's move 4): a Standard Schema its model
// must match, checked as the source holds it and before the controller runs.
// It only checks: the record reaches the controller and the template as
// written. Each `.pages()` item is checked on its own; a `.page()` model is
// checked as the one value its template receives.

// At most this many issues are named in one failure; the rest are counted.
const SCHEMA_ISSUE_CAP = 10

/** @param {unknown} value */
const kindOf = (value) =>
  value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value

/**
 * What is wrong with a page's `schema` before any model is read: not a
 * Standard Schema, or nothing to check. `null` when neither. Read after the
 * `<view>.json` auto-map, so a model found that way counts.
 *
 * @param {unknown} schema
 * @param {PageOptions} options
 * @returns {string|null}
 */
function schemaProblem(schema, options) {
  const view = options.view
  if (!isSchema(schema)) {
    // JSON-LD is the likeliest thing to arrive here by name: "schema" means
    // schema.org structured data to anyone working on SEO.
    if (
      schema !== null &&
      typeof schema === 'object' &&
      ('@type' in schema || '@context' in schema)
    )
      return `schema must be a Standard Schema, got a schema.org object: structured data goes in the template, as a <script type="application/ld+json"> (${view})`
    return `schema must be a Standard Schema, from a library that implements standardschema.dev, got ${kindOf(schema)} (${view})`
  }
  if (!options.model)
    return `schema needs a model to check, and this page has none: it checks the model as given, not what a controller makes (${view})`
  return null
}

/**
 * A model as a failure names it: the file or folder as written, a URL
 * redacted, or `inline model`.
 *
 * @param {unknown} model the `model` option as written
 */
const sourceOf = (model) =>
  typeof model === 'string'
    ? isUrlModel(model)
      ? redactUrl(model)
      : model
    : 'inline model'

/**
 * A schema library's own text with every URL in it redacted as a URL model's
 * source is: a message quotes the value it rejected, and a record's value may
 * be a URL with credentials or a token (Codex, at the phase exit). Punctuation
 * that ends the URL's sentence stays outside it.
 *
 * @param {string} text
 */
const redactUrlsIn = (text) =>
  text.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>]+/gi, (found) => {
    const [, url, tail] = /^(.*?)([.,;:)\]]*)$/s.exec(found) ?? ['', found, '']
    return redactUrl(url) + tail
  })

/**
 * Checks `value` against a page's `schema` and throws the sentence a site
 * reads when it does not match: `schema: <source>: <path>: <message>; …
 * (<view>)`, the source named once while it does not change, at most
 * `SCHEMA_ISSUE_CAP` issues and the rest counted, every URL redacted. A
 * folder's record is named by its own file; an item of any other array by
 * `[item i]`, counting from 1 like the page it fails.
 *
 * @param {import('./kiss.js').KissSchema} schema
 * @param {unknown} value
 * @param {{ model: unknown, view: string, item?: number, files?: string[] }} where
 * `files` is a folder model's file per record, from the read that resolved
 * it: never read again, so a folder changed since cannot move a name
 * (Codex, at the phase exit)
 */
async function checkModel(schema, value, { model, view, item, files }) {
  const folder = files !== undefined
  const fileOf = (/** @type {number} */ index) => files?.[index] ?? null
  // The record's own name: a folder's file, or the model plus the item.
  const recordSource = () => {
    if (item === undefined) return sourceOf(model)
    const label = `${sourceOf(model)} [item ${item}]`
    return folder ? (fileOf(item - 1) ?? label) : label
  }
  let issues
  try {
    issues = await validate(schema, value)
  } catch (error) {
    // No `cause`: the thrown error's own message is unredacted, and a cause
    // is logged under `debug` and kept on the registration's result.
    // eslint-disable-next-line preserve-caught-error -- a cause would carry the unredacted message
    throw new Error(
      `schema: ${recordSource()}: ${redactUrlsIn(String(error?.message ?? error))} (${view})`,
    )
  }
  if (issues.length === 0) return
  const named = issues.map((issue) => {
    const [first, ...rest] = issue.segments
    // A `.page()` over a folder checks the folder's array: an issue that
    // starts at an index is that record's, named by its file.
    if (folder && item === undefined && typeof first === 'number') {
      const file = fileOf(first)
      if (file) return { source: file, path: pathOf(rest), issue }
    }
    return { source: recordSource(), path: issue.path, issue }
  })
  const parts = []
  let last = null
  for (const { source, path: at, issue } of named.slice(0, SCHEMA_ISSUE_CAP)) {
    // The path too: a record's key may be a URL (Codex, phase exit round 2).
    const text = redactUrlsIn(
      at ? `${at}: ${issue.message}` : String(issue.message),
    )
    parts.push(source === last ? text : `${source}: ${text}`)
    last = source
  }
  const more = named.length - SCHEMA_ISSUE_CAP
  if (more > 0) parts.push(`and ${more} more issue${more === 1 ? '' : 's'}`)
  throw new Error(`schema: ${parts.join('; ')} (${view})`)
}

// What a page's `canonical` may be: an http(s) URL with a host, so the four
// readers of the option all agree it names somewhere else. Parsed rather than
// pattern-matched: a scheme-and-no-spaces regex let `https://?q=x`,
// `https://#foo` and `https://example.com:bad` through (Codex, on review),
// and each one registered, rendered, and withdrew its page from the sitemap.
const isAbsoluteHttpUrl = (value) => {
  if (typeof value !== 'string') return false
  // The delimiter too: WHATWG parses `https:other.example/x` and
  // `https:/other.example/x` to a host, but the helper renders the string as
  // written, and a browser resolves a same-scheme URL with no `//` against
  // the current page — the wrong site, with a green build (Codex, on the
  // close's review). Parsing alone is not the whole question.
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      url.hostname !== ''
    )
  } catch {
    return false
  }
}

// The default identity of a `.page()`/`.scan()` page: the view's route with its
// extension removed. An inline template — a view that is not a `.hbs` filename —
// is not a route, so it has no default id and cannot be linked by one.
export function defaultIdForView(view) {
  if (typeof view !== 'string' || !view.endsWith('.hbs')) return null
  return (
    utils
      .posixPath(view)
      .replace(/^\/+/, '')
      .replace(/\.hbs$/, '') || null
  )
}

/**
 * The default identity of a page under `config.ids: 'path'`: where it is
 * served, as a key. `.html` is removed, because it is the extension the served
 * URL hides, and then a trailing `/index`, because a directory index is
 * served at its folder. Every other extension stays, so `about.html` and
 * `about.json` never compete for one id. The home page is `index`, as under
 * `'view'`, because an empty string is not an id. Not `utils.toURLKey`: that
 * removes any extension and reduces the home page to `''`.
 * @param {string} pageURL `KissPage.pageURL()`, build-relative
 * @returns {string}
 */
export function defaultIdForPath(pageURL) {
  const key = utils
    .posixPath(String(pageURL))
    .replace(/^\/+/, '')
    .replace(/\.html$/, '')
    .replace(/\/index$/, '')
  return key || 'index'
}

// The `.page()` options whose slug the engine made up (an inline template
// given none): a random `snippet-<n>`, which is no identity. A WeakSet rather
// than a flag on the object, because every own key of a page's options
// reaches its render context and (every key but `config`) the dev-mode `.json`
// sibling.
const INVENTED_SLUG = new WeakSet()

// An id the author wrote, as opposed to one the engine derived. Only a non-empty
// string counts: ids are strings everywhere (the report, the map, `{{link}}`'s
// argument), and a record whose `id` field is a database integer is data about
// the record, not a claim on a page's identity.
export function explicitIdOf(options) {
  const id = options?.id
  return typeof id === 'string' && id.trim() ? id : null
}

/**
 * Whether an explicit id was built from a slug as given rather than as
 * written: the slug `toSlug` changed (a trailing space, a leading `-`, a
 * capital), and the id ends in the unchanged one. The id is kept as written,
 * because a `{{link}}` built from the same data has to keep finding it, so
 * this only says that the two disagree, as the audit's `id-slug-mismatch`
 * (diploma-msc, 2026-11-05: seven Orchard slugs). An id that merely differs
 * from the slug says nothing: `id: 'home'` on `index` is a choice.
 * @param {string|null} id the explicit id, or `null` for a default one
 * @param {unknown} given `options.slug` as the page or its controller gave it
 * @param {string} written the slug the page was written under
 * @returns {string|null} the finding's detail, or `null`
 */
export function idSlugMismatch(id, given, written) {
  if (!id || typeof given !== 'string' || given === written) return null
  if (id !== given && !id.endsWith(`/${given}`)) return null
  return `id '${id}' ends in the slug as given; the page was written as '${written}'`
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {ReturnType<typeof pageOrigin>} [origin]
 * @param {string|null} [idPrefix] given only by `prepareMultiplePages`: what
 * this fan-out's items prefix their default ids with, in place of the view
 * route. Its presence is also what tells a fan-out item from a `.page()` page.
 * @param {string} [directory]
 * @param {number[]} [order] `[registration, item]`: the order the page was
 * registered in, the position the entry takes in the stack whenever its model
 * resolved. A learning package lists its pages by it (`lib/packages.js`).
 */
export function preparePage(
  state,
  options,
  origin,
  idPrefix,
  directory = process.cwd(),
  order = [0, 0],
) {
  const kissPage = new KissPage(options.view, {
    hbs: state.site.handlebars,
    logger: state.site.logger,
    graph: state.render.graph,
    outputs: state.assets.outputs,
    // A staged build's paths as the report writes them, in what a page throws.
    reportedText: (text) =>
      state.staging.stagingDir
        ? unstageText(text, state.staging.stagingDir, state.staging.buildTarget)
        : text,
    directory,
  })
  kissPage.options = options
  kissPage.buildDir = writeRoot(state)
  kissPage.pagesDir =
    state.site.config.folders.pages &&
    path.resolve(directory, state.site.config.folders.pages)
  kissPage.path = options.path
  kissPage.slug = options.slug
  if (options.ext) kissPage.ext = options.ext
  kissPage.debug = state.site.config.verbose
  kissPage.isDev = state.site.config.dev
  kissPage.livereloadPort = state.site.config.livereloadPort
  // From the page's own config, not the instance's: `options.config` is the
  // resolved config for this page (the global one with the page's overrides
  // merged over it, above), and the output path is exactly the kind of thing
  // a single page needs to differ on. A site that is extensionLess
  // everywhere still owes its host one literal `404.html` — Netlify and
  // Cloudflare Pages look for that filename and do not fall back to
  // `404/index.html`. Reading the instance's value here accepted such an
  // override and silently ignored it. The `??` keeps every other caller
  // unchanged, including the internal paths that prepare a page without
  // going through `page()`'s merge.
  kissPage.extLess =
    options.config?.extensionLess ?? state.site.config.extensionLess
  // From the page's own config for the same reason: one page may opt out of
  // its Markdown copy (`config: { markdownCopies: false }`), and that value
  // arrives as the page wrote it, so it is resolved here rather than trusted.
  // A page's block is merged over the site's, not over the defaults: a page
  // saying `{ write: true }` keeps the site's `selector`, the way every
  // per-page key overrides only what it names. `page()`'s own merge is one
  // level deep, so without this the page's object replaced the site's whole.
  const site = state.site.config.markdownCopies
  const own = options.config?.markdownCopies
  const copies = resolveMarkdownCopies(
    own && typeof own === 'object' && !Array.isArray(own) && own !== site
      ? { ...site, ...own }
      : (own ?? site),
  )
  kissPage.markdownCopy = copies.write
    ? { selector: copies.selector, withLlms: copies.write === 'llms' }
    : null
  kissPage.llmsRequested = () => state.registry.requests.llms != null

  const preparedPage = kissPage.prepare()
  const buildTo = preparedPage.buildTo
  // `true`, `false` or not said. Anything else (`0`, `''`, `null`, a CMS
  // string) used to skip the render while the page kept its id, so `{{link}}`
  // resolved to a file that was never written and the build passed. Checked
  // first, because the output-path and id claims below read it as `!== false`.
  if (options.generate !== undefined && typeof options.generate !== 'boolean') {
    const error = new Error(
      `generate must be true or false, got ${JSON.stringify(options.generate)} (${preparedPage.view})`,
    )
    state.site.logger.error(error.message)
    state.failures.list.push({
      view: preparedPage.view,
      buildTo,
      error,
    })
    return null
  }
  // A page that will not be written claims no output path: it neither fails
  // a real page registered after it nor fails itself when one came first.
  const writes = (page) => page.options.generate !== false
  const outputPath = preparedPage.outputPath
  const claimed = state.build.stack.some(
    (entry) => entry.page.outputPath === outputPath && writes(entry.page),
  )
  if (claimed && writes(preparedPage)) {
    state.site.logger.error('Page already processed', buildTo)
    // A build failure, not a skip: two pages claiming one output path means
    // one of them is missing from a build that would otherwise succeed.
    state.failures.list.push({
      view: preparedPage.view,
      buildTo,
      error: new Error(`Page already processed: ${buildTo}`),
    })
    return null
  }
  // A canonical elsewhere is an absolute URL or nothing. Checked here, once,
  // because four readers act on it — the `canonical` helper, the sitemap,
  // llms.txt and the feed — and a relative or empty value would silently
  // withdraw the page from three of them while the fourth rendered junk.
  if (options.canonical != null && !isAbsoluteHttpUrl(options.canonical)) {
    const error = new Error(
      `canonical must be an absolute http(s) URL, got '${options.canonical}' (${preparedPage.view})`,
    )
    state.site.logger.error(error.message)
    state.failures.list.push({
      view: preparedPage.view,
      buildTo,
      error,
    })
    return null
  }
  // The page options an extension owns (`lib/extensions.js`), checked once
  // here, where the page is known: learning packages' `package` id, which
  // names a zip and its manifest. The extension says what is wrong; the view
  // is added here.
  const optionProblem = pageOptionProblem(options)
  if (optionProblem !== null) {
    const error = new Error(`${optionProblem} (${preparedPage.view})`)
    state.site.logger.error(error.message)
    state.failures.list.push({
      view: preparedPage.view,
      buildTo,
      error,
    })
    return null
  }
  // Identity, computed here and nowhere else: this is the one point at which
  // both halves are known — the view route synchronously, and the page's
  // *normalised* slug only now, because `KissPage`'s setter has just run it
  // through `toSlug`. An id built from `options.slug` would not match the
  // `{{link "<view>" slug=…}}` sugar, which slugs its argument the same way.
  // A page that will not be written claims no id at all: it cannot be linked,
  // and it must not take an id off a page that can — the same exemption the
  // duplicate-output-path check above makes for it.
  const explicitId = writes(preparedPage) ? explicitIdOf(options) : null
  let id = explicitId
  // `state.site.config.ids`, never `options.config.ids`: the convention is the
  // site's, and a page that could choose its own would split one namespace
  // into two (the path-ids plan, amendment 6).
  if (!id && writes(preparedPage) && state.site.config.ids === 'path')
    id = INVENTED_SLUG.has(options)
      ? null
      : defaultIdForPath(preparedPage.pageURL())
  else if (!id && writes(preparedPage))
    id =
      idPrefix === undefined
        ? defaultIdForView(preparedPage.view)
        : idPrefix
          ? `${idPrefix}/${preparedPage.slug}`
          : null
  if (explicitId) {
    // Two pages claiming one id is two pages claiming one identity: recorded
    // exactly like two pages claiming one output path, because a `{{link}}`
    // to it could only ever mean one of them. Two *default* ids do not fail —
    // see `idIndexFor()`, which withdraws them instead.
    const owner = state.build.stack.find(
      (other) => other.explicit && other.id === explicitId,
    )
    if (owner) {
      state.site.logger.error('Page id already claimed', explicitId)
      state.failures.list.push({
        view: preparedPage.view,
        buildTo,
        error: new Error(`Page id already claimed: ${explicitId}`),
      })
      return null
    }
  }
  const entry = {
    view: preparedPage.view,
    buildTo,
    page: preparedPage,
    runCount: 0,
    // Identity and whether the author wrote it, on the stack entry rather
    // than on `options`: every own key of the options object reaches the
    // render context and (all but `config`) the dev-mode `.json` sibling, and
    // `explicit` is the engine's bookkeeping. The page *option* `id` stays on
    // `options` exactly as it was written.
    id,
    explicit: explicitId !== null,
    // How this page's model and controller were *written*, captured in
    // `page()` before the chain replaced `options.model` with the resolved
    // data. Read only by `buildAikb`; carried on the stack entry rather than
    // on `options`, because every own key of a registration reaches the render
    // context and (all but `config`) the dev-mode `.json` sibling.
    origin,
    // When the page was registered, on the entry for the same reason.
    order,
  }
  // Inserted at its registration position, not pushed: pages finish loading in
  // any order (a URL model, or a controller named by file and imported, lands
  // after a page registered later), and the report's pages, sitemap.xml,
  // llms.txt and the aikb record all read the stack. Equal orders keep their
  // arrival order.
  const at = state.build.stack.findIndex(
    (other) =>
      (other.order?.[0] ?? 0) > order[0] ||
      ((other.order?.[0] ?? 0) === order[0] &&
        (other.order?.[1] ?? 0) > order[1]),
  )
  if (at === -1) state.build.stack.push(entry)
  else state.build.stack.splice(at, 0, entry)
  // The stack has changed, so every default id resolved against it may have.
  state.build.idIndex = null
  return entry
}

// Identity resolved over the live stack. Explicit ids are unique by
// construction (a second claim failed the build above); a default id claimed
// twice is withdrawn from both pages rather than failing, so every site that
// builds today still builds — and an explicit id beats a default one, which
// is deterministic and fixable by naming one page.
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 */
export function idIndexFor(state) {
  if (state.build.idIndex) return state.build.idIndex
  /** @type {Map<string, any>} */
  const byId = new Map()
  /** @type {Map<string, any[]>} */
  const defaults = new Map()
  for (const entry of state.build.stack) {
    if (!entry.id) continue
    if (entry.explicit) byId.set(entry.id, entry)
    else {
      const seen = defaults.get(entry.id)
      if (seen) seen.push(entry)
      else defaults.set(entry.id, [entry])
    }
  }
  /** @type {Map<string, string[]>} */
  const withdrawn = new Map()
  for (const [id, entries] of defaults) {
    const owner = byId.get(id)
    if (!owner && entries.length === 1) {
      byId.set(id, entries[0])
      continue
    }
    const views = [
      ...(owner ? [owner.view] : []),
      ...entries.map((entry) => entry.view),
    ]
    withdrawn.set(id, views)
    // One line per id per build: the index is rebuilt on every registration,
    // and a fan-out would otherwise say the same thing once per item.
    if (!state.build.idNoticed.has(id)) {
      state.build.idNoticed.add(id)
      state.site.logger.notice(
        owner
          ? `Page id "${id}" is claimed by ${owner.view}, so the default id of ${entries
              .map((entry) => entry.view)
              .join(', ')} is withdrawn: set an explicit id to link to it`
          : `Two pages share the default id "${id}" (${views.join(', ')}): neither can be linked — set an explicit id on each`,
      )
    }
  }
  state.build.idIndex = { byId, withdrawn }
  return state.build.idIndex
}

// What `{{link}}` asks. Not public API: the helper is handed a bound function
// at registration (`lookupPage`), so nothing captures the stack array and a
// watch replay's new stack is seen the moment it is filled.
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 * @param {string} id
 * @returns {{ entry: any }|{ withdrawn: true, views: string[] }|null}
 */
export function lookupPage(state, id) {
  if (typeof id !== 'string' || !id) return null
  const { byId, withdrawn } = idIndexFor(state)
  const entry = byId.get(id)
  if (entry) return { entry }
  const views = withdrawn.get(id)
  if (views) return { withdrawn: true, views }
  return null
}

// The stack as the record describes it: a default id two pages arrived at is
// withdrawn, so it is `null` on the report and `none` on the site map. The
// map is read as the link autocomplete — an id on it that `{{link}}` refuses
// would be worse than no id at all.
/**
 * @param {Pick<BuildState, 'site'|'build'>} state
 */
export function stackForRecord(state) {
  const { withdrawn } = idIndexFor(state)
  if (withdrawn.size === 0) return state.build.stack
  return state.build.stack.map((entry) =>
    entry.id && !entry.explicit && withdrawn.has(entry.id)
      ? { ...entry, id: null }
      : entry,
  )
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {unknown} data
 * @param {boolean} [fresh]
 * @param {ReturnType<typeof pageOrigin>} [origin]
 * @param {string} [directory]
 * @param {number} [registration]
 * @param {import('./kiss.js').KissSchema} [schema] the registration's `schema`, checked against each item
 * @param {string[]} [files] a folder model's file per item, from the read that resolved it, for `schema` to name a failing item by
 */
export async function prepareMultiplePages(
  state,
  options,
  data,
  fresh = false,
  origin,
  directory = process.cwd(),
  registration = 0,
  schema = undefined,
  files = undefined,
) {
  let i = 1
  const slug = options.slug ? options.slug : options.view.replace('.hbs', '')
  // The registration's `id` is the *prefix* its items' default ids use, in
  // place of the view route — never an id the items claim. That is how two
  // fan-outs of one view into different folders (the same post view under
  // `/blog/` and `/archive/`) end up with distinct ids instead of colliding.
  const idPrefix = explicitIdOf(options) ?? defaultIdForView(options.view)
  // Under `ids: 'path'` an item's id is where it is written, so the prefix
  // has no work to do; a registration that gives one is told, once, rather
  // than having it dropped in silence. Once per whole-site replay too, since
  // a replay calls this again: accepted (the path-ids plan, amendment 8).
  if (state.site.config.ids === 'path' && explicitIdOf(options))
    state.site.logger.notice(
      `ids: 'path' gives each page of ${options.view} its own path as its id, so the registration's id "${explicitIdOf(options)}" is not used as a prefix`,
    )
  if (Array.isArray(data)) {
    for (const model of data) {
      // One bad item fails its own page and nothing else: the throw is caught
      // here rather than left to unwind the loop, which abandoned every later
      // item unregistered, unrendered and unreported — one failure entry
      // standing for the whole tail of the fan-out. Because nothing escapes
      // this loop, `page()`'s own catch never records a second entry for the
      // same item.
      try {
        // Each page gets its OWN options object. Sharing one across the loop
        // leaks anything derived from the first item into every later page —
        // `applyController`'s "title from model, unless already set" mapping is
        // the case that bit: item one set the title, and the guard then skipped
        // every item after it. `preparePage` also stores this object on the
        // KissPage, so a shared one would alias across the whole fan-out.
        // `config` is copied one level deeper for the same reason, through the
        // same redaction `registerPage` gave the registration's copy, so an item
        // never holds a header value whatever reached `options.config`.
        const item = {
          ...options,
          config: redactFetchHeaders(options.config ?? {}),
          slug: `${slug}-${i}`,
          model,
        }
        // `aliases` is promoted from the *record*, exactly where `slug` and
        // `model` are — and the registration's own is deleted rather than
        // inherited. An alias is one old URL for one page: broadcast over a
        // fan-out it would emit N rules with the same source and N different
        // targets, which is a redirect whose destination depends on stack
        // order and a `_redirects` file that is not byte-stable. Like every
        // other page option it reaches the render context and the dev-mode
        // `.json` sibling, which is accepted: a template may legitimately
        // want to say "formerly at …".
        delete item.aliases
        const aliases =
          model && typeof model === 'object' ? model.aliases : undefined
        if (aliases !== undefined) item.aliases = aliases
        // `id` is promoted from the record on the same rule, and the
        // registration's own is deleted rather than inherited: broadcast, the
        // first item would claim it and every later one would fail the build
        // as a duplicate claim. A record's own id wins outright over the
        // `<prefix>/<slug>` default. Only a string is an id — a record whose
        // `id` field is a database integer is data, not a claim on identity.
        delete item.id
        const recordId =
          model && typeof model === 'object' ? model.id : undefined
        if (typeof recordId === 'string' && recordId.trim()) item.id = recordId
        // So is `slug` (#90), on the same test; a controller's still wins.
        if (typeof model?.slug === 'string' && model.slug.trim())
          item.slug = model.slug
        // The record as its source holds it, before the controller: a
        // failure is this item's alone.
        if (schema !== undefined)
          await checkModel(schema, model, {
            model: options.model,
            view: options.view,
            item: i,
            files,
          })
        const pageOptions = await applyController(item, {
          controllersDir: state.site.config.folders.controllers,
          logger: state.site.logger,
          fresh,
        })
        // One row per fan-out item, all naming the one registration they
        // came from — the same shape the report gives a `.pages()` fan-out.
        preparePage(state, pageOptions, origin, idPrefix, directory, [
          registration,
          i,
        ])
      } catch (error) {
        // No output path exists yet, so the failure is named by view plus the
        // item's position — and its own slug where the model carries one, the
        // only handle the operator has on which record of N was malformed.
        const itemSlug =
          model && typeof model.slug === 'string' ? `: ${model.slug}` : ''
        const view = `${options.view} [item ${i}${itemSlug}]`
        // The cause too, as `registerPage`'s own catch logs it: without it a
        // failed item's reason reached only the report.
        state.site.logger.error(
          `Error preparing page ${view}: ${error?.message ?? error}`,
        )
        state.failures.list.push({ view, buildTo: null, error })
      }
      i++
    }
  } else {
    // A failure of the registration, not only a line: it built no page and
    // checked nothing, and the build reported ok (/code-review, 2026-12-05).
    const error = new Error(
      `.pages() needs a model that resolves to an array, and ${sourceOf(options.model)} gave ${kindOf(data)} (${options.view})`,
    )
    state.site.logger.error(error.message)
    state.failures.list.push({ view: options.view, buildTo: null, error })
  }
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * @param {PageOptions} options
 * @param {string} directory
 */
export function registerPage(state, options, directory) {
  if (!options.view) {
    // The options as the author wrote them, so a URL model still has its query
    // values and a page-level `config` its header values. They are logged the
    // way kiss shows them everywhere else, which still names the registration.
    const shown = { ...options }
    if (isUrlModel(shown.model)) shown.model = redactUrl(shown.model)
    if (shown.config) shown.config = redactFetchHeaders(shown.config)
    state.site.logger.error('No view specified', shown)
    return
  }
  // Snapshot what the caller passed, before any mutation below, so a watch
  // rebuild can replay this page from its original options. `registry.replaying` is
  // read synchronously here: the async chain below runs later, by which time
  // the flag has been reset, hence the captured `fresh`.
  if (!state.registry.replaying) {
    const registration = { ...options }
    if (state.registry.scanning) state.registry.scanned.add(registration)
    state.registry.registrations.push(registration)
    state.registry.directories.set(registration, directory)
  }
  const fresh = state.registry.replaying
  // Taken synchronously, before the chain below awaits a model: the order the
  // pages were registered in, which `preparePage` places the entry by (a slow
  // model resolves after a fast one registered later).
  const registration = state.registry.seq++

  // A `schema` checks the model and goes no further: the options are the
  // template's context and the dev `.json` sibling, so the page works on a
  // copy without it. The site's own object keeps it, and so does the
  // registration above, so a replay checks again. A page with no `schema`
  // takes the path it always did, the site's object changed in place.
  const schema = options.schema
  if (schema !== undefined) {
    options = { ...options }
    delete options.schema
  }

  // A per-page shallow copy of the global config, with any `config` the
  // caller passed layered on top as an override. Never the live object: a
  // controller mutating `options.config` would otherwise reach pages already
  // prepared, every later page and the sitemap. Nested values (`folders`)
  // are still shared by reference — nothing in the engine mutates them.
  // `fetch.headers` keeps its names and loses its values (an API token goes
  // there), the override's own included: this copy is the render context, and
  // `{{{stringify this}}}` or a controller's `{ site: options.config }` would
  // otherwise print it into the page. Fetching reads `state.site.config.fetch`.
  options.config = redactFetchHeaders({
    ...state.site.config,
    ...(options.config ?? {}),
  })

  // Auto map model if one isn't specified
  if (!options.model) {
    const matchingModel = options.view.replace(/\.hbs$/, '.json')
    if (fs.existsSync(`${state.site.config.folders.models}/${matchingModel}`)) {
      state.site.logger.debug('Found matching model: ', matchingModel)
      options.model = matchingModel
    }
  }

  // See if we can auto map controller if one isn't specified
  if (!options.controller) {
    const matchingController = options.view.replace(/\.hbs$/, '.js')
    if (
      fs.existsSync(
        `${state.site.config.folders.controllers}/${matchingController}`,
      )
    ) {
      state.site.logger.debug('Found matching controller: ', matchingController)
      options.controller = matchingController
    }
  }

  // How the model and the controller were written, captured here because the
  // chain below replaces `options.model` with the resolved data and resolves
  // `options.controller` to a function — a map built from the stack alone
  // would say `inline` for every page in the site. Read after the two
  // auto-mappings above, so a page that never named a model still records the
  // `<view>.json` the engine found for it.
  const origin = pageOrigin(options)

  // Capture the model's id before the chain runs: options.model is reassigned
  // to the resolved data inside .then, so reading it in .catch would report
  // `undefined` for any failure that happens after the model resolves.
  const modelId = typeof options.model === 'string' ? options.model : undefined

  // Detect all the different types of model options and process appropriately.
  // The whole chain (model -> controller -> prepared page) is tracked, and it
  // never rejects: failures resolve to { id, data: null, error }.
  //
  // ONE `try` runs from the model to the prepared page, and its one `catch` is
  // the one place a failure is recorded. A model that cannot be resolved is a
  // build failure exactly like a controller that throws: the page was asked
  // for and is not built, so the build must say so rather than report success
  // without it. The model used to reject outside the `try` and be logged and
  // skipped; moving it in, rather than adding a second push to an outer
  // `.catch`, is what makes a double count impossible by construction: with a
  // catch per stage, a controller failure pushed by the inner one and
  // rethrown would be pushed again by the outer one.
  const chain = (async () => {
    try {
      // Before the first await, so a bad `schema` is recorded by the catch
      // below as the registration is made: once, for a `.pages()` fan-out too.
      if (schema !== undefined) {
        const problem = schemaProblem(schema, options)
        if (problem !== null) throw new Error(problem)
      }
      // A folder's `files` stay here, for `schema` to name a record by: the
      // response is the registration's result, which `complete()` returns.
      const { files, ...response } = await resolveModel(options.model, {
        modelsDir: state.site.config.folders.models,
        logger: state.site.logger,
        fetchConfig: state.site.config.fetch,
      })
      if (options.dynamic) {
        await prepareMultiplePages(
          state,
          options,
          response.data,
          fresh,
          origin,
          directory,
          registration,
          schema,
          files,
        )
        return response
      }
      // The model as one value, as its source holds it, before the
      // controller.
      if (schema !== undefined)
        await checkModel(schema, response.data, {
          model: options.model,
          view: options.view,
          files,
        })
      options.model = response.data
      options = await applyController(options, {
        controllersDir: state.site.config.folders.controllers,
        logger: state.site.logger,
        fresh,
      })

      if (!options.slug) {
        if (options.view.endsWith('.hbs')) {
          options.slug = utils.toSlug(
            options.view
              .substring(options.view.lastIndexOf('/') + 1, options.view.length)
              .replace('.hbs', ''),
          )
        } else {
          options.slug = 'snippet-' + Math.floor(Math.random() * 1000000000)
          // A slug nobody chose is no identity: it changes on every
          // build and replay, so the page claims no default id from it.
          INVENTED_SLUG.add(options)
          state.site.logger.error(
            'A string view had been provided without an accompanying slug',
          )
          state.site.logger.info(`generating random slug: ${options.slug}`)
        }
      }

      if (!options.path) {
        // Only a `.hbs` view is a filename with a folder in it, same
        // guard as the slug fallback above: an inline template's own
        // markup (any closing tag) would otherwise become the folder.
        options.path = options.view.endsWith('.hbs')
          ? options.view.substring(0, options.view.lastIndexOf('/'))
          : ''
      }

      preparePage(state, options, origin, undefined, directory, [
        registration,
        0,
      ])
      return response
    } catch (error) {
      // The model, the controller, slug and path derivation, `preparePage`:
      // any of them failing means the page cannot be built as asked, so it is
      // a build failure, not a skip. A `.pages()` fan-out item that fails is
      // recorded by `prepareMultiplePages` and never reaches here.
      state.failures.list.push({
        view: options.view,
        buildTo: null,
        error,
      })
      state.site.logger.error(error?.message || error)
      // The stack and its cause's, for anyone who asks for it (`debug`); the
      // message above is the whole diagnostic, the cause's message in it.
      if (error?.stack) state.site.logger.debug(inspect(error, { depth: 4 }))
      return { id: modelId, data: null, error }
    }
  })()
  state.build.promises.push(chain)
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'>} state
 * Queues every `.hbs` under `config.folders.pages` not already registered by
 * `view`, with default options. Repeated on every whole-site watch rebuild,
 * so page files added or deleted mid-session are picked up.
 *
 */
export function scanPages(state) {
  const pagesRoot = utils.posixPath(state.site.config.folders.pages)
  const pages = utils.globFiles(pagesRoot, '**/*.hbs')
  // Remembered so a watch rebuild can scan again and pick up new page files.
  state.registry.scanRequested = true
  // Read synchronously by registerPage() as it registers, same as `registry.replaying`.
  state.registry.scanning = true
  try {
    pages.forEach((pagePath) => {
      // A plain slice, not a RegExp: the folder is a path, and an unescaped
      // one built into a pattern matches the wrong thing (`.` in `./src`).
      const view = pagePath.startsWith(`${pagesRoot}/`)
        ? pagePath.slice(pagesRoot.length + 1)
        : pagePath

      // Against the registrations, not the stack: `page()` records a
      // registration synchronously but only queues the page, so `build.stack` is
      // still empty during a `.page(…).scan()` chain and at replay time —
      // scanning either of those against it registered the same view twice.
      const alreadyRegistered = state.registry.registrations.some(
        (registration) => registration.view === view,
      )

      if (!alreadyRegistered) {
        state.site.logger.info(`Auto added:`, view)
        const options = {
          view: view,
        }
        registerPage(state, options, process.cwd())
      }
    })
  } finally {
    state.registry.scanning = false
  }
}

/**
 * @param {Pick<BuildState, 'site'|'staging'|'assets'|'build'>} state
 * Logs the queued-promise and prepared-page counts, and — with
 * `verbose: true` — writes `debug.json` into the build folder: each page's
 * view, output path, run count and options, the options without `config`.
 *
 */
export function logViewStats(state) {
  if (state.site.verbose) {
    // Serialise a projection: a stack entry's `page` carries the Handlebars
    // environment (which has an internal cycle) and the logger, so dumping
    // `state.build.stack` directly throws "Converting circular structure to JSON".
    // The options go without `config`, as the dev `.json` sibling's do: this
    // file is not gated on dev, so it can be deployed with the site.
    const projection = state.build.stack.map(
      ({ view, buildTo, runCount, page }) => ({
        view,
        buildTo,
        runCount,
        options: withoutConfig(page.options),
      }),
    )
    // Recorded as the write is started, not when it lands: the write is not
    // awaited, and the audit decides `debug-dump` from this flag rather
    // than racing it to the disk.
    state.build.debugWritten = true
    fs.outputJson(
      `${writeRoot(state)}/debug.json`,
      projection,
      { spaces: 2 },
      (err) => {
        if (err) state.site.logger.plain(err)
        else
          state.assets.outputs.claim(
            `${writeRoot(state)}/debug.json`,
            'debug statistics',
          )
      },
    )
  }

  state.site.logger.plain({
    promise: state.build.promises.length,
    stack: state.build.stack.length,
  })
}
