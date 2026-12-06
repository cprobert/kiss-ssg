import fs from 'fs-extra'
import path from 'node:path'
import { createHash } from 'node:crypto'
// html-minifier-terser costs ~155ms to load (it pulls in terser and a CSS
// parser) and `lib/kiss.js` imports this module eagerly for the `KissPage`
// class, so as a static import the cost landed on every process that touched
// Kiss — including ones that render nothing. It is loaded on demand instead.
//
// A production build cannot avoid it, though: every page is minified. Paid at
// the first render it sits squarely on the critical path, serial with the
// work, and showed up as ~+95ms in the `build` phase of a 50-page site. So
// `Kiss` calls `preloadMinifier()` from its constructor when it is not in dev
// mode, and the load overlaps folder setup, asset copying, partial registration
// and model resolution instead. Dev never minifies and never pays it.
//
// The *promise* is cached, not the resolved function: every page's render
// starts concurrently, and caching the result would have each of them call
// `import()` before the first had resolved. Node dedupes the load, so that was
// harmless, but one shared promise is the honest shape.
// https://www.npmjs.com/package/html-minifier-terser
/** @type {Promise<Function>|null} */
let minifierLoad = null
export const loadMinifier = () =>
  (minifierLoad ??= import('html-minifier-terser').then((m) => m.minify))

/**
 * Starts loading the HTML minifier without waiting for it, so its import cost
 * overlaps the work between construction and the first render. A load failure
 * is swallowed here and resurfaces from `loadMinifier()` at the render that
 * needs it, where it is reported against a page.
 */
export const preloadMinifier = () => {
  loadMinifier().catch(() => {})
}

/**
 * The page minified, or as rendered when the minifier cannot parse it:
 * markup every browser renders (a stray quoted token in a tag, a tag begun
 * inside another tag's attributes) is no reason to fail the page (#109). The minifier's message quotes
 * the rest of the document from the tag it stopped on, so `warn` gets its
 * first line, cut short. Any throw from the minify call is caught here; the
 * load is awaited before it, so a minifier that failed to load still fails
 * the page.
 *
 * @param {Function} minify
 * @param {string} html
 * @param {(message: string) => void} warn
 * @returns {Promise<string>}
 */
async function minifyOrKeep(minify, html, warn) {
  try {
    return await minify(html, {
      collapseWhitespace: true,
      conservativeCollapse: false,
      removeComments: true,
      removeEmptyAttributes: true,
      minifyCSS: true,
      minifyJS: true,
    })
  } catch (error) {
    const line = String(error?.message ?? error).split('\n')[0]
    warn(line.length > 100 ? `${line.slice(0, 100)}…` : line)
    return html
  }
}
import { toSlug, toTitleCase, sanitizePath } from './utils.js'
import { extractReferences } from './links.js'
import { outputFacts, pageCheckProblem, wantedPageFacts } from './extensions.js'
import { extractIntegrity } from './integrity.js'
import { markdownCopyPath, toMarkdown } from './markdown-copy.js'
import { createLogger } from './logger.js'
import { DEFAULT_CONFIG } from './config.js'

// Compiled templates, keyed per Handlebars environment.
//
// `_getTemplate` runs on every render, and used to read and compile the view
// each time. A one-shot `scan` build hides that — one page, one view, one
// compile — but a fan-out does not: `.pages({ view: 'item.hbs', model: 'items' })`
// renders N pages from ONE template and was compiling it N times. On a real
// site (diploma-msc) 111 course pages share four `catalogs/*.hbs` views, so
// each was compiled ~28 times. Handlebars compilation is 44% of a 500-page
// build in the CPU profile, and it is the compiler, not the renderer.
//
// A WeakMap on the environment, not a plain module-level Map, because
// `hbs.compile` closes over the environment it was called on: its helpers and
// partials are resolved against that instance. Two Kiss instances in one
// process have two environments, and a template compiled on one must never be
// handed to the other. Keying on the env also lets the cache die with it.
//
// An entry is validated by *content*, not mtime: the view is read on every
// render and compiled only when its text differs from the text last compiled.
// Reading a template costs ~0.03ms; compiling it costs milliseconds, and the
// compile is the whole saving. An mtime check was cheaper still but depended on
// the filesystem's timestamp granularity — exFAT and some network and WSL2
// mounts round to a second or two, and two saves inside one tick after a render
// would have served the stale template until the next save. Comparing the text
// has no such dependency and needs no `stat`.
const templateCache = new WeakMap()

