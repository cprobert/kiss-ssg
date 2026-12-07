import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import path from 'node:path'

// One shared refresh spy, so a test can assert how many times the browser was
// told to reload and what it was told to reload.
const dev = vi.hoisted(() => ({ refresh: vi.fn() }))

vi.mock('../../lib/dev-server.js', () => ({
  startDevServer: () => ({
    ready: Promise.resolve(),
    close: async () => {},
    refresh: dev.refresh,
  }),
}))

import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite, waitFor } from '../helpers/site.js'
import { stateOf, watcherReady } from '../helpers/state.js'
import {
  handleChange,
  rebuildEntries,
  requestRebuild,
  requestReplay,
  runRebuildQueue,
} from '../../lib/rebuild.js'
import { discardStaging } from '../../lib/staging.js'
import { drain } from '../../lib/build-state.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// A replay's orphan sweep removes an output and its dev-mode `.json` sibling
// one `await` apart, so a file disappearing is a mid-sweep state, not the end
// of the rebuild: a test that waits on it and then asserts on the sibling is
// racing the sweep's own interleaving. This is the queue's drain (the loop
// `close()` uses) — awaiting it once the sweep has visibly started puts every
// later assertion after the whole replay.
const rebuildSettled = async () => {
  while (stateOf(kiss).watch.inFlight) await stateOf(kiss).watch.inFlight
}

// A silent logger that records every call made once `afterClose.on` is set, so
// a test can assert an instance went quiet at the moment it claimed to.
const recordingLogger = () => {
  const afterClose = { on: false, calls: [] }
  const logger = { ...silentLogger }
  for (const [name, fn] of Object.entries(silentLogger)) {
    if (typeof fn !== 'function') continue
    logger[name] = (...args) => {
      if (afterClose.on) afterClose.calls.push([name, ...args])
      fn(...args)
    }
  }
  return { logger, afterClose }
}

// Every kiss log line of the current test, timestamped from the test's start
// and printed only when the test fails. A watcher that misses an event fails
// as `waitFor: timed out`, which says nothing about which events arrived, in
// what order, or whether chokidar reported an error the silent logger
// swallowed. The Ubuntu runner has failed this file that way at three
// different steps (2026-10-03, 2026-10-17, 2026-10-18) without reproducing
// on any other machine, so the failure has to explain itself.
const trace = []
let traceStart = Date.now()
const tracing = { ...silentLogger }
// Installed afresh before every test: `kiss.logger` is a Proxy over this
// object, so a test that sets `kiss.logger.info` sets it here, and it once
// outlived that test and emptied every later trace of its info lines
// (2026-12-07).
const installTracing = () => {
  for (const [name, fn] of Object.entries(silentLogger)) {
    if (typeof fn !== 'function') continue
    tracing[name] = (...args) => {
      trace.push(
        `${Date.now() - traceStart}ms ${name}: ${args.map(String).join(' ').trim()}`,
      )
      fn(...args)
    }
  }
}
installTracing()
beforeEach(() => {
  installTracing()
  trace.length = 0
  traceStart = Date.now()
})

let site, kiss

