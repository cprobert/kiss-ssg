import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import http from 'node:http'
import net from 'node:net'
import { inspect } from 'node:util'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'

let site
afterEach(async () => {
  if (site) await site.cleanup()
  site = null
})

// A model that cannot be resolved used to be logged and skipped: the page was
// missing and the report said `ok: true`. It is a build failure now, named by
// its view like a failed controller, once per page, and the rest of the site
// still builds.
describe('a bad model', () => {
  const quiet = () => ({ ...silentLogger, error: vi.fn(), warn: vi.fn() })

  // `complete()`'s rejection, the failures naming `view`, and the report.
  const failedBuild = async (kiss) => {
    const err = await kiss.complete().then(
      () => null,
      (e) => e,
    )
    expect(err).toBeInstanceOf(AggregateError)
    expect(kiss.report().ok).toBe(false)
    return err
  }

  it('fails the build when its .json file is missing; the rest still builds', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/pages/broken.hbs': 'never',
      'src/models/index.json': { title: 'Home' },
    })
    const kiss = new Kiss({ folders: site.folders, logger: quiet() })
      .page({ view: 'index.hbs' })
      .page({ view: 'broken.hbs', model: 'missing.json' })
      .generate()
    const err = await failedBuild(kiss)
    expect(err.failures.map((f) => f.view)).toEqual(['broken.hbs'])
    expect(err.failures[0].error.message).toBe('Model not found: missing.json')
    expect(err.message).toBe('1 build failure: broken.hbs')
    expect(await site.exists('public/index.html')).toBe(true)
    expect(await site.exists('public/broken.html')).toBe(false)
  })

  it('fails the build when a .pages() model folder is missing', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/pages/item.hbs': '{{model.n}}',
    })
    const kiss = new Kiss({ folders: site.folders, logger: quiet() })
      .page({ view: 'index.hbs', model: {} })
      .pages({ view: 'item.hbs', model: 'items' })
      .generate()
    const err = await failedBuild(kiss)
    expect(err.failures.map((f) => f.view)).toEqual(['item.hbs'])
    expect(err.failures[0].error.message).toBe('Model folder not found: items')
    expect(kiss.report().failures).toHaveLength(1)
    expect(await site.exists('public/index.html')).toBe(true)
  })

  it('builds no pages, and says so, for a .pages() over an empty model folder (#110)', async () => {
    // A blog before its first post: the folder is there with no .json in it.
    site = await makeSite({
      'src/pages/index.hbs': '{{model.length}} posts',
      'src/pages/item.hbs': '{{model.n}}',
      'src/models/items/readme.txt': 'no json here',
    })
    const info = []
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...quiet(), info: (...a) => info.push(a.join(' ')) },
    })
      .page({ view: 'index.hbs', model: 'items' })
      .pages({ view: 'item.hbs', model: 'items' })
      .generate()
    await kiss.complete()
    expect(kiss.report().ok).toBe(true)
    // The listing page gets an empty list, as it would with no posts.
    expect(await site.read('public/index.html')).toBe('0 posts')
    expect(info).toContain(
      '.pages() over items has no records: no pages (item.hbs)',
    )
  })

  // The registry logs the whole error at `debug` (stack and cause): a path
  // that did not exist before, so it is held to the redaction every other
  // printed URL is.
  it.each([
    // Refused by the fetch policy before any connection: credentials in a URL.
    ['a credential and a query value', 'user:SECRETPW99@', 'token=TOKENVAL77'],
    // Refused by the network: nothing is listening.
    ['a query value', '', 'token=TOKENVAL77'],
  ])(
    'prints no part of %s from a URL model, at debug either',
    async (_l, userinfo, query) => {
      const port = await new Promise((resolve) => {
        const probe = net.createServer().listen(0, '127.0.0.1', () => {
          const { port: free } = probe.address()
          probe.close(() => resolve(free))
        })
      })
      site = await makeSite({
        'src/pages/index.hbs': 'ok',
        'src/pages/remote.hbs': '{{model.title}}',
      })
      const lines = []
      const record = (...args) => lines.push(args)
      const logger = {
        ...silentLogger,
        error: record,
        warn: record,
        notice: record,
        info: record,
        debug: record,
      }
      const kiss = new Kiss({ folders: site.folders, logger })
        .page({
          view: 'remote.hbs',
          model: `http://${userinfo}127.0.0.1:${port}/x?${query}`,
        })
        .generate()
      const err = await kiss.complete().catch((e) => e)

      const printed = inspect([lines, err.failures], { depth: Infinity })
      // The failure was printed (so the assertions below are not vacuous), at
      // `debug` as well as `error`: the stack and its cause both hold the text.
      expect(printed).toContain('Model fetch failed')
      expect(lines.filter((l) => String(l[0]).includes('    at ')).length).toBe(
        1,
      )
      expect(printed).not.toContain('SECRETPW99')
      expect(printed).not.toContain('TOKENVAL77')
    },
  )

  it('fails the build when a URL model answers 500, without printing its query', async () => {
    const TOKEN = 'QUERYSECRET42'
    const server = http.createServer((req, res) => {
      res.statusCode = 500
      res.setHeader('content-type', 'application/json')
      res.end('{"error":"down"}')
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${server.address().port}/entries?key=${TOKEN}`
    try {
      site = await makeSite({
        'src/pages/index.hbs': 'ok',
        'src/pages/remote.hbs': '{{model.title}}',
      })
      const logger = quiet()
      const kiss = new Kiss({ folders: site.folders, logger })
        .page({ view: 'index.hbs', model: {} })
        .page({ view: 'remote.hbs', model: url })
        .generate()
      const err = await failedBuild(kiss)
      expect(err.failures.map((f) => f.view)).toEqual(['remote.hbs'])
      expect(err.failures[0].error.message).toMatch(/^Model fetch failed: /)
      expect(err.failures[0].error.message).toMatch(/500/)
      const report = kiss.report()
      expect(report.failures).toHaveLength(1)
      expect(JSON.stringify(report)).not.toContain(TOKEN)
      expect(err.message).not.toContain(TOKEN)
      expect(inspect(err.failures, { depth: Infinity })).not.toContain(TOKEN)
      expect(
        inspect(logger.error.mock.calls, { depth: Infinity }),
      ).not.toContain(TOKEN)
      expect(await site.exists('public/index.html')).toBe(true)
      expect(await site.exists('public/remote.html')).toBe(false)
    } finally {
      await new Promise((r) => server.close(r))
    }
  })
})

// `folders.helpers` defaults to `./helpers`, which is cwd-relative — so these
// run from inside the temp site, the way a real build script does. That is
// also the only way to exercise the *defaulted* path at all: naming the folder
// in the config is what makes it explicit.
// Found by a clean-room conversion: an agent working only from the published
// docs built a site whose stylesheet never compiled, and every machine signal
// said the build was good. `kiss-build-check` tells an agent "ok:true and
// exit 0 is the only passing result", which makes that verdict load-bearing.
describe('a stylesheet that does not compile', () => {
  it('fails the build rather than shipping a site with no CSS', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<link href="{{asset "css/style.css"}}">',
      'src/assets/css/style.scss': 'body { color: red;',
    })
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, error: vi.fn(), warn: vi.fn() },
    })
      .scan()
      .generate()
    await expect(kiss.complete()).rejects.toThrow(/<sass: .*css\/style\.scss>/)
    expect(kiss.report().ok).toBe(false)
  })

  // One broken stylesheet must not take the others with it, the same rule a
  // failing page follows.
  it('still compiles the stylesheets that are fine', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/assets/css/broken.scss': 'body { color: red;',
      'src/assets/css/fine.scss': 'body { color: blue; }',
    })
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, error: vi.fn(), warn: vi.fn() },
    })
      .scan()
      .generate()
    await expect(kiss.complete()).rejects.toThrow()
    expect(await site.exists('public/css/fine.css')).toBe(true)
  })

  // Failure identity was the source-relative filename alone, so two asset
  // roots collided: a second `.copyAssets()` whose own `css/theme.scss`
  // compiles CLEARED the first root's failed `css/theme.scss`, and the build
  // reported success with the primary stylesheet missing.
  it("keeps two asset roots' failures apart", async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/assets/css/theme.scss': 'body { color: $undefined; }',
      'vendor/css/theme.scss': 'body { color: red; }',
    })
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, error: vi.fn(), warn: vi.fn() },
    })
    kiss.copyAssets(`${site.root}/vendor`, `${site.build}/vendor`)
    kiss.scan().generate()
    await expect(kiss.complete()).rejects.toThrow(/theme\.scss/)
    expect(kiss.report().ok).toBe(false)
  })

  // Cleanup only covered the files the latest compile returned, so deleting or
  // renaming a broken stylesheet left its failure recorded with nothing able
  // to clear it.
  it('clears a failure when the broken stylesheet is deleted', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/assets/css/broken.scss': 'body { color: $undefined; }',
    })
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, error: vi.fn(), warn: vi.fn() },
    })
      .scan()
      .generate()
    await expect(kiss.complete()).rejects.toThrow()

    await fs.remove(`${site.src}/assets/css/broken.scss`)
    kiss.copyAssets(site.folders.src + '/assets', site.build)
    await stateOf(kiss).build.assetQueue
    expect(
      kiss.report().failures.filter((f) => /^<sass:/.test(f.view)),
    ).toEqual([])
  })

  it('says nothing when every stylesheet compiles', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/assets/css/fine.scss': 'body { color: blue; }',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .scan()
      .generate()
    await expect(kiss.complete()).resolves.toBeDefined()
    expect(kiss.report().ok).toBe(true)
  })
})

describe('a root helpers/ folder that kiss does not own', () => {
  const inSite = async (root, fn) => {
    const cwd = process.cwd()
    process.chdir(root)
    try {
      return await fn()
    } finally {
      process.chdir(cwd)
    }
  }

  // The upgrade hazard: a site that had `helpers/` for its own utilities long
  // before `folders.helpers` existed must not lose its whole build to a folder
  // nobody pointed kiss at.
  it('warns and builds, because kiss guessed the folder', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'helpers/index.js': 'export const formatDate = (d) => String(d)',
    })
    const logger = { ...silentLogger, warn: vi.fn() }
    await inSite(site.root, async () => {
      const kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
      await expect(kiss.complete()).resolves.toBeDefined()
    })
    expect(await site.exists('public/index.html')).toBe(true)
    expect(
      logger.warn.mock.calls.some(([m]) => /folders\.helpers/.test(String(m))),
    ).toBe(true)
  })

  // The message called a helpers module a page — `1 page(s) failed to build:
  // .../helpers/index.js` — which sends the author to look at their pages.
  // Every pseudo-view on `failures.list` has the same problem: `<pipeline>`,
  // `<redirects>`, `<dev server>` are not pages either.
  it('names the failure as site helpers rather than as a page', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'helpers/index.js':
        "export function registerHelpers() { throw new Error('broken registrar') }",
    })
    const kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: silentLogger,
    })
      .scan()
      .generate()
    await expect(kiss.complete()).rejects.toThrow(
      /build failure.*<site helpers>/s,
    )
  })

  it('fails the build when the author named the folder', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'helpers/index.js': 'export const formatDate = (d) => String(d)',
    })
    const kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: silentLogger,
    })
      .scan()
      .generate()
    await expect(kiss.complete()).rejects.toThrow()
  })
})