/**
 * A page's options as the two debug files write them — the dev-mode `.json`
 * sibling and `viewStats()`'s `debug.json`: every own key but `config`. Both
 * files land in the build folder, which is served and can be deployed, and
 * `config` is the site's whole resolved config, which is not what these dumps
 * are for. It drops that one key by name and nothing else: a controller that
 * copies the config under another name (`{ ...options, site: options.config }`)
 * gets it into both files. What keeps the API token out of that copy, and out
 * of the page itself, is the redaction at the source — each page's
 * `options.config` already carries `fetch.headers` with every value
 * `'[redacted]'` (`redactFetchHeaders`, where `lib/page-registry.js` makes the
 * copy); this is the second line of defence. A shallow copy, so
 * `options.config` itself is untouched for the templates and controllers that
 * read it.
 * @param {Record<string, any>} options a page's options
 * @returns {Record<string, any>} the same keys without `config`
 */
export function withoutConfig(options) {
  const rest = { ...options }
  delete rest.config
  return rest
}

/**
 * What the link scan, the audit, the extensions' page facts and the integrity
 * check read from a page's written bytes, in one pass at the write. Both write
 * sites call it (`generate()` and `replaceInOutput()`), so a purge rewrite
 * cannot leave one fact stale. `links` and `audit` come from the string as
 * rendered. `facts` and `integrity` replace a read of the file, so they
 * come from what such a read gives back: the UTF-8 round trip, which turns a
 * lone surrogate into U+FFFD as the write does.
 *
 * @param {string} html the bytes written, as a string
 * @param {string} outputPath where they were written
 * @param {{ facts: import('./extensions.js').PageFact[], integrity: boolean }} wants
 *   `facts`: the extension facts this page needs (learning packages'
 *   `references` for a member page); `integrity`: the build checks integrity (not dev)
 * @returns {{ links: string[], audit: import('./audit.js').PageFacts, facts: Record<string, unknown>|null, integrity: { ref: string, integrity: string }[]|null }}
 */
export function describeOutput(html, outputPath, wants) {
  const isHtml = /\.html?$/i.test(outputPath)
  const read =
    isHtml && (wants.facts.length > 0 || wants.integrity)
      ? Buffer.from(html, 'utf8').toString('utf8')
      : null
  return {
    links: extractReferences(html),
    // The output path decides first whether these bytes are a page at all:
    // an `ext: 'json'` page is data whatever it happens to hold.
    // The audit extension's read (`outputFacts`), through the registry.
    audit: outputFacts(html, outputPath),
    facts:
      read !== null && wants.facts.length > 0
        ? Object.fromEntries(
            wants.facts.map((fact) => [fact.name, fact.extract(read)]),
          )
        : null,
    integrity: read !== null && wants.integrity ? extractIntegrity(read) : null,
  }
}

export class KissPage {
  /** @private @type {string} */
  _directory
  /** @private @type {string|null} */
  _outputPath = null
  /** @private @type {string} */
  _buildDir = './public'
  _path = ''
  _slug = 'index'
  _ext = 'html'
  _extLess = false
  _buildTo = ''
  _dev = false

  _debug = false
  view = null
  options = {}

  // sha1 of the bytes this page last wrote — the identity of the output, not of
  // the inputs that produced it, so two builds whose templates and models were
  // rewritten into the same HTML compare equal. `null` until a write succeeds,
  // and `null` again after one that did not: a page that failed, or one with
  // `generate: false`, has no bytes on disk to name. `BuildPage.hash` carries
  // it, and `diffReports` (lib/check.js) is what reads it back.
  /** @type {string|null} */
  hash = null