describe('review regressions', () => {
  const start = async (files, config = {}, setup = (k) => k) => {
    site = await makeSite({ 'src/pages/index.hbs': 'PAGE', ...files })
    kiss = setup(
      new Kiss({ folders: site.folders, logger: tracing, ...config })
        .scan()
        .generate(),
    )
    await kiss.complete()
  }
  const event = async (file, type = 'change') => {
    stateOf(kiss).watch.pendingAssets.set(`${site.src}/assets/${file}`, type)
    await runRebuildQueue(stateOf(kiss))
    await rebuildSettled()
  }
  // `reload` passes its argument straight to the dev server's `refresh`, so a
  // stand-in server records every live reload a rebuild asks for. These
  // instances are not in dev mode, so nothing else sets the server.
  const spyReload = () => {
    const refresh = vi.fn()
    stateOf(kiss).watch.devServer = { refresh, close: async () => {} }
    return refresh
  }
  // A scoped re-render is each stack entry's `generate`, spied once the first
  // build has settled.
  const spyRender = () =>
    stateOf(kiss).build.stack.map((entry) => vi.spyOn(entry.page, 'generate'))
  const renders = (spies) =>
    spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0)

  it('round five: links are rechecked after a restoration copies newly added assets', async () => {
    await start({ 'src/pages/old.hbs': 'PAGE', 'extra/old.html': 'ASSET' })
    kiss.copyAssets(`${site.root}/extra`, site.build)
    await stateOf(kiss).build.assetQueue
    await site.touch('extra/new.txt', 'NEW')
    await site.touch('src/pages/index.hbs', '<a href="/new.txt">New</a>')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await waitFor(async () => await site.exists('public/new.txt'))
    await rebuildSettled()
    expect(await site.read('public/old.html')).toBe('ASSET')
    expect(await site.read('public/new.txt')).toBe('NEW')
    expect(kiss.report().links).toEqual({
      checked: 1,
      hostServed: 0,
      broken: [],
      orphans: [],
    })
  })

  it('round six: a non-dev watcher checks links after deleting stale page output', async () => {
    const logger = { ...silentLogger, info: vi.fn(), notice: vi.fn() }
    await start(
      {
        'src/pages/index.hbs': '<a href="/old.html">Old</a>',
        'src/pages/old.hbs': 'OLD',
      },
      { logger },
    )
    expect(kiss.report().links.broken).toEqual([])
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    logger.info.mockClear()
    logger.notice.mockClear()
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await waitFor(async () => !(await site.exists('public/old.html')))
    await rebuildSettled()
    expect(kiss.report().links.broken).toEqual([
      { page: `${site.build}/index.html`, href: '/old.html' },
    ])
    expect(
      logger.info.mock.calls
        .flat()
        .filter((s) => String(s).startsWith('Links:')),
    ).toEqual([])
    expect(
      logger.notice.mock.calls
        .flat()
        .filter((s) => String(s).startsWith('broken link:')),
    ).toHaveLength(1)
  })

  it('round four: a failed replay still restores a refused asset and refreshes the report', async () => {
    await start({ 'src/pages/old.hbs': 'OLD' })
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await site.touch('src/pages/index.hbs', '{{missingHelper "value"}}')
    await site.touch('src/assets/old.html', 'ASSET')
    stateOf(kiss).watch.pendingReplay = true
    await event('old.html', 'add')
    expect(await site.read('public/old.html')).toBe('ASSET')
    expect(kiss.report().ok).toBe(false)
    expect(kiss.report().failures).toHaveLength(1)
    expect(kiss.report().outputs.collisions).toEqual([])
  })

  it.each([false, true])(
    'round four: removing a shadowing page restores an extra asset copy, failing replay=%s',
    async (broken) => {
      await start({ 'src/pages/old.hbs': 'PAGE', 'extra/old.html': 'ASSET' })
      kiss.copyAssets(`${site.root}/extra`, site.build)
      await stateOf(kiss).build.assetQueue
      expect(await site.read('public/old.html')).toBe('PAGE')
      await fs.unlink(`${site.src}/pages/old.hbs`)
      if (broken)
        await site.touch('src/pages/index.hbs', '{{missingHelper "value"}}')
      await requestReplay(stateOf(kiss))
      expect(await site.read('public/old.html')).toBe('ASSET')
      expect(stateOf(kiss).assets.manifest.lookup('old.html')).toBe('old.html')
      expect(kiss.report().outputs.collisions).toEqual([])
      expect(kiss.report().ok).toBe(!broken)
    },
  )

  it('round four: deleting a page restores the default asset that it overwrote on the first build', async () => {
    await start({ 'src/assets/old.html': 'ASSET', 'src/pages/old.hbs': 'PAGE' })
    expect(await site.read('public/old.html')).toBe('PAGE')
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await requestReplay(stateOf(kiss))
    expect(await site.read('public/old.html')).toBe('ASSET')
    expect(kiss.report().outputs.collisions).toEqual([])
  })

  it('round four: watch asset copies retain their registered directories after chdir', async () => {
    site = await makeSite({
      'src/assets/file.txt': 'FIRST',
      'src/pages/index.hbs': 'PAGE',
    })
    const cwd = process.cwd()
    try {
      process.chdir(site.root)
      kiss = new Kiss({
        folders: { src: './src', build: './public' },
        logger: tracing,
      })
        .scan()
        .generate()
      await kiss.complete()
      const owner = stateOf(kiss).assets.outputs.owner(`${site.build}/file.txt`)
      const reload = spyReload()
      await fs.ensureDir(`${site.root}/elsewhere`)
      process.chdir(`${site.root}/elsewhere`)
      await site.touch('src/assets/file.txt', 'SECOND')
      await event('file.txt')
      expect(await site.read('public/file.txt')).toBe('SECOND')
      expect(stateOf(kiss).assets.outputs.owner(`${site.build}/file.txt`)).toBe(
        owner,
      )
      expect(reload.mock.calls.at(-1)[0]).toBe(
        path.resolve(site.build, 'file.txt'),
      )
      expect(kiss.report().ok).toBe(true)
    } finally {
      process.chdir(cwd)
    }
  })

  it('round four: inline page collision owners do not contain template bodies', async () => {
    const template = '<article>PRIVATE TEMPLATE BODY {{title}}</article>'
    await start({ 'src/assets/inline.html': 'ASSET' }, {}, (k) =>
      k.page({ view: template, slug: 'inline' }).generate(),
    )
    const collisions = JSON.stringify(kiss.report().outputs.collisions)
    expect(collisions).not.toContain('PRIVATE TEMPLATE BODY')
    expect(kiss.report().outputs.collisions).toHaveLength(1)
  })

  it('round three: failed hashed Sass preserves the preview, recovers, and still deletes removed sources', async () => {
    await start(
      {
        'src/pages/index.hbs':
          '<link rel="stylesheet" href="{{asset "main.css"}}">',
        'src/assets/main.scss': 'body { color: red; }',
      },
      { assets: { hash: true } },
    )
    const old = stateOf(kiss).assets.manifest.lookup('main.css')
    const html = await site.read('public/index.html')
    await site.touch('src/assets/main.scss', 'body { color:')
    await event('main.scss')
    expect(stateOf(kiss).assets.manifest.lookup('main.css')).toBe(old)
    expect(await site.exists(`public/${old}`)).toBe(true)
    expect(await site.read('public/index.html')).toBe(html)
    expect(kiss.report().failures).toHaveLength(1)
    expect(kiss.report().failures[0].view).toMatch(/^<sass:/)
    await site.touch('src/assets/main.scss', 'body { color: blue; }')
    await event('main.scss')
    const next = stateOf(kiss).assets.manifest.lookup('main.css')
    expect(next).not.toBe(old)
    expect(kiss.report().ok).toBe(true)
    expect(await site.exists(`public/${old}`)).toBe(false)
    await fs.unlink(`${site.src}/assets/main.scss`)
    await event('main.scss', 'unlink')
    expect(stateOf(kiss).assets.manifest.lookup('main.css')).toBeNull()
    expect(await site.exists(`public/${next}`)).toBe(false)
  })

  it('round three: standing collisions survive replay and disappear when the source is removed', async () => {
    await start({ 'src/assets/robots.txt': 'STATIC' }, {}, (k) => k.robots())
    await requestReplay(stateOf(kiss))
    expect(kiss.report().outputs.collisions).toHaveLength(1)
    await fs.unlink(`${site.src}/assets/robots.txt`)
    stateOf(kiss).watch.pendingReplay = true
    await event('robots.txt', 'unlink')
    expect(kiss.report().outputs.collisions).toEqual([])
    expect(await site.read('public/robots.txt')).toContain('User-agent:')
  })

  it('round three: a page rename taking over its old slug is not a collision', async () => {
    await start({
      'src/pages/a.hbs': 'PAGE',
      'src/controllers/a.js': "module.exports = () => ({ slug: 'shared' })",
      'src/controllers/b.js': "module.exports = () => ({ slug: 'shared' })",
    })
    expect(await site.read('public/shared.html')).toContain('PAGE')
    await fs.move(`${site.src}/pages/a.hbs`, `${site.src}/pages/b.hbs`)
    await requestReplay(stateOf(kiss))
    expect(await site.read('public/shared.html')).toContain('PAGE')
    expect(kiss.report().outputs.collisions).toEqual([])
  })

  it('round three: repeated watch copies do not retain settled promises', async () => {
    await start({ 'src/assets/a.txt': 'A' })
    const count = stateOf(kiss).build.promises.length
    for (let i = 0; i < 6; i++) await event('a.txt')
    expect(stateOf(kiss).build.promises).toHaveLength(count)
  })

  it('round three: page writes and orphan cleanup keep their registered paths across chdir', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'PAGE' })
    const cwd = process.cwd()
    try {
      process.chdir(site.root)
      kiss = new Kiss({
        folders: { ...site.folders, build: './public', assets: null },
        logger: tracing,
      }).scan()
      await fs.ensureDir(`${site.root}/other`)
      process.chdir(`${site.root}/other`)
      kiss.generate()
      await kiss.complete()
      expect(await site.read('public/index.html')).toBe('PAGE')
      expect(
        stateOf(kiss).assets.outputs.kind(`${site.build}/index.html`),
      ).toBe('page')
      await fs.unlink(`${site.src}/pages/index.hbs`)
      await requestReplay(stateOf(kiss))
      expect(await site.exists('public/index.html')).toBe(false)
      expect(
        stateOf(kiss).assets.outputs.owner(`${site.build}/index.html`),
      ).toBeNull()
    } finally {
      process.chdir(cwd)
    }
  })

  it('round three: discard clears the captured staging path if close clears the field', async () => {
    site = await makeSite({ 'src/assets/file.txt': 'A' })
    kiss = new Kiss({
      folders: site.folders,
      cleanBuild: 'atomic',
      logger: tracing,
    })
    // One turn first: with no call after `new Kiss()`, the start (and so the
    // default copy) is queued as a microtask, not run by the constructor.
    await null
    await stateOf(kiss).build.assetQueue
    const staging = stateOf(kiss).staging.stagingDir
    // fs.rm, not fs.remove: the discard removes with Node's own retries now,
    // and a spy on the old call would let this test pass without running.
    const rm = fs.rm.bind(fs)
    const spy = vi.spyOn(fs, 'rm').mockImplementation(async (file, options) => {
      await rm(file, options)
      if (file === staging) stateOf(kiss).staging.stagingDir = null
    })
    try {
      await discardStaging(stateOf(kiss))
      expect(spy).toHaveBeenCalledWith(staging, expect.anything())
      expect(
        stateOf(kiss).assets.outputs.owner(`${staging}/file.txt`),
      ).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })

  it('round three: a standing refusal does not cause a second copy in a replay batch', async () => {
    // Its own logger, so the spy below replaces a method on this object and
    // never on the shared `tracing`.
    const logger = { ...tracing }
    await start({ 'src/assets/robots.txt': 'STATIC' }, { logger }, (k) =>
      k.robots(),
    )
    const info = vi.fn()
    kiss.logger.info = info
    stateOf(kiss).watch.pendingReplay = true
    await event('robots.txt')
    expect(
      info.mock.calls.filter(([message]) =>
        message.startsWith('Copied assets:'),
      ),
    ).toHaveLength(1)
    expect(kiss.report().outputs.collisions).toHaveLength(1)
  })

  // Runs straight after a test that replaces a logger method through
  // `kiss.logger`, a Proxy over the shared `tracing`. That replacement once
  // outlived its test, so every later trace in this file lost its info
  // lines: the asset watcher's events and copies, the very evidence a Linux
  // CI timeout needed (2026-12-07).
  // The leak itself, done on purpose: the next test must still trace info.
  it('a test may replace a method on the shared trace logger', () => {
    tracing.info = () => {}
  })

  it('the trace still records an info line after a test replaced it', () => {
    tracing.info('marker')
    expect(trace.some((line) => line.endsWith('info: marker'))).toBe(true)
  })

  it.each(['plain', 'atomic', 'check'])(
    'round three: %s collision paths use the configured build spelling',
    async (mode) => {
      site = await makeSite({
        'src/assets/robots.txt': 'STATIC',
        'src/pages/index.hbs': 'PAGE',
      })
      const cwd = process.cwd()
      // CI may check out on D: with temp sites on C:. Keep this deliberately
      // relative-path fixture on its own volume rather than inventing ./C:/...
      process.chdir(site.root)
      const build = './public'
      if (mode === 'check') vi.stubEnv('KISS_CHECK', '1')
      try {
        kiss = new Kiss({
          folders: { ...site.folders, build },
          cleanBuild: mode === 'atomic' ? 'atomic' : true,
          logger: tracing,
        })
          .scan()
          .generate()
          .robots()
        await kiss.complete()
        expect(kiss.report().outputs.collisions[0].file).toBe(
          `${build}/robots.txt`,
        )
        expect(path.isAbsolute(kiss.report().outputs.collisions[0].file)).toBe(
          false,
        )
      } finally {
        process.chdir(cwd)
        vi.unstubAllEnvs()
      }
    },
  )

  it('round two: reports collisions as advisory with the current winner', async () => {
    await start({ 'src/assets/robots.txt': 'STATIC' }, {}, (k) => k.robots())
    const report = kiss.report()
    expect(report.ok).toBe(true)
    expect(report.outputs?.collisions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          file: `${site.build}/robots.txt`,
          winner: { owner: 'robots', kind: 'generated' },
        }),
      ]),
    )
  })

  it('round two: a no-op hashed Sass save neither renders nor refreshes', async () => {
    await start(
      {
        'src/assets/a.scss': 'a { color: red; }',
        'src/assets/b.scss': 'b { color: blue; }',
      },
      { assets: { hash: true } },
    )
    const render = spyRender()
    const reload = spyReload()
    await event('a.scss')
    expect(renders(render)).toBe(0)
    expect(reload).not.toHaveBeenCalled()
  })

  it('round two: a page-to-asset replacement lands in the same save-all batch', async () => {
    await start({ 'src/pages/old.hbs': 'PAGE' })
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await site.touch('src/assets/old.html', 'ASSET')
    stateOf(kiss).watch.pendingReplay = true
    await event('old.html', 'add')
    expect(await site.read('public/old.html')).toBe('ASSET')
  })

  it('round two: discarding a staging build clears its output claims', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE',
      'src/assets/file.txt': 'ASSET',
    })
    kiss = new Kiss({
      folders: site.folders,
      cleanBuild: 'atomic',
      logger: tracing,
    })
      .scan()
      .generate()
    // Wait the way the engine does before it discards: `drain()`, not
    // `build.promises`. generate()'s renders are on `build.generating`, so the old wait
    // returned with the page write still in flight about one run in four on
    // Windows; the write landed in the folder mid-removal, fs.remove failed
    // with ENOTEMPTY, and discardStaging swallows that before clearing claims.
    await drain(stateOf(kiss))
    const file = `${stateOf(kiss).staging.stagingDir}/file.txt`
    expect(stateOf(kiss).assets.outputs.owner(file)).not.toBeNull()
    await discardStaging(stateOf(kiss))
    expect(stateOf(kiss).assets.outputs.owner(file)).toBeNull()
  })

  it('keeps image edits on the asset fast path with hashing enabled', async () => {
    await start({ 'src/assets/logo.png': 'image' }, { assets: { hash: true } })
    const render = spyRender()
    const reload = spyReload()
    await site.touch('src/assets/logo.png', 'new image')
    await event('logo.png')
    expect(await site.read('public/logo.png')).toBe('new image')
    expect(renders(render)).toBe(0)
    expect(reload.mock.calls.at(-1)[0].replace(/\\/g, '/')).toBe(
      `${site.build}/logo.png`,
    )
  })

  it('swaps a single changed Sass output without reloading the page', async () => {
    await start({ 'src/assets/main.scss': 'body { color: red; }' })
    const reload = spyReload()
    await site.touch('src/assets/main.scss', 'body { color: blue; }')
    await event('main.scss')
    expect(await site.read('public/main.css')).toContain('blue')
    expect(reload.mock.calls.at(-1)[0].replace(/\\/g, '/')).toBe(
      `${site.build}/main.css`,
    )
  })

  it('preserves generated robots after deleting its static asset and warns about the collision', async () => {
    const warn = vi.fn()
    await start(
      { 'src/assets/robots.txt': 'STATIC' },
      { logger: { ...silentLogger, warn } },
      (k) => k.robots(),
    )
    const generated = await site.read('public/robots.txt')
    expect(generated).toContain('User-agent:')
    await fs.unlink(`${site.src}/assets/robots.txt`)
    await event('robots.txt', 'unlink')
    expect(await site.exists('public/robots.txt')).toBe(true)
    expect(await site.read('public/robots.txt')).toBe(generated)
    expect(warn.mock.calls.flat().join(' ')).toMatch(/collision.*robots\.txt/i)
  })

  it('does not overwrite generated outputs when a conflicting asset is edited again', async () => {
    await start({ 'src/assets/robots.txt': 'STATIC' }, {}, (k) => k.robots())
    const generated = await site.read('public/robots.txt')
    await site.touch('src/assets/robots.txt', 'CHANGED STATIC')
    await event('robots.txt')
    expect(await site.read('public/robots.txt')).toBe(generated)
  })

  it('preserves all registered auxiliary outputs when static copies disappear', async () => {
    const outputs = [
      'sitemap.xml',
      'llms.txt',
      'news.xml',
      'redirects.json',
      'custom/routes.txt',
      'dependency-graph.json',
      'debug.json',
    ]
    const files = Object.fromEntries(
      outputs.map((file) => [`src/assets/${file}`, 'STATIC']),
    )
    await start(
      files,
      {
        dev: true,
        verbose: true,
        siteUrl: 'https://example.test',
        redirects: {
          format: () => ({ file: 'custom/routes.txt', contents: 'CUSTOM' }),
        },
      },
      (k) =>
        k
          .page({ view: 'OTHER', slug: 'other', aliases: ['/old'] })
          .sitemap()
          .llms({ title: 'Site', summary: 'Summary' })
          .feed({ title: 'News', filename: 'news.xml' }),
    )
    kiss.viewStats()
    // `viewStats()` does not await its write, and `fs.outputJson` truncates
    // the file before filling it: a poll that only asks "no longer STATIC"
    // can read the dump half-written and snapshot a truncated file, which
    // the comparison below then fails against the finished one (the Ubuntu
    // runner, one run in four, 2026-10-21). The dump is done when it parses.
    await waitFor(async () => {
      const body = await site.read('public/debug.json').catch(() => null)
      if (!body || body === 'STATIC') return false
      try {
        JSON.parse(body)
        return true
      } catch {
        return false
      }
    })
    const before = await Promise.all(
      outputs.map((file) => site.read(`public/${file}`)),
    )
    for (const body of before) expect(body).not.toBe('STATIC')
    await fs.remove(`${site.src}/assets`)
    await event('', 'unlinkDir')
    for (const [index, file] of outputs.entries())
      expect(await site.read(`public/${file}`)).toBe(before[index])
  })

  it('re-renders hashed references when a directory disappears, but not when emitted URLs stay the same', async () => {
    await start(
      { 'src/assets/css/main.css': 'body { color: red; }' },
      { assets: { hash: true } },
    )
    const render = spyRender()
    await event('css/main.css')
    expect(renders(render)).toBe(0)
    await fs.remove(`${site.src}/assets/css`)
    await event('css', 'unlinkDir')
    // One re-render of the whole stack: each page once.
    expect(renders(render)).toBe(render.length)
    expect(render.length).toBeGreaterThan(0)
    expect(stateOf(kiss).assets.manifest.lookup('css/main.css')).toBeNull()
  })

  it('uses a full refresh when a Sass partial changes multiple outputs', async () => {
    await start({
      'src/assets/_theme.scss': '$color: red;',
      'src/assets/a.scss': '@use "theme"; a { color: theme.$color; }',
      'src/assets/b.scss': '@use "theme"; b { color: theme.$color; }',
    })
    const reload = spyReload()
    await site.touch('src/assets/_theme.scss', '$color: blue;')
    await event('_theme.scss')
    expect(await site.read('public/a.css')).toContain('blue')
    expect(await site.read('public/b.css')).toContain('blue')
    expect(reload).toHaveBeenCalledWith('/')
  })

  it('does not claim an auxiliary file whose writer skipped it', async () => {
    await start({ 'src/assets/robots.txt': 'STATIC' }, {}, (k) =>
      k.robots({ overwrite: false }),
    )
    await fs.unlink(`${site.src}/assets/robots.txt`)
    await event('robots.txt', 'unlink')
    expect(await site.exists('public/robots.txt')).toBe(false)
  })

  it('releases removed page ownership so a later asset can use that path', async () => {
    await start({ 'src/pages/old.hbs': 'OLD' })
    await fs.unlink(`${site.src}/pages/old.hbs`)
    await requestReplay(stateOf(kiss))
    await rebuildSettled()
    await site.touch('src/assets/old.html', 'ASSET')
    await event('old.html', 'add')
    expect(await site.read('public/old.html')).toBe('ASSET')
  })

  it('preserves auxiliary ownership across atomic promotion', async () => {
    await start(
      { 'src/assets/robots.txt': 'STATIC' },
      { cleanBuild: 'atomic' },
      (k) => k.robots(),
    )
    const generated = await site.read('public/robots.txt')
    await site.touch('src/assets/robots.txt', 'CHANGED STATIC')
    await event('robots.txt')
    expect(await site.read('public/robots.txt')).toBe(generated)
  })

  it('protects a build report written into the output folder', async () => {
    try {
      // Stubbed before `new Kiss()`: a build answers to the run request it
      // was made under (`site.run`), read once at construction.
      site = await makeSite({
        'src/pages/index.hbs': 'PAGE',
        'src/assets/report.jsonl': '',
      })
      vi.stubEnv('KISS_REPORT', `${site.build}/report.jsonl`)
      kiss = new Kiss({ folders: site.folders, logger: tracing })
        .scan()
        .generate()
      await kiss.complete()
      const report = await site.read('public/report.jsonl')
      expect(JSON.parse(report).ok).toBe(true)
      await fs.unlink(`${site.src}/assets/report.jsonl`)
      await event('report.jsonl', 'unlink')
      expect(await site.read('public/report.jsonl')).toBe(report)
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('watch filesystem reconciliation', () => {
  const start = async (config = {}) => {
    kiss = new Kiss({ folders: site.folders, logger: tracing, ...config })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
  }

  it('copies new assets, removes renamed/deleted outputs and preserves unrelated files', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE',
      'src/assets/old.txt': 'old',
    })
    await start()
    await site.touch('public/keep.txt', 'keep')
    await site.touch('src/assets/new.txt', 'new')
    await waitFor(async () => await site.exists('public/new.txt'))
    await fs.rename(
      `${site.src}/assets/old.txt`,
      `${site.src}/assets/moved.txt`,
    )
    await waitFor(
      async () =>
        (await site.exists('public/moved.txt')) &&
        !(await site.exists('public/old.txt')),
    )
    await fs.remove(`${site.src}/assets`)
    await waitFor(
      async () =>
        !(await site.exists('public/new.txt')) &&
        !(await site.exists('public/moved.txt')),
    )
    expect(await site.read('public/index.html')).toBe('PAGE')
    expect(await site.read('public/keep.txt')).toBe('keep')
    // Removing the root fires several events, and a late one can start another
    // whole-folder re-copy after the outputs have gone. That re-copy unlinks an
    // existing `restored.txt` before writing it again (fs-extra,
    // AIKB/upstream.md), so the file appearing is not the end of the rebuild:
    // settle the queue before reading it.
    await rebuildSettled()
    await site.touch('src/assets/restored.txt', 'restored')
    await waitFor(async () => await site.exists('public/restored.txt'))
    await rebuildSettled()
    expect(await site.read('public/restored.txt')).toBe('restored')
  })

  // A source that changes type mid-session met its own previous output and
  // failed every rebuild until restart: fs-extra will not put a file over a
  // folder, and the empty folder kiss leaves behind was in the way.
  it('follows an asset folder that becomes a file, and back', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE',
      'src/assets/x/inner.txt': 'inner',
    })
    await start()
    expect(await site.read('public/x/inner.txt')).toBe('inner')
    await fs.remove(`${site.src}/assets/x`)
    await waitFor(async () => !(await site.exists('public/x/inner.txt')))
    await rebuildSettled()
    await site.touch('src/assets/x', 'now a file')
    await waitFor(
      async () =>
        (await fs.stat(`${site.build}/x`).catch(() => null))?.isFile() &&
        (await site.read('public/x').catch(() => null)) === 'now a file',
    )
    await rebuildSettled()
    await fs.remove(`${site.src}/assets/x`)
    await site.touch('src/assets/x/again.txt', 'again')
    await waitFor(
      async () =>
        (await site.read('public/x/again.txt').catch(() => null)) === 'again',
    )
    await rebuildSettled()
    expect(await site.read('public/x/again.txt')).toBe('again')
  })

  it('renders deliberately emptied partials and newly added empty pages', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'a{{> p}}b',
      'src/partials/p.hbs': 'OLD',
    })
    await start()
    await site.touch('src/partials/p.hbs', '')
    await waitFor(async () => (await site.read('public/index.html')) === 'ab')
    await site.touch('src/pages/empty.hbs', '')
    await waitFor(async () => await site.exists('public/empty.html'))
    expect(await site.read('public/empty.html')).toBe('')
  })

  it('watches configured content outside src', async () => {
    site = await makeSite({ 'views/index.hbs': 'one' })
    await start({ folders: { ...site.folders, pages: `${site.root}/views` } })
    await site.touch('views/index.hbs', 'two')
    await waitFor(async () => (await site.read('public/index.html')) === 'two')
  })

  it('removes deleted assets without deleting a page that replaced an asset output', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE',
      'src/assets/index.html': 'ASSET',
      'src/assets/index.json': 'ASSET MODEL',
      'src/assets/gone.txt': 'gone',
    })
    await start({ dev: true })
    const model = await site.read('public/index.json')
    await fs.remove(`${site.src}/assets/index.html`)
    await fs.remove(`${site.src}/assets/index.json`)
    await fs.remove(`${site.src}/assets/gone.txt`)
    await waitFor(async () => !(await site.exists('public/gone.txt')))
    await rebuildSettled()
    expect(await site.read('public/index.html')).toContain('PAGE')
    expect(await site.read('public/index.json')).toBe(model)
  })

  it('settles rapid asset and page edits together', async () => {
    // A string marker, which a minifier keeps as written: outside dev the
    // copy minifies (assets.minify), and clean-css writes `blue` as `#00f`.
    site = await makeSite({
      'src/pages/index.hbs': 'one {{asset "style.css"}}',
      'src/assets/style.css': 'a { content: "red" }',
    })
    await start({ assets: { hash: true } })
    await Promise.all([
      site.touch('src/assets/style.css', 'a { content: "blue" }'),
      site.touch('src/pages/index.hbs', 'two {{asset "style.css"}}'),
    ])
    await waitFor(async () => {
      const name = stateOf(kiss).assets.manifest.lookup('style.css')
      const html = await site.read('public/index.html')
      // A missing stylesheet is "not yet", not a failure. When the page's
      // re-render lands before the asset event, the page names the red file
      // until the copy writes the blue one and removes it, which can happen
      // between these two reads (`waitFor` does not retry a throw).
      const css = await site.read(`public/${name}`).catch(() => '')
      return html === `two ${name}` && css.includes('blue')
    })
    await rebuildSettled()
    expect(
      (await fs.readdir(site.build)).filter((p) => p.endsWith('.css')),
    ).toHaveLength(1)
  })

  it('updates hashed Sass references after a partial edit and forgets deleted stylesheets', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{asset "main.css"}}',
      'src/assets/main.scss': '@use "theme"; body { color: theme.$color; }',
      'src/assets/_theme.scss': '$color: red;',
    })
    await start({ dev: true, assets: { hash: true } })
    const before = await site.read('public/index.html')
    const oldAsset = stateOf(kiss).assets.manifest.lookup('main.css')
    await site.touch('src/assets/_theme.scss', '$color: blue;')
    await waitFor(async () => (await site.read('public/index.html')) !== before)
    expect(await site.exists(`public/${oldAsset}`)).toBe(false)
    await fs.remove(`${site.src}/assets/main.scss`)
    await waitFor(
      () => stateOf(kiss).assets.manifest.lookup('main.css') === null,
    )
    await rebuildSettled()
    expect(
      (await fs.readdir(site.build)).filter((p) => p.endsWith('.css')),
    ).toEqual([])
    expect(await site.read('public/index.html')).toContain('main.css')
  })
})
afterEach(async (context) => {
  if (context.task.result?.state === 'fail' && trace.length)
    console.log(`kiss log for "${context.task.name}":\n  ${trace.join('\n  ')}`)
  if (kiss) await kiss.close()
  if (site) await site.cleanup()
  vi.unstubAllGlobals()
  dev.refresh.mockReset()
})