describe('generate()', () => {
  it('invokes the callback only after the page files exist', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    let existedWhenCalled = null
    const kiss = new Kiss({ folders: site.folders }).scan().generate(() => {
      existedWhenCalled = fs.existsSync(`${site.build}/index.html`)
    })
    await kiss.complete()
    expect(existedWhenCalled).toBe(true)
  })

  it('complete() resolves after pages queued by a generate callback are written too', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'x',
      'src/pages/later.hbs': 'y',
    })
    const kiss = new Kiss({ folders: site.folders })
    kiss.page({ view: 'index.hbs' }).generate(function () {
      this.page({ view: 'later.hbs' }).generate()
    })
    await kiss.complete()
    expect(await site.exists('public/later.html')).toBe(true)
  })

  it('complete() resolves after sitemap.xml is written', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    const kiss = new Kiss({ folders: site.folders, siteUrl: 'https://e.com' })
      .scan()
      .generate()
      .sitemap()
    await kiss.complete()
    expect(await site.exists('public/sitemap.xml')).toBe(true)
  })
})

describe('complete()', () => {
  it('renders pages a generate callback scanned but never generated', async () => {
    // A callback that scans: those pages
    // land on the stack after the only generate() pass has iterated it.
    site = await makeSite({
      'src/pages/index.hbs': 'i',
      'src/pages/later.hbs': 'L',
      'src/pages/extra.hbs': 'E',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs' }).generate(function () {
      this.scan()
    })
    await kiss.complete()
    expect(await site.exists('public/later.html')).toBe(true)
    expect(await site.exists('public/extra.html')).toBe(true)
  })

  it('renders a page queued after the last generate(), however slow its model', async () => {
    // generate() snapshots build.promises, so before the fix whether this page was
    // rendered depended purely on how fast its model resolved.
    const server = http.createServer((req, res) => {
      setTimeout(() => {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ title: 'From API' }))
      }, 50)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${server.address().port}/model.json`
    try {
      site = await makeSite({
        'src/pages/index.hbs': 'i',
        'src/pages/later.hbs': 'L {{model.title}}',
      })
      const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      kiss.page({ view: 'index.hbs', model: { a: 1 } }).generate()
      kiss.page({ view: 'later.hbs', model: url })
      await kiss.complete()
      expect(await site.exists('public/later.html')).toBe(true)
    } finally {
      await new Promise((r) => server.close(r))
    }
  })

  it('waits for pages an async generate callback queues after an await', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'i',
      'src/pages/later.hbs': 'L',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs' }).generate(async function () {
      await new Promise((r) => setTimeout(r, 30))
      this.page({ view: 'later.hbs' }).generate()
    })
    await kiss.complete()
    expect(await site.exists('public/later.html')).toBe(true)
  })

  it('renders a page an async generate callback queued without generating it', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'i',
      'src/pages/later.hbs': 'L',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs' }).generate(async function () {
      await new Promise((r) => setTimeout(r, 30))
      this.page({ view: 'later.hbs' })
    })
    await kiss.complete()
    expect(await site.exists('public/later.html')).toBe(true)
  })

  it('does not deadlock when an async generate callback awaits complete()', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'i' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    let callbackDone = false
    kiss.page({ view: 'index.hbs' }).generate(async function () {
      await new Promise((r) => setTimeout(r, 30))
      await this.complete()
      callbackDone = true
    })
    await kiss.complete()
    expect(callbackDone).toBe(true)
  })

  it('a nested complete() that settles last does not leave later builds treated as nested', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'i',
      'src/pages/second.hbs': 's',
      'src/pages/later.hbs': 'L',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    let inner
    kiss.page({ view: 'index.hbs' }).generate(function () {
      // Held rather than awaited by the callback, so this complete() settles
      // after the outer one — the order that leaves a saved-and-restored flag
      // stuck, and every later complete() wrongly reading as nested.
      inner = this.complete()
    })
    await kiss.complete()
    await inner

    // A second build on the same instance: its async callback queues a page
    // after an await, which only a complete() that knows it is not nested
    // waits for.
    kiss.page({ view: 'second.hbs' }).generate(async function () {
      await new Promise((r) => setTimeout(r, 30))
      this.page({ view: 'later.hbs' })
    })
    await kiss.complete()
    expect(await site.exists('public/later.html')).toBe(true)
  })
})

describe('build failures', () => {
  it('complete() rejects when a page cannot be written; other pages still build', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'x',
      'src/pages/about.hbs': 'y',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    // A directory sitting where the output file must go makes the write fail.
    // Created after construction: cleanBuild empties the build dir in there.
    await fs.ensureDir(`${site.build}/index.html`)

    kiss.scan().generate()

    await expect(kiss.complete()).rejects.toThrow(
      /1 build failure: .*index\.html/,
    )
    expect(await site.exists('public/about.html')).toBe(true)

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught).toBeNull()
  })

  it('reports the failures once: a second complete() in the same build resolves', async () => {
    // Flipped by review finding A-01 (2026-09-05): this used to assert that
    // every later complete() re-rejects. The re-rejection had nothing attached
    // to it when it came from a complete() inside a generate callback, and it
    // took the process down after the consumer had already handled the first.
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    await fs.ensureDir(`${site.build}/index.html`)

    kiss.scan().generate()

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(1)
    expect(caught.failures[0].view).toBe('index.hbs')
    expect(caught.failures[0].error).toBeInstanceOf(Error)

    await expect(kiss.complete()).resolves.toBeInstanceOf(Array)
  })

  it('complete() rejects when a page fails to render; other pages still build', async () => {
    site = await makeSite({
      // An unknown block helper with an argument: Handlebars compiles it, then
      // throws `Missing helper: "nope"` at render time.
      'src/pages/broken.hbs': '{{#nope 1}}x{{/nope}}',
      'src/pages/good.hbs': 'fine',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .scan()
      .generate()

    await expect(kiss.complete()).rejects.toThrow(
      /1 build failure: .*broken\.html/,
    )
    expect(await site.exists('public/good.html')).toBe(true)
    expect(await site.exists('public/broken.html')).toBe(false)
  })

  it('complete() resolves normally when nothing failed', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .scan()
      .generate()
    await expect(kiss.complete()).resolves.toBeInstanceOf(Array)
  })
})

describe('callback failures', () => {
  it('complete() rejects when a generate callback throws', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'i',
      'src/pages/list.hbs': 'L',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs' }).generate(function () {
      throw new Error('boom in generate callback')
    })

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(1)
    expect(caught.failures[0].view).toBe('<generate callback>')
    expect(caught.failures[0].buildTo).toBeNull()
    expect(caught.failures[0].error.message).toBe('boom in generate callback')
  })

  it('complete() rejects when an async generate callback rejects', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'i' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs' }).generate(async function () {
      throw new Error('boom in async generate callback')
    })

    await expect(kiss.complete()).rejects.toThrow(/generate callback/)
  })

  it('complete() rejects when a sitemap callback throws, after sitemap.xml was written', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'i' })
    const kiss = new Kiss({
      folders: site.folders,
      siteUrl: 'https://e.com',
      logger: silentLogger,
    })
    kiss
      .page({ view: 'index.hbs' })
      .generate()
      .sitemap({}, () => {
        throw new Error('boom in sitemap callback')
      })

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(1)
    expect(caught.failures[0].view).toBe('<sitemap callback>')
    // The callback runs after the write, so the file is there regardless.
    expect(await site.exists('public/sitemap.xml')).toBe(true)
  })

  it('a complete() inside a generate callback leaves no unhandled rejection', async () => {
    // The pattern AIKB/kiss.md documents as safe, over a failing page: the
    // outer complete() reports, the inner one resolves. Before A-01 the inner
    // rejection had no handler of its own and killed the process.
    site = await makeSite({
      'src/pages/index.hbs': 'x',
      'src/pages/about.hbs': 'y',
    })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    await fs.ensureDir(`${site.build}/index.html`)

    const unhandled = []
    const spy = (err) => unhandled.push(err)
    process.on('unhandledRejection', spy)
    try {
      let inner = null
      kiss.scan().generate(function () {
        this.complete()
          .then(() => {
            inner = 'resolved'
          })
          .catch(() => {
            inner = 'rejected'
          })
      })
      let outer = null
      await kiss.complete().catch(() => {
        outer = 'rejected'
      })
      await new Promise((r) => setTimeout(r, 50))
      expect(outer).toBe('rejected')
      expect(inner).toBe('resolved')
      expect(unhandled).toHaveLength(0)
    } finally {
      process.off('unhandledRejection', spy)
    }
  })
})

describe('a bad controller', () => {
  it('complete() rejects when the controller file is missing', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .page({ view: 'index.hbs', controller: 'missing.js' })
      .generate()

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(1)
    expect(caught.failures[0].view).toBe('index.hbs')
    expect(caught.failures[0].error.message).toMatch(/missing\.js/)
    expect(await site.exists('public/index.html')).toBe(false)
  })

  it('complete() rejects when the controller throws', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .page({
        view: 'index.hbs',
        controller: () => {
          throw new Error('boom in controller')
        },
      })
      .generate()

    await expect(kiss.complete()).rejects.toThrow(/1 build failure: index\.hbs/)
  })
})

describe('a bad item in a pages() fan-out', () => {
  const items = (bad) => ({
    view: 'item.hbs',
    model: [
      { slug: 'item-1', title: 'One' },
      { slug: 'item-2', title: 'Two' },
      { slug: 'item-3', title: 'Three' },
      { slug: 'item-4', title: 'Four' },
    ],
    controller: ({ model }) => {
      if (bad.includes(model.slug)) throw new Error(`bad item: ${model.slug}`)
      return { slug: model.slug }
    },
  })

  it('fails that page only: the rest of the fan-out still builds', async () => {
    site = await makeSite({ 'src/pages/item.hbs': '{{model.title}}' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .pages(items(['item-2']))
      .generate()

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(1)
    expect(caught.failures[0].view).toMatch(/item\.hbs/)
    expect(caught.failures[0].view).toMatch(/item-2/)
    expect(caught.failures[0].error.message).toBe(
      'Error in controller for item.hbs: bad item: item-2',
    )
    expect(await site.exists('public/item-1.html')).toBe(true)
    expect(await site.exists('public/item-2.html')).toBe(false)
    expect(await site.exists('public/item-3.html')).toBe(true)
    expect(await site.exists('public/item-4.html')).toBe(true)
  })

  it('reports one failure per bad item', async () => {
    site = await makeSite({ 'src/pages/item.hbs': '{{model.title}}' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .pages(items(['item-2', 'item-4']))
      .generate()

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    expect(caught.failures).toHaveLength(2)
    expect(caught.failures.map((f) => f.error.message)).toEqual([
      'Error in controller for item.hbs: bad item: item-2',
      'Error in controller for item.hbs: bad item: item-4',
    ])
    expect(await site.exists('public/item-1.html')).toBe(true)
    expect(await site.exists('public/item-3.html')).toBe(true)
  })

  it('leaves a fan-out with no bad items untouched', async () => {
    site = await makeSite({ 'src/pages/item.hbs': '{{model.title}}' })
    const kiss = new Kiss({ folders: site.folders, logger: silentLogger })
      .pages(items([]))
      .generate()

    await expect(kiss.complete()).resolves.toBeDefined()
    for (const n of [1, 2, 3, 4])
      expect(await site.exists(`public/item-${n}.html`)).toBe(true)
  })
})

describe('a dev server that cannot bind', () => {
  it('reports it once, fails the build, and stops watching', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'i' })
    const blocker = net.createServer()
    await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve))
    const { port } = blocker.address()
    const lines = []
    const record =
      (level) =>
      (...args) =>
        lines.push(`${level}: ${args.map(String).join(' ')}`)
    const logger = {
      ...silentLogger,
      info: record('info'),
      error: record('error'),
      warn: record('warn'),
      plain: record('plain'),
    }
    const kiss = new Kiss({
      folders: site.folders,
      dev: true,
      port,
      livereloadPort: 35821,
      logger,
    })
      .page({ view: 'index.hbs' })
      .generate()

    let caught = null
    try {
      await kiss.complete()
    } catch (err) {
      caught = err
    }
    try {
      expect(caught.failures).toHaveLength(1)
      expect(caught.failures[0].view).toBe('<dev server>')
      expect(caught.failures[0].buildTo).toBeNull()

      const errors = lines.filter((l) => l.startsWith('error:'))
      expect(errors).toHaveLength(1)
      expect(errors[0]).toContain(`127.0.0.1:${port}`)
      expect(errors[0]).toContain('not being served')
      expect(lines.some((l) => l.includes('Serving'))).toBe(false)
      expect(lines.some((l) => l.includes('live reload'))).toBe(false)

      // Nothing is served, so the process must be free to exit once the
      // consumer has handled the rejection.
      expect(stateOf(kiss).watch.watcher).toBeNull()
      expect(stateOf(kiss).watch.devServer).toBeNull()
    } finally {
      await kiss.close()
      await new Promise((resolve) => blocker.close(resolve))
    }
  })

  it('serves and keeps watching when the port is free', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'i' })
    const lines = []
    const logger = {
      ...silentLogger,
      info: (...args) => lines.push(args.map(String).join(' ')),
    }
    const kiss = new Kiss({
      folders: site.folders,
      dev: true,
      port: 0,
      livereloadPort: 35822,
      logger,
    })
      .page({ view: 'index.hbs' })
      .generate()
    try {
      await expect(kiss.complete()).resolves.toBeDefined()
      expect(lines.some((l) => l.includes('Serving'))).toBe(true)
      expect(stateOf(kiss).watch.devServer.server.listening).toBe(true)
      expect(stateOf(kiss).watch.watcher).toBeTruthy()
    } finally {
      await kiss.close()
    }
  })
})

// From 2.19 the build reads its config and logger as they were when
// `new Kiss()` returned: assigning a new logger to the instance afterwards is
// not seen by the build (the operator's decision, 2026-11-30). The
// process-wide "built without complete()" line is logged through the instance
// (lib/run-state.js), and a site's helpers registrar is handed the instance and
// registers on `kiss.handlebars` (lib/site-helpers.js). Before the rule
// held across the build, kiss.js's own log lines read the instance live while
// the modules it calls did not, so a replacement was half seen. This test
// covers the logger on one failure route.
describe('a logger assigned after new Kiss()', () => {
  const spyLogger = () =>
    new Proxy({}, { get: (target, key) => (target[key] ??= vi.fn()) })

  it('is not seen; the configured one gets every line', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'hi' })
    const configured = spyLogger()
    const replacement = spyLogger()
    const kiss = new Kiss({ folders: site.folders, logger: configured })
    kiss.logger = replacement
    try {
      // `.sitemap()` with no `siteUrl` fails the build as `<sitemap>`,
      // logged through kiss.js's own output-failure path.
      kiss.scan().generate().sitemap()
      await expect(kiss.complete()).rejects.toThrow()
      const called = (logger) =>
        Object.values(logger).filter((fn) => fn.mock.calls.length > 0)
      expect(called(replacement)).toEqual([])
      expect(configured.error.mock.calls.flat().join('\n')).toMatch(/siteUrl/)
    } finally {
      await kiss.close()
    }
  })
})