  // Every reference the bytes this page last wrote ask a browser to fetch, as
  // written — the raw `href`/`src`/`srcset`/`action` values, deduplicated and
  // sorted. Extracted here rather than by reading the file back, because under
  // `kiss-ssg check` the folder is gone before anything could read it; a few
  // hundred bytes a page, never the HTML itself. `null` exactly when `hash` is:
  // no bytes on disk, nothing to have referenced. `lib/links.js` resolves them.
  /** @type {string[]|null} */
  links = null

  // What the same bytes say about the page's launch-readiness — title,
  // description, og:image, canonical, favicon link, images with no alt, the
  // heading outline — extracted beside `links` and for the same reason: under
  // `kiss-ssg check` the folder is gone before anything could read it back.
  // `null` exactly when `hash` is. `lib/audit.js` decides the findings.
  /** @type {import('./audit.js').PageFacts|null} */
  audit = null

  // What the extensions read from this page's written bytes, by fact name
  // (`lib/extensions.js`): learning packages' `references`, what the packager
  // walks, so it need not read the file back. Only for a page written as
  // `.html` or `.htm` that some extension wants a fact from (a package member,
  // outside dev): `null` when `hash` is, when no extension wants one, and for
  // any other extension of file, which the packager reads itself.
  /** @type {Record<string, any>|null} */
  facts = null

  // Each `<script src>` and `<link href>` with an `integrity` attribute, for
  // the settle's integrity check (`lib/integrity.js`'s `extractIntegrity`).
  // `null` when `hash` is, in dev, and for an output that is not `.html` or
  // `.htm`: the pages that check never reads.
  /** @type {{ ref: string, integrity: string }[]|null} */
  integrity = null

  // Whether this page writes a Markdown copy beside itself, and of which
  // element: the page's resolved `config.markdownCopies` when it is on, `null`
  // when it is off; `withLlms` when it is written only if the build calls
  // `.llms()` (the default). Set by the page registry; a page made without one
  // (the unit tests, an internal caller) writes no copy.
  /** @type {{ selector: string, withLlms?: boolean }|null} */
  markdownCopy = null

  // Whether the build has called `.llms()`: the page registry points it at
  // the instance. A page made without one has no `.llms()` to follow.
  /** @type {() => boolean} */
  llmsRequested = () => false

  // The copy this page last wrote, in `buildTo`'s spelling — `null` exactly
  // when `hash` is, and also when the page writes no copy. What the report
  // carries; `markdownTo` is the promise, this is the fact.
  /** @type {string|null} */
  markdown = null

  // defaults
  get buildDir() {
    return this._buildDir
  }
  set buildDir(value) {
    this._buildDir = value
    this._outputPath = null
  }
  pagesDir = './src/pages'
  // Annotated, or the frozen default narrows the field to the literal 35729
  // and any real port assigned from config fails to typecheck.
  /** @type {number} */
  livereloadPort = DEFAULT_CONFIG.livereloadPort

  /**
   * @param {string} view a `.hbs` filename under `pagesDir`, or inline template
   *   source
   * @param {{ hbs?: any, logger?: any, directory?: string, graph?: import('./dependency-graph.js').DependencyGraph, outputs?: import('./output-registry.js').OutputRegistry, reportedText?: (text: string) => string }} [deps]
   * `reportedText` writes a staged build's paths as the report does (the
   * identity when the build is not staged), for the messages this page throws
   */
  constructor(
    view,
    {
      hbs,
      logger,
      graph,
      outputs,
      reportedText = (text) => text,
      directory = process.cwd(),
    } = {},
  ) {
    this._reportedText = reportedText
    this._directory = directory
    this.view = view
    this.hbs = hbs
    this.logger = logger || createLogger()
    this.graph = graph
    this.outputs = outputs
  }

  set path(path) {
    if (path) {
      this._path = sanitizePath(path)
      this._outputPath = null
    }
  }

  get slug() {
    return this._slug
  }

  set slug(slug) {
    if (slug) {
      this._slug = toSlug(slug)
      this._outputPath = null
    }
  }

  set ext(extension) {
    if (extension) {
      // Slugified like `path` and `slug`: an unsanitised extension carries
      // `/` and `..` straight into `buildTo` and writes outside the build dir.
      this._ext = toSlug(extension.replace(/^\./, ''))
      this._outputPath = null
    }
  }

  set extLess(val) {
    this._extLess = !!val
    this._outputPath = null
  }