describe('watch()', () => {
  // Every folder test in `handleChange` resolves both sides but one, which
  // compared two path SPELLINGS. `folders` derives the six from `src` so they
  // normally share a form — but either can be given explicitly, and a site
  // naming `src` relatively and `pages` absolutely made the page test false
  // for every page edit. The consequence was the safe direction and therefore
  // invisible: the view matched no stack entry and the edit fell through to
  // the replay fallback, so a scoped re-render of one page silently became a
  // whole-site rebuild.
  it('scopes a page edit when src and pages are spelt differently', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    const cwd = process.cwd()
    process.chdir(site.root)
    try {
      kiss = new Kiss({
        folders: { src: './src', pages: `${site.root}/src/pages` },
        logger: tracing,
      })
        .scan()
        .generate()
      await kiss.complete()

      // Closing, so the queue starts nothing and the request stays in the
      // pending slot to be read.
      const state = stateOf(kiss)
      state.lifecycle.closing = true
      // What the watcher emits for `folders.src`: a path in src's own form.
      handleChange(state, 'change', 'src/pages/index.hbs')
      expect(state.watch.pendingReplay).toBe(false)
      expect([...state.watch.pendingTargets]).toEqual([state.build.stack[0]])
      expect(state.build.stack).toHaveLength(1)
    } finally {
      process.chdir(cwd)
    }
  })

  it('rebuilds a changed page and can be closed', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/pages/index.hbs', 'v2')
    await waitFor(async () => (await site.read('public/index.html')) === 'v2')
  })

  it('re-runs an edited CommonJS controller on rebuild', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{title}}',
      'src/controllers/index.js': "module.exports = () => ({ title: 'one' })",
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('one')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch(
      'src/controllers/index.js',
      "module.exports = () => ({ title: 'two' })",
    )
    await waitFor(async () => (await site.read('public/index.html')) === 'two')
  })

  it('re-runs an edited ESM controller on rebuild', async () => {
    site = await makeSite({
      'src/pages/about.hbs': '{{title}}',
      'src/controllers/about.mjs': "export default () => ({ title: 'a1' })",
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'about.hbs', controller: 'about.mjs' })
      .generate()
    await kiss.complete()
    expect(await site.read('public/about.html')).toBe('a1')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch(
      'src/controllers/about.mjs',
      "export default () => ({ title: 'a2' })",
    )
    await waitFor(async () => (await site.read('public/about.html')) === 'a2')
  })

  it('re-reads an edited model JSON on rebuild', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{title}}',
      'src/models/index.json': '{ "title": "m1" }',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('m1')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/models/index.json', '{ "title": "m2" }')
    await waitFor(async () => (await site.read('public/index.html')) === 'm2')
  })

  // A replay re-reads every model and re-imports every controller, so those
  // edits take effect. Nothing else the build script imported does: the module
  // is already in the ESM cache and the replay runs from the registrations
  // logged at first import. Without a notice the rebuild presents a change
  // that was never applied as one that was — a helper edit refreshes the
  // browser and serves the old output.
  it('says an edited helper module needs a restart, since a rebuild cannot pick it up', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': 'v1',
      'src/helpers/greet.js': "export const WORD = 'one'",
    })
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/helpers/greet.js', "export const WORD = 'two'")
    await waitFor(() =>
      logger.notice.mock.calls.some(([m]) => /restart/i.test(String(m))),
    )
  })

  it('does not ask for a restart when the edit will take effect', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': '{{title}}',
      'src/models/index.json': '{ "title": "m1" }',
    })
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/models/index.json', '{ "title": "m2" }')
    await waitFor(async () => (await site.read('public/index.html')) === 'm2')
    expect(
      logger.notice.mock.calls.filter(([m]) => /restart/i.test(String(m))),
    ).toEqual([])
  })

  // A data file is not a module: nothing imported it, so nothing is holding a
  // cached copy, and a replay re-renders every page against whatever is on
  // disk now. Asking for a restart here would be the same lie in reverse —
  // telling the author their working edit did not land.
  it('does not ask for a restart for a data file a replay does pick up', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': '{{tel}}',
      'src/data/business.json': '{ "tel": "ONE" }',
    })
    kiss = new Kiss({ folders: site.folders, logger })
    kiss.handlebars.registerHelper(
      'tel',
      () => fs.readJsonSync(`${site.root}/src/data/business.json`).tel,
    )
    kiss.scan().generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('ONE')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/data/business.json', '{ "tel": "TWO" }')
    await waitFor(async () => (await site.read('public/index.html')) === 'TWO')
    expect(
      logger.notice.mock.calls.filter(([m]) => /restart/i.test(String(m))),
    ).toEqual([])
  })

  // `AIKB/watcher.md` says the entry script is watched because "the page list
  // itself may have changed". A replay cannot read a changed page list: it
  // replays the registrations logged at start-up. So the watcher must say so.
  it('says an edited build script cannot change the page list without a restart', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': 'v1',
      'router.js': '// the build script',
    })
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    kiss.watch({ entry: `${site.root}/router.js` })
    await watcherReady(kiss)
    await site.touch('router.js', '// the build script, edited')
    await waitFor(() =>
      logger.notice.mock.calls.some(([m]) => /restart/i.test(String(m))),
    )
  })

  // The whole point of folders.helpers: a helper edit TAKES EFFECT, rather
  // than being honestly reported as impossible. Before auto-registration this
  // was the trap — a full replay ran, live reload fired, and the page still
  // rendered the old helper, because the module was already in the ESM cache
  // and the replay never re-ran the build script.
  it('re-registers an edited helper module and re-renders with it', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('ONE-hi')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch(
      'helpers/index.js',
      "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'TWO-' + s) }",
    )
    await waitFor(
      async () => (await site.read('public/index.html')) === 'TWO-hi',
    )
  })

  // The folder is optional, so it may not exist when the session starts. A
  // first `helpers/index.js` written mid-session has to register and take
  // effect like any other edit — before, it got no watcher at all, and the
  // restart notice that might have covered it is suppressed for this folder.
  it('registers a helpers entry created after the watch started', async () => {
    site = await makeSite({ 'src/pages/index.hbs': '{{#if shout}}x{{/if}}ok' })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(kiss.handlebars.helpers.shout).toBeUndefined()
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch(
      'helpers/index.js',
      "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    )
    await waitFor(() => typeof kiss.handlebars.helpers.shout === 'function')
  })

  // Deleting the entry is the same statement as removing a registration from
  // it, made one file up: the site has no helpers any more, so neither does
  // the running build.
  it('unregisters the site helpers when the entry is deleted', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(typeof kiss.handlebars.helpers.shout).toBe('function')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await fs.remove(`${site.root}/helpers/index.js`)
    await waitFor(() => kiss.handlebars.helpers.shout === undefined)
  })

  // `failures.list` is cleared by a replay and by nothing else, and a helpers
  // reload is a scoped rebuild rather than a replay — so a broken save left a
  // `<site helpers>` entry in `report()` for the rest of the session, long
  // after the file was fixed. A stale failure is worse than none: it is the
  // one thing a consumer checks to decide whether the build is good.
  it('clears the site-helpers failure once the file is fixed', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: { ...silentLogger, error: vi.fn() },
    })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch('helpers/index.js', "throw new Error('broken save')")
    await waitFor(() =>
      kiss.report().failures.some((f) => f.view === '<site helpers>'),
    )
    await site.touch(
      'helpers/index.js',
      "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'TWO-' + s) }",
    )
    await waitFor(async () => (await site.read('public/index.html')) === 'ok')
    await waitFor(
      () => !kiss.report().failures.some((f) => f.view === '<site helpers>'),
    )
  })

  // The other half of an honest reload: a helper the edited entry no longer
  // registers has to leave the running site, or the browser keeps rendering
  // against a registrar that no longer exists on disk.
  it('drops a helper the edited entry stopped registering', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{keep "hi"}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('keep', (s) => 'K-' + s); kiss.handlebars.registerHelper('gone', () => 'G') }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(typeof kiss.handlebars.helpers.gone).toBe('function')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch(
      'helpers/index.js',
      "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('keep', (s) => 'K2-' + s) }",
    )
    await waitFor(
      async () => (await site.read('public/index.html')) === 'K2-hi',
    )
    expect(kiss.handlebars.helpers.gone).toBeUndefined()
  })

  // A reload removes the old registrations before it awaits the registrar, so
  // there is a window in which the registry is short of helpers. Rendering had
  // no ordering against it: a page edit landing inside that window rendered
  // against the gap. The rebuild queue serialises renders against each other,
  // not against the helper load.
  it('does not render while a helper reload is in flight', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()

    let release
    stateOf(kiss).render.helpersReady = new Promise((r) => {
      release = r
    })
    let rendered = false
    const run = rebuildEntries(stateOf(kiss), [
      ...stateOf(kiss).build.stack,
    ]).then(() => {
      rendered = true
    })
    await sleep(60)
    expect(rendered).toBe(false)
    release()
    await run
    expect(rendered).toBe(true)
  })

  // A data file beside the helpers is not a stuck module: whatever helper
  // reads it reads it at RENDER time, so re-rendering picks the edit up. The
  // restart notice fired for it anyway — the same lie in reverse that this
  // branch already had to correct once in `handleChange`, made again one
  // dispatch over.
  it('re-renders for a data file beside the helpers instead of asking for a restart', async () => {
    const notices = []
    const logger = {
      ...silentLogger,
      notice: (...a) => notices.push(a.join(' ')),
    }
    site = await makeSite({
      'src/pages/index.hbs': '{{label}}',
      'helpers/labels.json': JSON.stringify({ label: 'ONE' }),
      'helpers/index.js': [
        "import fs from 'node:fs'",
        "import { fileURLToPath } from 'node:url'",
        // `new URL(...).pathname` is a usable path on POSIX and NOT on
        // Windows, where it comes back as `/C:/...` and fs resolves the
        // leading slash against the current drive root — `C:\C:\...`. The
        // fixture could not read its own data file, so the render threw and
        // the assertion never ran. Second Windows-only failure on this branch
        // from a path idiom that is correct on POSIX; `eslint.config.js` now
        // bans this one outright.
        "const here = fileURLToPath(new URL('.', import.meta.url))",
        'export function registerHelpers(kiss) {',
        "  kiss.handlebars.registerHelper('label', () =>",
        "    JSON.parse(fs.readFileSync(here + 'labels.json', 'utf8')).label)",
        '}',
      ].join('\n'),
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('ONE')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch('helpers/labels.json', JSON.stringify({ label: 'TWO' }))
    await waitFor(async () => (await site.read('public/index.html')) === 'TWO')
    expect(notices.filter((n) => /restart/i.test(n))).toEqual([])
  })

  // The other half of the candidate/selected split. `index.js` is selected and
  // imports from `index.mjs`; only the selected entry's URL is cache-busted,
  // so an edit to `index.mjs` cannot be picked up — it must take the restart
  // notice, not a reload that rebuilds against the stale module and says
  // nothing.
  it('asks for a restart when a non-selected entry candidate changes', async () => {
    const notices = []
    const logger = {
      ...silentLogger,
      notice: (...a) => notices.push(a.join(' ')),
    }
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/index.mjs': "export const WORD = 'ONE'",
      'helpers/index.js': [
        "import { WORD } from './index.mjs'",
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => WORD + '-' + s) }",
      ].join('\n'),
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('ONE-hi')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch('helpers/index.mjs', "export const WORD = 'TWO'")
    await waitFor(() => notices.some((n) => /restart/i.test(n)))
    expect(await site.read('public/index.html')).toBe('ONE-hi')
  })

  // Deleting the entry when a fallback is present is not a delete at all: it
  // is a change of which file is the entry. Resolving the entry AFTER the
  // deletion made the file that had just vanished look like a sibling, so
  // neither the fallback loaded nor the old helpers went away.
  it('loads the fallback entry when the active one is deleted', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'JS-' + s) }",
      'helpers/index.mjs':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'MJS-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: tracing,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('JS-hi')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await fs.remove(`${site.root}/helpers/index.js`)
    await waitFor(
      async () => (await site.read('public/index.html')) === 'MJS-hi',
    )
  })

  // The generalisation of the bug above, made enforceable. Every other test in
  // this suite configures absolute folders, so the whole watch dispatch was
  // exercised only against a shape no real site has: `folders` defaults are
  // relative (`./src`, `./src/pages`, …) and chokidar then emits relative
  // events. Measured benign — both sides derive from the same config, unlike
  // the helpers entry, which came from `path.resolve` — but "measured benign
  // once" is not coverage. This is the test that makes it stay benign.
  it('dispatches every kind of edit under the relative folder defaults', async () => {
    const cwd = process.cwd()
    // Asserting output alone proves nothing here, and that is a finding in
    // itself: an unmatched path falls through to a whole-site replay, which
    // produces the SAME bytes by the expensive route. Verified by mutation —
    // making the src watcher emit absolute paths, the exact mismatch that made
    // the helpers entry unreachable, left an output-only assertion green. So
    // the dispatch is what gets asserted: `Rebuilding:` is scoped,
    // `Rebuilding site:` is a replay.
    const rebuilds = []
    const logger = {
      ...silentLogger,
      info: (...a) => rebuilds.push(a.join(' ')),
      notice: (...a) => rebuilds.push(a.join(' ')),
    }
    const scoped = () =>
      rebuilds.filter((l) => /^Rebuilding/.test(l)).length > 0 &&
      rebuilds
        .filter((l) => /^Rebuilding/.test(l))
        .every((l) => !/site:/.test(l))
    site = await makeSite({
      'src/pages/index.hbs': '{{> "bit"}}|{{title}}|{{extra}}',
      'src/partials/bit.hbs': 'P1',
      'src/models/index.json': { title: 'M1' },
      'src/controllers/c.js': 'export default (m) => ({ ...m, extra: "C1" })',
      'src/assets/css/site.css': 'a{}',
    })
    process.chdir(site.root)
    try {
      kiss = new Kiss({ logger })
        .page({ view: 'index.hbs', model: 'index.json', controller: 'c.js' })
        .generate()
      await kiss.complete()
      expect(await site.read('public/index.html')).toBe('P1|M1|C1')
      kiss.watch({ entry: null })
      await watcherReady(kiss)

      // A page edit is the scoped path; a partial edit is the graph path; a
      // model and a controller edit each force a replay. All four have to
      // resolve the changed path against a relative folder.
      rebuilds.length = 0
      await site.touch(
        'src/pages/index.hbs',
        '{{> "bit"}}|{{title}}|{{extra}}|v2',
      )
      await waitFor(
        async () => (await site.read('public/index.html')) === 'P1|M1|C1|v2',
      )
      // A page edit must be SCOPED. Under a path mismatch it still produces
      // the right bytes, via a replay — correct, and silently expensive.
      // The lines it judged go in the message: this fails only on Linux CI
      // (AIKB/rebuild.md, Known knowns), where they are the evidence.
      expect(scoped(), rebuilds.join(' | ')).toBe(true)

      rebuilds.length = 0
      await site.touch('src/partials/bit.hbs', 'P2')
      await waitFor(
        async () => (await site.read('public/index.html')) === 'P2|M1|C1|v2',
      )
      // A partial edit must re-render the pages the graph recorded rather
      // than falling back to every page.
      expect(scoped(), rebuilds.join(' | ')).toBe(true)
      await site.touch('src/models/index.json', JSON.stringify({ title: 'M2' }))
      await waitFor(
        async () => (await site.read('public/index.html')) === 'P2|M2|C1|v2',
      )
      await site.touch(
        'src/controllers/c.js',
        'export default (m) => ({ ...m, extra: "C2" })',
      )
      await waitFor(
        async () => (await site.read('public/index.html')) === 'P2|M2|C2|v2',
      )

      // ...and the assets watcher, whose folder is relative too. A failed read
      // is "not yet": fs-extra re-copies the existing file by unlinking it
      // first, and `waitFor` does not catch (AIKB/testing.md, the re-copy gap).
      await site.touch('src/assets/css/site.css', 'a{color:red}')
      await waitFor(
        async () =>
          (await site.read('public/css/site.css').catch(() => null)) ===
          'a{color:red}',
      )
    } finally {
      process.chdir(cwd)
    }
  })

  // EVERY other test in this file names `helpers` with an absolute path, and
  // `grep -rn "'./helpers'" test/` returned nothing across the whole suite.
  // The defaulted configuration — the convention this feature ships, and the
  // one every real site gets — had no watch test at all, so the tested path
  // and the shipped path were different paths.
  //
  // What that hid: `resolveConfig` does not resolve `./helpers` to an
  // absolute path, chokidar watches the relative path and emits relative
  // events, and `helpersEntry` returns an absolute one. Separator
  // normalisation alone never makes those equal, so an edit to the ENTRY was
  // classified as a sibling: restart notice, no reload, no rebuild. On this
  // branch, whose whole purpose is to stop a dev rebuild lying about what it
  // picked up.
  it('reloads an edited entry when folders.helpers is the relative default', async () => {
    const cwd = process.cwd()
    const notices = []
    const logger = {
      ...silentLogger,
      notice: (...a) => notices.push(a.join(' ')),
    }
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    process.chdir(site.root)
    try {
      kiss = new Kiss({ logger }).scan().generate()
      await kiss.complete()
      expect(await site.read('public/index.html')).toBe('ONE-hi')
      kiss.watch({ entry: null })
      await watcherReady(kiss)

      await site.touch(
        'helpers/index.js',
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'TWO-' + s) }",
      )
      await waitFor(
        async () => (await site.read('public/index.html')) === 'TWO-hi',
      )
      expect(notices.filter((n) => /restart/i.test(n))).toEqual([])
    } finally {
      process.chdir(cwd)
    }
  })

  // The reload busts the cache for the ENTRY only. `index.js`'s own
  // `import './format.js'` resolves to the un-busted URL, so the sibling comes
  // back from the ESM cache and the registrar re-registers the OLD helper —
  // while every page re-renders and the browser reloads. That is the dev
  // rebuild trap this whole branch exists to remove, and it shipped inside the
  // feature built to remove it. ESM has no cache-invalidation API, so the fix
  // is not a working reload: it is an honest one.
  it('asks for a restart when a module beside the helpers entry changes, and does not re-render', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'helpers/format.js': "export const PREFIX = 'ONE-'",
      'helpers/index.js':
        "import { PREFIX } from './format.js'\nexport function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => PREFIX + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger,
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('ONE-hi')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch('helpers/format.js', "export const PREFIX = 'TWO-'")
    await waitFor(() =>
      logger.notice.mock.calls.some(([m]) => /restart/i.test(String(m))),
    )
    // The page is untouched: a rebuild here would have re-rendered with the
    // cached module and presented the old output as the new one.
    expect(await site.read('public/index.html')).toBe('ONE-hi')
  })

  // A site that puts its helpers inside src gets both watchers on one file.
  // The helpers watcher makes the edit take effect, so the restart notice
  // would be exactly the lie it exists to prevent.
  it('does not ask for a restart for a helpers folder inside src', async () => {
    const logger = { ...silentLogger, notice: vi.fn() }
    site = await makeSite({
      'src/pages/index.hbs': '{{shout "hi"}}',
      'src/helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'ONE-' + s) }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/src/helpers` },
      logger,
    })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch(
      'src/helpers/index.js',
      "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', (s) => 'TWO-' + s) }",
    )
    await waitFor(
      async () => (await site.read('public/index.html')) === 'TWO-hi',
    )
    expect(
      logger.notice.mock.calls.filter(([m]) => /restart/i.test(String(m))),
    ).toEqual([])
  })

  it('coalesces overlapping rebuild requests onto the newest edit', async () => {
    // A slow model keeps the first replay in flight while the second is
    // requested: without coalescing the second resets build.stack under the first,
    // whose pending page then wins the buildTo dedupe and strands stale output.
    let payload = { title: 'm1' }
    vi.stubGlobal('fetch', async () => {
      const body = payload // as at request time, like a real server read
      await sleep(150)
      return { ok: true, json: async () => body }
    })
    site = await makeSite({ 'src/pages/index.hbs': '{{title}}' })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('m1')

    const a = requestReplay(stateOf(kiss))
    await sleep(50) // the first replay is now mid-fetch
    payload = { title: 'm2' }
    const b = requestReplay(stateOf(kiss))
    expect(b).toBe(a) // the second request collapsed onto the in-flight one
    await Promise.all([a, b])
    // The queued follow-up replay is not chained into the returned promise.
    await waitFor(async () => (await site.read('public/index.html')) === 'm2')
    await sleep(50)

    expect(stateOf(kiss).build.stack).toHaveLength(1)
    expect(stateOf(kiss).build.stack[0].runCount).toBe(1)
    expect(logger.error).not.toHaveBeenCalledWith(
      'Page already processed',
      expect.anything(),
    )
  })

  it('waits for an in-flight build before replaying', async () => {
    // A replay that resets build.stack while the first build's page chain is still
    // pending lets that stale chain fill the new stack, so the replay's own
    // page loses the buildTo dedupe and the old model's output survives.
    let version = 'v1'
    vi.stubGlobal('fetch', async () => {
      const body = { title: version } // as at request time, like a real server
      await sleep(150)
      return { ok: true, json: async () => body }
    })
    site = await makeSite({ 'src/pages/index.hbs': '{{title}}' })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate() // deliberately not awaited: the first build is still running

    version = 'v2'
    await requestReplay(stateOf(kiss))

    await waitFor(
      async () =>
        (await site.exists('public/index.html')) &&
        (await site.read('public/index.html')) === 'v2',
    )
    expect(stateOf(kiss).build.stack).toHaveLength(1)
    expect(logger.error).not.toHaveBeenCalledWith(
      'Page already processed',
      expect.anything(),
    )
  })

  it('removes output for pages that are no longer registered', async () => {
    site = await makeSite({
      'src/pages/item.hbs': '{{model.n}}',
      'src/models/team/a.json': '{ "n": "a" }',
      'src/models/team/b.json': '{ "n": "b" }',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .pages({ view: 'item.hbs', model: 'team' })
      .generate()
    await kiss.complete()
    expect(await site.exists('public/item-1.html')).toBe(true)
    expect(await site.exists('public/item-2.html')).toBe(true)

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await fs.remove(`${site.src}/models/team/b.json`)

    await waitFor(async () => !(await site.exists('public/item-2.html')))
    expect(await site.read('public/item-1.html')).toBe('a')
  })

  it('does not delete a live page whose output is the .json sibling of a removed orphan', async () => {
    // Orphan cleanup swaps the trailing extension to `.json` to remove the
    // dev-mode debug sibling too. If a currently registered page happens to
    // build to that exact `.json` path, it must survive the cleanup.
    site = await makeSite({
      'src/pages/item.hbs': '{{model.n}}',
      'src/pages/x.hbs': 'x',
      'src/models/team/a.json': '{ "n": "a" }',
      'src/models/team/b.json': '{ "n": "b" }',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .pages({ view: 'item.hbs', model: 'team' })
      .page({ view: 'x.hbs', slug: 'item-2', ext: 'json' })
      .generate()
    await kiss.complete()
    expect(await site.exists('public/item-1.html')).toBe(true)
    expect(await site.exists('public/item-2.html')).toBe(true)
    expect(await site.exists('public/item-2.json')).toBe(true)

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await fs.remove(`${site.src}/models/team/b.json`)

    await waitFor(async () => !(await site.exists('public/item-2.html')))
    await rebuildSettled()
    expect(await site.read('public/item-1.html')).toBe('a')
    expect(await site.exists('public/item-2.json')).toBe(true)
  })

  it('re-runs the sitemap on rebuild and drops the old slug', async () => {
    site = await makeSite({
      'src/pages/about.hbs': '{{title}}',
      'src/controllers/about.mjs': "export default () => ({ slug: 's1' })",
    })
    kiss = new Kiss({
      folders: site.folders,
      siteUrl: 'https://e.com',
      logger: tracing,
    })
      .page({ view: 'about.hbs', controller: 'about.mjs' })
      .generate()
      .sitemap()
    await kiss.complete()
    expect(await site.exists('public/s1.html')).toBe(true)
    expect(await site.read('public/sitemap.xml')).toContain('/s1')

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch(
      'src/controllers/about.mjs',
      "export default () => ({ slug: 's2' })",
    )

    // Stale output is removed after the rebuild completes, so wait for both:
    // s2.html can exist for a moment while s1.html is still there.
    await waitFor(
      async () =>
        (await site.exists('public/s2.html')) &&
        !(await site.exists('public/s1.html')),
    )
    const sitemap = await site.read('public/sitemap.xml')
    expect(sitemap).toContain('/s2')
    expect(sitemap).not.toContain('/s1')
  })

  it('dev mode starts the (mocked) server and watcher; close() stops both', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'x' })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(stateOf(kiss).watch.devServer).toBeTruthy()
    expect(stateOf(kiss).watch.watcher).toBeTruthy()
    await kiss.close()
    expect(stateOf(kiss).watch.watcher).toBeNull()
    expect(stateOf(kiss).watch.devServer).toBeNull()
  })

  it('edit of an .hbs partial re-renders pages that use it', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '[{{> foo}}]',
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('[V1]')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/foo.hbs', 'V2')
    await waitFor(async () => (await site.read('public/index.html')) === '[V2]')
  })

  it('edit of an .md partial re-renders pages that use it', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '[{{> foo}}]',
      'src/partials/foo.md': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('[<p>V1</p>]')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/foo.md', 'V2')
    await waitFor(
      async () => (await site.read('public/index.html')) === '[<p>V2</p>]',
    )
  })

  // The watcher and the partial branch of the rebuild filter nothing by
  // extension, so a site's own transform rebuilds like the built-ins do —
  // scoped to the page that rendered it, not the whole stack.
  it('edit of a config.transforms partial re-renders only the pages that use it', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '[{{> foo}}]',
      'src/pages/other.hbs': 'other',
      'src/partials/foo.adoc': 'V1',
    })
    kiss = new Kiss({
      folders: site.folders,
      logger: tracing,
      transforms: { adoc: { render: (output) => `<adoc>${output}</adoc>` } },
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('[<adoc>V1</adoc>]')
    const before = (await fs.stat(`${site.build}/other.html`)).mtimeMs
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/foo.adoc', 'V2')
    await waitFor(
      async () =>
        (await site.read('public/index.html')) === '[<adoc>V2</adoc>]',
    )
    await waitFor(
      () =>
        !stateOf(kiss).watch.inFlight &&
        !stateOf(kiss).watch.pendingReplay &&
        stateOf(kiss).watch.pendingTargets.size === 0,
    )
    await sleep(300)
    expect((await fs.stat(`${site.build}/other.html`)).mtimeMs).toBe(before)
  })

  it('edit of a layout re-renders pages that extend it', async () => {
    site = await makeSite({
      'src/pages/index.hbs':
        '{{#extend "base"}}{{#content "c"}}X{{/content}}{{/extend}}',
      'src/layouts/base.hbs': 'L1{{#block "c"}}{{/block}}',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('L1X')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/layouts/base.hbs', 'L2{{#block "c"}}{{/block}}')
    await waitFor(async () => (await site.read('public/index.html')) === 'L2X')
  })

  it('deleting a partial unregisters it and fails the pages that used it', async () => {
    // Flipped by the B1 fix (planning/reviews/2026-09-05-v2-engine-review.md):
    // registerPartials() used to only ever add to the Handlebars env, so a
    // partial deleted from disk kept rendering its last-known content forever.
    // The registered set now mirrors disk, so the page that still references
    // the deleted partial fails loudly on the replay instead of rendering a
    // ghost, and its stale output is left untouched rather than rewritten.
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE[{{> foo}}]',
      'src/partials/foo.hbs': 'FOO-V1',
    })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('PAGE[FOO-V1]')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await fs.remove(`${site.src}/partials/foo.hbs`)
    await waitFor(() =>
      logger.error.mock.calls.some(
        ([first]) => first === 'Error rebuilding site',
      ),
    )
    expect(Object.keys(kiss.handlebars.partials)).not.toContain('foo')
    expect(await site.read('public/index.html')).toBe('PAGE[FOO-V1]')
  })

  it('adding a partial registers it and a page can then reference it', async () => {
    // Flipped by the B2 fix (planning/reviews/2026-09-05-v2-engine-review.md):
    // the watcher used to ignore every `add` event, so a partial created
    // mid-session was never registered and the next edit to a page referencing
    // it failed to render, leaving that page frozen at its previous content.
    // The `add` now triggers a rebuild, which re-registers the partial.
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/nav.hbs', 'NAV')
    await waitFor(() => Object.keys(kiss.handlebars.partials).includes('nav'))
    await site.touch('src/pages/index.hbs', 'home[{{> nav}}]')
    await waitFor(
      async () => (await site.read('public/index.html')) === 'home[NAV]',
    )
  })

  it('deleting a scanned page view removes its output on the next replay', async () => {
    // scan() discovered the page from the file tree, so the file going away
    // takes the page with it: the registration is dropped, its buildTo is
    // absent from the new stack, and the orphan sweep removes the output and
    // the dev-mode .json sibling. Nothing is reported as a failure.
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/gone.hbs': 'SECRET DRAFT',
    })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, dev: true, logger })
      .scan()
      .generate()
    await kiss.complete()
    expect(await site.exists('public/gone.html')).toBe(true)
    expect(await site.exists('public/gone.json')).toBe(true)
    await watcherReady(kiss)
    await fs.remove(`${site.src}/pages/gone.hbs`)
    await waitFor(async () => !(await site.exists('public/gone.html')))
    await rebuildSettled()
    expect(await site.exists('public/gone.json')).toBe(false)
    expect(await site.read('public/index.html')).toContain('home')
    expect(logger.error).not.toHaveBeenCalledWith(
      'Error rebuilding site',
      expect.anything(),
    )
  })

  it('deleting an explicitly registered page view fails the replay loudly and keeps the stale output', async () => {
    // Flipped by the B3 fix (planning/reviews/2026-09-05-v2-engine-review.md):
    // _getTemplate used to fall through with `viewText` still set to the view
    // filename, so a page whose view was deleted "built successfully" with its
    // own filename as its body. It now throws, the unlink triggers a full
    // replay, and that replay reports the page as a failure. An explicitly
    // registered page is never dropped — the author asked for it by name — so
    // its buildTo stays in the stack and the stale output survives untouched.
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/gone.hbs': 'SECRET DRAFT',
    })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger })
      .page({ view: 'index.hbs' })
      .page({ view: 'gone.hbs' })
      .generate()
    await kiss.complete()
    expect(await site.read('public/gone.html')).toBe('SECRET DRAFT')
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await fs.remove(`${site.src}/pages/gone.hbs`)
    await waitFor(() =>
      logger.error.mock.calls.some(
        ([first]) => first === 'Error rebuilding site',
      ),
    )
    expect(await site.read('public/gone.html')).toBe('SECRET DRAFT')
  })

  it('a replay that throws before re-queuing keeps the last good build, and the next one sweeps it', async () => {
    // The orphan sweep reads "in `previous`, absent from the new stack" as
    // stale. That only holds once the pages have been re-queued: a replay that
    // threw before the page loop has an empty stack because it failed, not
    // because the site shrank, so sweeping on it would delete the whole build
    // under a dev server that is still serving it. The paths are carried to
    // the next replay instead — dropping them stranded the deleted page's
    // output on disk for the life of the process, since every later replay
    // snapshots `previous` from a stack that no longer mentions it.
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/gone.hbs': 'SECRET DRAFT',
    })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, dev: true, logger })
      .scan()
      .generate()
    await kiss.complete()
    await watcherReady(kiss)

    vi.spyOn(kiss, 'registerPartials').mockImplementationOnce(() => {
      throw new Error('boom')
    })
    await fs.remove(`${site.src}/pages/gone.hbs`)
    await waitFor(() =>
      logger.error.mock.calls.some(
        ([first]) => first === 'Error rebuilding site',
      ),
    )
    await rebuildSettled()

    expect(await site.exists('public/index.html')).toBe(true)
    expect(await site.exists('public/gone.html')).toBe(true)

    await requestReplay(stateOf(kiss))
    await rebuildSettled()

    expect(await site.exists('public/gone.html')).toBe(false)
    expect(await site.exists('public/gone.json')).toBe(false)
    expect(await site.read('public/index.html')).toContain('home')
  })

  it('a replay that fails while rendering still sweeps the pages it dropped', async () => {
    // The other side of the gate above: once the pages are re-queued, every
    // one of them has a buildTo in the stack (`preparePage` runs before the
    // render), so `previous` minus the stack is genuinely stale even though
    // the rebuild went on to fail. Deleting the partial fails index's render;
    // deleting the view drops gone from the registrations entirely.
    site = await makeSite({
      'src/pages/index.hbs': 'PAGE[{{> foo}}]',
      'src/pages/gone.hbs': 'SECRET DRAFT',
      'src/partials/foo.hbs': 'FOO',
    })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('PAGE[FOO]')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await fs.remove(`${site.src}/partials/foo.hbs`)
    await fs.remove(`${site.src}/pages/gone.hbs`)
    await waitFor(async () => !(await site.exists('public/gone.html')))
    await rebuildSettled()

    expect(logger.error).toHaveBeenCalledWith(
      'Error rebuilding site',
      expect.anything(),
    )
    // Never rewritten, so never removed: index kept its buildTo in the stack.
    expect(await site.read('public/index.html')).toBe('PAGE[FOO]')
  })

  it('adding a page view to a scanned site builds it on the next rebuild', async () => {
    // Flipped by W1-2b: a replay used to re-run only `registry.registrations` — the
    // page list `.scan()` produced when it ran — so a view created while
    // watching was in no registration and never built. `.scan()` is now
    // remembered and re-run at the start of every replay.
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/pages/new.hbs', 'new page')
    // The content, not the existence: `fs.outputFile` creates the file before
    // it writes, so waiting on existence alone can read it back empty.
    await waitFor(
      async () =>
        (await site.exists('public/new.html')) &&
        (await site.read('public/new.html')) === 'new page',
    )
    expect(await site.read('public/new.html')).toBe('new page')
    expect(await site.read('public/index.html')).toBe('home')
  })

  it('does not double-register a view that .page() already took when .scan() follows it', async () => {
    // `.scan()`'s dedupe used to filter against `build.stack`, which is still empty
    // during a synchronous `.page(…).scan()` chain (pages are queued, not
    // prepared), so the same view was registered twice and the second one was
    // rejected by `preparePage`'s buildTo dedupe with an error. It now checks
    // `registry.registrations`, which is written synchronously by `page()`.
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    const logger = { ...silentLogger, error: vi.fn() }
    kiss = new Kiss({ folders: site.folders, logger })
      .page({ view: 'index.hbs' })
      .scan()
      .generate()
    await kiss.complete()
    expect(logger.error).not.toHaveBeenCalledWith(
      'Page already processed',
      expect.anything(),
    )
    expect(stateOf(kiss).build.stack).toHaveLength(1)
    expect(stateOf(kiss).registry.registrations).toHaveLength(1)
    expect(await site.read('public/index.html')).toBe('home')
  })

  it('adding a page view to an explicitly registered site does nothing', async () => {
    // Not a bug: a page built via `.page({ view })` is never auto-discovered
    // (no `.scan()` was run), so a new file on disk was never going to be
    // registered regardless of the watcher's `add`-event handling. This
    // documents that half of the behaviour as correct, unlike the previous test.
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/pages/new.hbs', 'new page')
    await sleep(1200)
    expect(await site.exists('public/new.html')).toBe(false)
  })

  it('an atomic save (unlink then add) of a registered page view re-renders it', async () => {
    // On this filesystem chokidar coalesces a write-tmp-then-rename-over-target
    // save into a single `change` event on the target path (not a separate
    // unlink+add), so it matches the stack entry by `view` and goes through
    // the normal rebuildPage path today — it does not exercise B3's
    // deleted-view fallback. Recorded here so a future change to that
    // coalescing (or to how renames are detected) is caught.
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('v1')
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    const target = `${site.src}/pages/index.hbs`
    const tmp = `${site.src}/pages/.index.hbs.tmp`
    await fs.outputFile(tmp, 'v2')
    await fs.rename(tmp, target)

    await waitFor(async () => (await site.read('public/index.html')) === 'v2')
  })

  it('close() waits for an in-flight rebuild before resolving', async () => {
    // Flipped by the B6 fix (planning/reviews/2026-09-05-v2-engine-review.md):
    // close() used to close the watcher and dev server without ever waiting on
    // the rebuild queue, so a replay requested just before close() kept running
    // — and writing to the build dir — after close() had resolved. close() now
    // quiesces: nothing is written, and nothing is logged, once it returns.
    vi.stubGlobal('fetch', async () => {
      await sleep(300)
      return { ok: true, json: async () => ({ title: 'remote' }) }
    })
    site = await makeSite({ 'src/pages/index.hbs': '{{title}}' })
    const { logger, afterClose } = recordingLogger()
    kiss = new Kiss({ folders: site.folders, logger })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate()
    await kiss.complete()

    requestReplay(stateOf(kiss)) // fire-and-forget, exactly as rebuildSite does
    await sleep(50) // replay is now mid-fetch
    await kiss.close()

    // Remove the build dir, as a deploy/clean step racing the shutdown might:
    // an orphaned replay would resurrect it once its write landed.
    await fs.remove(site.build)
    afterClose.on = true
    await sleep(800) // longer than the in-flight fetch would have taken
    expect(await site.exists('public')).toBe(false)
    expect(afterClose.calls).toEqual([])
  })
})