  get buildTo() {
    return `${this.buildDir}/${this.pageURL()}`
  }

  // Where this page's Markdown copy will be, in `buildTo`'s spelling, or `null`
  // when it will write none: copies off, a page that is not HTML, or one that
  // is not written at all. Decided from the page's settings rather than from a
  // write, because `.llms()` links to it before any page has rendered.
  // A copy that follows `.llms()` is decided here too, by asking whether the
  // build has called it: rendering runs after the build script's chain, so a
  // call anywhere in it is seen, and the write and `llms.txt` read this one
  // answer, never a copy written but not linked or linked but not written.
  /** @returns {string|null} */
  get markdownTo() {
    if (!this.markdownCopy || this.options?.generate === false) return null
    if (this.markdownCopy.withLlms && !this.llmsRequested()) return null
    return markdownCopyPath(this.buildTo)
  }

  // Filesystem identity is anchored to this registration; buildTo retains
  // the configured spelling for reports and templates.
  get outputPath() {
    return (this._outputPath ??= path.resolve(this._directory, this.buildTo))
  }

  // Inline bodies must not become diagnostic identity in a saved report.
  get outputOwner() {
    return this.view.endsWith('.hbs')
      ? `page: ${this.view}`
      : `page: <inline ${createHash('sha1').update(this.view).digest('hex').slice(0, 12)}>`
  }

  pageURL() {
    // Fake extension less pages
    let pagePath
    if (this._extLess && this.slug !== 'index') {
      pagePath = `${this._path}/${this.slug}/index.${this._ext}`
    } else {
      pagePath = `${this._path}/${this.slug}.${this._ext}`
    }
    if (pagePath.startsWith('/')) pagePath = pagePath.replace(/^\//, '')
    return pagePath
  }

  set isDev(dev) {
    this._dev = !!dev
  }
  set debug(dev) {
    this._debug = !!dev
  }

  prepare() {
    this.options = {
      ...{
        // From the page's own slug, read here rather than in the constructor:
        // the slug is set after construction, and a title computed there came
        // from the default `'index'` — every untitled page was "Index". Hyphens
        // become spaces, the rule `lib/llms.js` uses for the same fallback, so a
        // page's <title> and its llms.txt entry agree.
        title: toTitleCase(this._slug.replace(/-/g, ' ')),
        path: this._path,
        slug: this._slug,
        generate: true,
      },
      ...this.options,
    }
    return this
  }

  /**
   * Writes the Markdown copy of a page that has already been written but has
   * none, from the HTML on disk: the page rendered before the build called
   * `.llms()` (from a `generate()` callback, say), and `markdownTo` now names
   * a copy that `llms.txt` will link. The conversion and the claim are a
   * render's own. Does nothing for a page that is not written, has its copy
   * already, or should have none.
   *
   * @returns {Promise<void>}
   */
  async writeMarkdownCopy() {
    const markdownTo = this.markdownTo
    if (!markdownTo || !this.markdownCopy || !this.hash || this.markdown) return
    const written = path.resolve(this._directory, this.buildTo)
    const html = await fs.readFile(written, 'utf8')
    const markdown = await toMarkdown(html, this.markdownCopy)
    const target = path.resolve(this._directory, markdownTo)
    await fs.outputFile(target, markdown)
    this.outputs?.claim(target, this.outputOwner, 'page')
    this.markdown = markdownTo
  }

  /**
   * Rewrites one string in the bytes this page wrote, and re-derives what
   * describes those bytes (hash and `describeOutput`'s facts) from the new ones. The
   * settle's CSS purge (`lib/css-purge.js`) re-hashes a stylesheet after
   * every page linked the old name; this is how each page follows it.
   *
   * @param {string} from the exact string to replace, a build-relative output
   * @param {string} to its replacement
   * @returns {Promise<boolean>} whether the page held `from` and was rewritten
   */
  async replaceInOutput(from, to) {
    if (!this.hash) return false
    const html = await fs.readFile(this.outputPath, 'utf8')
    if (!html.includes(from)) return false
    const next = html.split(from).join(to)
    await fs.outputFile(this.outputPath, next)
    this.hash = createHash('sha1').update(next).digest('hex')
    Object.assign(this, describeOutput(next, this.outputPath, this._wants()))
    return true
  }

  /**
   * What `describeOutput` is asked for, the same at both write sites.
   * @private
   */
  _wants() {
    return {
      // Neither the packager nor the integrity check runs in dev.
      facts: wantedPageFacts({ dev: this._dev, options: this.options }),
      integrity: !this._dev,
    }
  }

  async generate() {
    const template = this._getTemplate(this.view)
    // `!== false`, the test every other reader of `generate` uses: a page left
    // `undefined` by a spread is written, and any other value has already
    // failed at registration (lib/page-registry.js).
    if (template && this.options.generate !== false) {
      // Cleared before the attempt, not after a failure: every path out of the
      // try rethrows, so the one place that can promise "no hash unless these
      // exact bytes are on disk" is here, before anything is written.
      this.hash = null
      this.links = null
      this.audit = null
      this.facts = null
      this.integrity = null
      this.markdown = null
      try {
        this.options.pageURL = this.pageURL()
        // The page's identity rides in Handlebars' data frame, which every
        // partial call inherits — nested, dynamic and layout alike — so the
        // recording partials (lib/partials.js) know who is rendering with no
        // shared state. Its old edges go first: a render is the whole truth
        // about what this page uses now.
        this.graph?.clearPage(this.buildTo)
        let output = template(this.options, {
          data: { kissPage: this.buildTo },
        })

        // The extensions' checks of the rendered bytes, before anything is
        // added to them (`pageCheckProblem`, `lib/extensions.js`): the consent
        // wiring today (`lib/consent-manager.js`). It fails the page, as a
        // broken `{{link}}` does, and warns in dev.
        if (/\.html?$/i.test(this.buildTo)) {
          const problem = pageCheckProblem(output)
          if (problem !== null) {
            const message = `${problem} (${this.view})`
            if (this._dev) this.logger.warn(message)
            else throw new Error(message)
          }
        }

        if (this._dev) {
          // The host is resolved in the browser, not baked in here: with
          // devHost '0.0.0.0' the page is opened from another device, whose
          // localhost is not the machine running the livereload server.
          const liveReload = `\n<script>(function () { var s = document.createElement('script'); s.src = 'http://' + (location.hostname || 'localhost') + ':${this.livereloadPort}/livereload.js?snipver=1'; document.body.appendChild(s) })()</script>`
          output = output.replace('</body>', liveReload + '\n</body>')
        }

        // Dev skips minification entirely rather than running it with every
        // option turned off. It used to do the latter, which still paid for
        // the parse — ~1.3ms a page, ~2.7ms with an inlined stylesheet — and,
        // since the minifier is now imported at first render, still paid the
        // ~155ms to load it. A dev build never ships, so the only thing the
        // pass was still doing (dropping comments) is worth less than the time
        // it costs; keeping them is arguably better for reading dev output.
        var minifiedHtml = this._dev
          ? output
          : await minifyOrKeep(await loadMinifier(), output, (message) =>
              // The output path names the page: every record of a `.pages()`
              // fan-out shares one view.
              this.logger.warn(
                `${this.buildTo} (${this.view}) is written unminified: the HTML minifier could not parse it (${message})`,
              ),
            )

        // Belt-and-braces behind the sanitised path/slug/ext setters: whatever
        // composed this URL, a page must never write outside the build folder.
        const resolvedBuildDir = path.resolve(this._directory, this.buildDir)
        // Revalidate at the write boundary too: the safety guard must not
        // trust a cached path if internal route fields were altered directly.
        const resolvedTarget = path.resolve(this._directory, this.buildTo)
        this._outputPath = resolvedTarget
        if (
          resolvedTarget !== resolvedBuildDir &&
          !resolvedTarget.startsWith(resolvedBuildDir + path.sep)
        ) {
          throw new Error(
            `Refusing to write outside the build folder: ${this.buildTo}`,
          )
        }

        // Converted before anything is written, so a page whose copy cannot
        // be made fails whole rather than shipping HTML that `llms.txt` points
        // past. From the bytes about to be written: in dev that includes the
        // live reload script, which the conversion drops with every script.
        const markdownTo = this.markdownTo
        const markdownTarget =
          markdownTo && path.resolve(this._directory, markdownTo)
        const markdown =
          markdownTo && this.markdownCopy
            ? await toMarkdown(minifiedHtml, this.markdownCopy)
            : null

        try {
          await fs.outputFile(resolvedTarget, minifiedHtml)
          this.outputs?.claim(resolvedTarget, this.outputOwner, 'page')
          if (markdownTarget && markdown !== null) {
            await fs.outputFile(markdownTarget, markdown)
            this.outputs?.claim(markdownTarget, this.outputOwner, 'page')
            this.markdown = markdownTo
          }
          // Hashed after the write, and hashing exactly what was written: a
          // hash recorded for bytes that never reached the disk would report a
          // page as unchanged when it is missing.
          this.hash = createHash('sha1').update(minifiedHtml).digest('hex')
          // Beside the hash, and for the same reason: both describe the bytes
          // that reached the disk, and neither may exist for bytes that did not.
          Object.assign(
            this,
            describeOutput(minifiedHtml, resolvedTarget, this._wants()),
          )
        } catch (err) {
          // Not logged here: `Error processing view` below owns the line, so
          // the context goes into the message it prints.
          throw new Error(
            this._reportedText(
              `Error creating ${this.buildTo}: ${err.message}`,
            ),
            { cause: err },
          )
        }

        // The dev-mode debug sibling is an artifact, not the build output —
        // a failure to write it is logged but must never fail the page. It is
        // served, so it carries the page's options without `config`.
        if (this.options && this._dev) {
          try {
            const options = withoutConfig(this.options)
            await fs.outputJson(
              // Only the trailing extension — `this._ext` can occur earlier in
              // the path too (e.g. a folder named `html`).
              resolvedTarget.replace(/\.[^.]+$/, '.json'),
              this.graph
                ? { ...options, partials: this.graph.usesOf(this.buildTo) }
                : options,
              { spaces: 2 },
            )
            this.outputs?.claim(
              resolvedTarget.replace(/\.[^.]+$/, '.json'),
              this.outputOwner,
              'page',
            )
          } catch (err) {
            this.logger.error(`Error creating ${this.buildTo}`)
            this.logger.error(err)
          }
        }
      } catch (error) {
        this.logger.error(`Error processing view ${this.view}`)
        this.logger.error(error.message)
        if (this._debug) this.logger.debug(error)
        // Rethrow so Kiss can collect the failure: a build that silently
        // resolves with a missing page is worse than a loud one.
        throw error
      }
    } else {
      this.logger.info('Skipping page generation: ', this.view)
    }
    return this.buildTo
  }

  _getTemplate(view) {
    const isFile = view.endsWith('.hbs')
    const viewPath = isFile ? `${this.pagesDir}/${view}` : null
    // An inline template is its own key (and its own content); a file is keyed
    // on its path and validated against the text read this time, so an edit
    // under `watch` recompiles whatever the filesystem says about its mtime.
    const key = isFile ? viewPath : view

    let viewText = view
    if (isFile) {
      try {
        viewText = fs.readFileSync(viewPath, 'utf8')
      } catch (error) {
        // A `.hbs` view is a filename, never an inline template: falling
        // through here would compile the filename itself as the page body.
        // Logged here, and only here: this runs before `generate()`'s try, so
        // `Error processing view` never sees it and this site is the owner.
        this.logger.error('Error reading view: ', viewPath)
        this.logger.error(error.message)
        throw new Error(`Error reading view: ${viewPath}`, { cause: error })
      }
    }

    let cached = templateCache.get(this.hbs)
    if (!cached) templateCache.set(this.hbs, (cached = new Map()))
    const hit = cached.get(key)
    if (hit && hit.source === viewText) return hit.template

    try {
      const template = this.hbs.compile(viewText)
      // Only a compile that succeeded is worth keeping: caching a null would
      // hide the error log from every later render of the same broken view.
      cached.set(key, { template, source: viewText })
      return template
    } catch (error) {
      this.logger.error('Error rendering view: ')
      this.logger.error(error.message)
    }
    return null
  }
}