describe('rebuild queue', () => {
  // One in-flight slot and one pending slot. A slow remote model keeps the
  // first run in flight long enough to fill the pending slot deliberately.
  const slowModelSite = async () => {
    vi.stubGlobal('fetch', async () => {
      await sleep(150)
      return { ok: true, json: async () => ({ title: 'remote' }) }
    })
    site = await makeSite({ 'src/pages/index.hbs': '{{title}}' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate()
    await kiss.complete()
    const entry = stateOf(kiss).build.stack[0]
    return { entry, rendered: vi.spyOn(entry.page, 'generate') }
  }
  const drained = () =>
    waitFor(
      () =>
        !stateOf(kiss).watch.inFlight &&
        !stateOf(kiss).watch.pendingReplay &&
        stateOf(kiss).watch.pendingTargets.size === 0,
    )

  it('a replay supersedes a scoped rebuild waiting in the queue', async () => {
    const { entry, rendered } = await slowModelSite()

    const a = requestReplay(stateOf(kiss)) // occupies the in-flight slot
    await sleep(20)
    requestRebuild(stateOf(kiss), [entry])
    expect(stateOf(kiss).watch.pendingTargets.size).toBe(1)
    requestReplay(stateOf(kiss))
    expect(stateOf(kiss).watch.pendingTargets.size).toBe(0)
    expect(stateOf(kiss).watch.pendingReplay).toBe(true)

    await a
    await drained()
    expect(rendered).not.toHaveBeenCalled()
    expect(await site.read('public/index.html')).toBe('remote')
  })

  it('coalesces two scoped rebuilds of the same entry into one re-render', async () => {
    // The in-flight slot is filled by a scoped rebuild rather than a replay:
    // a replay would discard the stack this entry belongs to, and `rebuildEntries`
    // then skips it as a stale target — correct, but it would leave nothing
    // for the coalescing this test is about to be visible in.
    const { entry, rendered } = await slowModelSite()

    const a = requestRebuild(stateOf(kiss), [entry]) // occupies the in-flight slot
    requestRebuild(stateOf(kiss), [entry])
    requestRebuild(stateOf(kiss), [entry])
    expect(stateOf(kiss).watch.pendingTargets.size).toBe(1)

    await a
    await drained()
    expect(rendered).toHaveBeenCalledTimes(2) // the in-flight run, then one
  })

  it('ignores a scoped rebuild requested while a replay is pending', async () => {
    const { entry, rendered } = await slowModelSite()

    const a = requestReplay(stateOf(kiss)) // occupies the in-flight slot
    await sleep(20)
    const b = requestReplay(stateOf(kiss)) // fills the pending slot
    expect(b).toBe(a)
    requestRebuild(stateOf(kiss), [entry])
    expect(stateOf(kiss).watch.pendingTargets.size).toBe(0)

    await a
    await drained()
    expect(rendered).not.toHaveBeenCalled()
  })

  it('starts nothing once close() has been called', async () => {
    const { entry, rendered } = await slowModelSite()
    await kiss.close()

    requestReplay(stateOf(kiss))
    requestRebuild(stateOf(kiss), [entry])
    expect(stateOf(kiss).watch.inFlight).toBeNull()
    await sleep(100)
    expect(rendered).not.toHaveBeenCalled()
  })
})

describe('partial and layout fast path', () => {
  const drained = () =>
    waitFor(
      () =>
        !stateOf(kiss).watch.inFlight &&
        !stateOf(kiss).watch.pendingReplay &&
        stateOf(kiss).watch.pendingTargets.size === 0,
    )

  it('re-renders the whole stack on a partial edit without re-resolving models', async () => {
    // The point of the fast path: a partial cannot change the page set or any
    // page's options, so the models — a network round trip each — are not
    // re-resolved, only the templates re-rendered.
    let fetches = 0
    vi.stubGlobal('fetch', async () => {
      fetches++
      return { ok: true, json: async () => ({ title: 'remote' }) }
    })
    site = await makeSite({
      'src/pages/index.hbs': '[{{> foo}}]{{title}}',
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toBe('[V1]remote')
    expect(fetches).toBe(1)

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/foo.hbs', 'V2')
    await waitFor(
      async () => (await site.read('public/index.html')) === '[V2]remote',
    )
    await sleep(300)
    expect(fetches).toBe(1)
  })

  it('upgrades a partial edit that arrives mid-rebuild to a full replay', async () => {
    // Whether the in-flight run had already re-read the edited file is a race
    // nobody can reason about, so the pessimistic answer is the right one.
    let fetches = 0
    vi.stubGlobal('fetch', async () => {
      fetches++
      await sleep(150)
      return { ok: true, json: async () => ({ title: 'remote' }) }
    })
    site = await makeSite({
      'src/pages/index.hbs': '[{{> foo}}]{{title}}',
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs', model: 'http://models.test/index.json' })
      .generate()
    await kiss.complete()
    expect(fetches).toBe(1)

    const a = requestReplay(stateOf(kiss)) // occupies the in-flight slot
    await sleep(20)
    await site.touch('src/partials/foo.hbs', 'V2')
    handleChange(stateOf(kiss), 'change', `${site.src}/partials/foo.hbs`)
    expect(stateOf(kiss).watch.pendingReplay).toBe(true)
    expect(stateOf(kiss).watch.pendingTargets.size).toBe(0)

    await a
    await drained()
    expect(fetches).toBe(3) // initial build, the in-flight replay, the upgrade
    expect(await site.read('public/index.html')).toBe('[V2]remote')
  })

  it('re-renders only the pages that rendered the edited partial', async () => {
    site = await makeSite({
      'src/pages/uses.hbs': '[{{> foo}}]',
      'src/pages/other.hbs': 'other',
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    const before = (await fs.stat(`${site.build}/other.html`)).mtimeMs

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/foo.hbs', 'V2')
    await waitFor(async () => (await site.read('public/uses.html')) === '[V2]')
    await drained()
    await sleep(300)
    // Untouched output, not merely unchanged content: the other page was
    // never re-rendered.
    expect((await fs.stat(`${site.build}/other.html`)).mtimeMs).toBe(before)
    expect(await site.read('public/other.html')).toBe('other')
  })

  it('falls back to every page, and says so, for a partial no page has rendered', async () => {
    const notices = []
    const logger = {
      ...silentLogger,
      notice: (...args) => notices.push(args.join(' ')),
    }
    site = await makeSite({
      'src/pages/a.hbs': 'A',
      'src/pages/b.hbs': 'B',
      'src/partials/unused.hbs': 'U1',
    })
    kiss = new Kiss({ folders: site.folders, logger }).scan().generate()
    await kiss.complete()
    const a = (await fs.stat(`${site.build}/a.html`)).mtimeMs
    const b = (await fs.stat(`${site.build}/b.html`)).mtimeMs

    kiss.watch({ entry: null })
    await watcherReady(kiss)
    await site.touch('src/partials/unused.hbs', 'U2')
    await waitFor(
      async () => (await fs.stat(`${site.build}/b.html`)).mtimeMs > b,
    )
    await drained()
    expect((await fs.stat(`${site.build}/a.html`)).mtimeMs).toBeGreaterThan(a)
    expect(notices.some((n) => n.includes('unused'))).toBe(true)
  })

  it('stops re-rendering a page that stopped using the partial', async () => {
    site = await makeSite({
      'src/pages/p.hbs': '[{{> foo}}]',
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    kiss.watch({ entry: null })
    await watcherReady(kiss)

    await site.touch('src/pages/p.hbs', 'plain')
    await waitFor(async () => (await site.read('public/p.html')) === 'plain')
    await drained()
    const after = (await fs.stat(`${site.build}/p.html`)).mtimeMs

    await site.touch('src/partials/foo.hbs', 'V2')
    await sleep(500)
    await drained()
    expect((await fs.stat(`${site.build}/p.html`)).mtimeMs).toBe(after)
  })

  it('skips a queued rebuild target the stack no longer holds', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    kiss = new Kiss({ folders: site.folders, logger: tracing })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()
    const stale = stateOf(kiss).build.stack[0]
    const rendered = vi.spyOn(stale.page, 'generate')

    await requestReplay(stateOf(kiss)) // the replay discards the stack `stale` is from
    await drained()
    expect(stateOf(kiss).build.stack[0]).not.toBe(stale)

    await requestRebuild(stateOf(kiss), [stale])
    await drained()
    expect(rendered).not.toHaveBeenCalled()
  })
})

describe('live reload', () => {
  // The browser is told once per settled rebuild rather than once per file
  // written (finding F-E4): livereload no longer watches the build folder, so
  // a reload can no longer arrive while the rebuild is still writing pages.

  // Everything below starts from the initial build's own reload, which has to
  // be waited for rather than assumed: it is issued when the first build
  // settles, which is not necessarily before complete() resolves.
  const afterInitialReload = async () => {
    await waitFor(() => dev.refresh.mock.calls.length > 0)
    dev.refresh.mockClear()
  }

  it('reloads once when the first build settles', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    await waitFor(() => dev.refresh.mock.calls.length === 1)
    await sleep(150)
    expect(dev.refresh).toHaveBeenCalledTimes(1)
  })

  it('reloads once for a partial edit that re-renders every page, after all of them are written', async () => {
    const views = ['a', 'b', 'c', 'd']
    site = await makeSite({
      ...Object.fromEntries(
        views.map((v) => [`src/pages/${v}.hbs`, '[{{> foo}}]']),
      ),
      'src/partials/foo.hbs': 'V1',
    })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    await watcherReady(kiss)
    await afterInitialReload()

    // Read inside the spy: the point of the fix is that no reload is sent
    // before every page carries the new content.
    const seen = []
    dev.refresh.mockImplementation(() => {
      seen.push(
        views.map((v) => fs.readFileSync(`${site.build}/${v}.html`, 'utf8')),
      )
    })

    await site.touch('src/partials/foo.hbs', 'V2')
    await waitFor(async () => (await site.read('public/d.html')) === '[V2]')
    await rebuildSettled()

    expect(dev.refresh).toHaveBeenCalledTimes(1)
    expect(seen).toEqual([views.map(() => '[V2]')])
  })

  it('reloads once for a page-template edit', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'v1' })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    await watcherReady(kiss)
    await afterInitialReload()

    await site.touch('src/pages/index.hbs', 'v2')
    await waitFor(async () => (await site.read('public/index.html')) === 'v2')
    await rebuildSettled()
    expect(dev.refresh).toHaveBeenCalledTimes(1)
  })

  it('reloads once for a model edit, which replays the whole site', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{title}}',
      'src/models/index.json': '{ "title": "m1" }',
    })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    await watcherReady(kiss)
    await afterInitialReload()

    await site.touch('src/models/index.json', '{ "title": "m2" }')
    await waitFor(async () => (await site.read('public/index.html')) === 'm2')
    await rebuildSettled()
    expect(dev.refresh).toHaveBeenCalledTimes(1)
  })

  it('reloads once for a stylesheet edit, naming the built CSS file', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'v1',
      'src/assets/css/main.css': 'body { color: red }',
    })
    kiss = new Kiss({ folders: site.folders, dev: true, logger: tracing })
      .scan()
      .generate()
    await kiss.complete()
    await watcherReady(kiss)
    await afterInitialReload()

    await site.touch('src/assets/css/main.css', 'body { color: blue }')
    await waitFor(() => dev.refresh.mock.calls.length > 0)
    await sleep(150)
    expect(dev.refresh).toHaveBeenCalledTimes(1)
    // Named rather than a bare page reload: livereload swaps a stylesheet in
    // place, keeping the page's state.
    expect(dev.refresh.mock.calls[0][0].replace(/\\/g, '/')).toMatch(
      /public\/css\/main\.css$/,
    )
    expect(await site.read('public/css/main.css')).toContain('blue')
  })
})

describe('dependency graph dump', () => {
  it('writes dependency-graph.json in verbose dev mode, partial to pages', async () => {
    site = await makeSite({
      'src/pages/a.hbs': '{{> foo}}',
      'src/pages/b.hbs': '{{> foo}}{{> bar}}',
      'src/partials/foo.hbs': 'F',
      'src/partials/bar.hbs': 'B',
    })
    kiss = new Kiss({
      folders: site.folders,
      logger: tracing,
      dev: true,
      verbose: true,
      port: 0,
      livereloadPort: 0,
    })
      .scan()
      .generate()
    await kiss.complete()
    const dump = JSON.parse(await site.read('public/dependency-graph.json'))
    expect(dump).toEqual({
      bar: [`${site.build}/b.html`],
      foo: [`${site.build}/a.html`, `${site.build}/b.html`],
    })
  })
})
