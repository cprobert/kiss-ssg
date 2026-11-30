import { describe, it, expect, vi, afterEach } from 'vitest'
import path from 'node:path'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'
import {
  builtAssetPath,
  handleChange,
  reload,
  replaySession,
  requestRebuild,
  requestReplay,
  runRebuildQueue,
} from '../../lib/rebuild.js'

const silent = () => ({ info: vi.fn(), notice: vi.fn(), debug: vi.fn() })

// The queue's own part of the state, with nothing pending.
const watchPart = (inFlight = null) => ({
  inFlight,
  pendingReplay: false,
  pendingTargets: new Set(),
  pendingAssets: new Map(),
})

describe('the rebuild queue', () => {
  // A run already in flight, so a request only fills the pending slot and
  // hands back that run: these tests are about what is requested, not about
  // rebuilding.
  const queue = () => {
    const inFlight = Promise.resolve()
    return {
      state: { lifecycle: { closing: false }, watch: watchPart(inFlight) },
      inFlight,
    }
  }

  // The other cases hold a run in flight; this one starts from an idle queue,
  // so a request that only filled the slot and never started a run fails it.
  it('a replay requested on an idle queue starts a run and hands it back', async () => {
    const state = {
      lifecycle: { closing: false },
      watch: watchPart(),
      site: { logger: { error: vi.fn(), warn: vi.fn() } },
      build: { promises: [], generating: [] },
    }
    const run = requestReplay(state)
    expect(run).toBeInstanceOf(Promise)
    expect(state.watch.inFlight).toBe(run)
    expect(state.watch.pendingReplay).toBe(false)
    // This fake has no parts past `build`, so the replay itself fails, and the
    // run reports it rather than rejecting.
    await run
    expect(state.site.logger.error).toHaveBeenCalledWith(
      'Error rebuilding site',
      expect.any(String),
    )
    expect(state.watch.inFlight).toBe(null)
  })

  it('a replay supersedes every scoped target', () => {
    const { state, inFlight } = queue()
    state.watch.pendingTargets.add('a')
    expect(requestReplay(state)).toBe(inFlight)
    expect(state.watch.pendingReplay).toBe(true)
    expect(state.watch.pendingTargets.size).toBe(0)
  })

  it('a scoped request is dropped while a replay is pending, and kept otherwise', () => {
    const { state } = queue()
    requestRebuild(state, ['a'])
    expect([...state.watch.pendingTargets]).toEqual(['a'])
    state.watch.pendingReplay = true
    requestRebuild(state, ['b'])
    expect([...state.watch.pendingTargets]).toEqual(['a'])
  })

  it('hands back the run in flight rather than starting a second', () => {
    const inFlight = Promise.resolve()
    const state = { watch: { ...watchPart(inFlight), pendingReplay: true } }
    expect(runRebuildQueue(state)).toBe(inFlight)
  })

  it('starts nothing once closing, or with nothing pending', async () => {
    const pending = (closed = false) => ({
      lifecycle: { closing: closed },
      watch: watchPart(),
    })
    const closing = pending(true)
    closing.watch.pendingReplay = true
    await runRebuildQueue(closing)
    expect(closing.watch.inFlight).toBe(null)
    const idle = pending()
    await runRebuildQueue(idle)
    expect(idle.watch.inFlight).toBe(null)
  })
})

describe('handleChange', () => {
  // Closing, so the queue starts nothing and each request stays in the
  // pending slot to be read.
  const site = () => {
    const page = {
      view: 'about.hbs',
      buildTo: 'public/about.html',
      page: { view: 'about.hbs' },
    }
    const state = {
      site: {
        config: {
          folders: {
            pages: 'src/pages',
            partials: 'src/partials',
            layouts: 'src/layouts',
            models: 'src/models',
            controllers: 'src/controllers',
            helpers: 'helpers',
          },
        },
        logger: silent(),
      },
      lifecycle: { closing: true },
      build: { stack: [page] },
      watch: watchPart(),
    }
    return { state, page }
  }

  it('replays for anything new, and for a deleted page view', () => {
    const { state } = site()
    // A replay clears the scoped targets, so an empty set after the fact
    // cannot tell "no scoped rebuild was asked for" from "one was, then
    // superseded". Every target ever added is recorded instead.
    const added = []
    state.watch.pendingTargets.add = (entry) => {
      added.push(entry)
      return Set.prototype.add.call(state.watch.pendingTargets, entry)
    }
    handleChange(state, 'add', 'src/pages/new.hbs')
    expect(state.watch.pendingReplay).toBe(true)
    state.watch.pendingReplay = false
    handleChange(state, 'unlink', 'src/pages/about.hbs')
    expect(state.watch.pendingReplay).toBe(true)
    expect(added).toEqual([])
  })

  it('re-renders only the matching page for an edit to its view', () => {
    const { state, page } = site()
    handleChange(state, 'change', 'src/pages/about.hbs')
    expect([...state.watch.pendingTargets]).toEqual([page])
    expect(state.watch.pendingReplay).toBe(false)
  })

  it('replays for a model edit, without asking for a restart', () => {
    const { state } = site()
    handleChange(state, 'change', 'src/models/about.json')
    expect(state.watch.pendingReplay).toBe(true)
    expect(state.site.logger.notice).not.toHaveBeenCalledWith(
      expect.stringMatching(/restart/),
    )
  })

  it('says a module the script imports needs a restart', () => {
    const { state } = site()
    handleChange(state, 'change', 'src/lib/format.js')
    expect(state.watch.pendingReplay).toBe(true)
    expect(state.site.logger.notice).toHaveBeenCalledWith(
      expect.stringMatching(/restart to pick the change up/),
    )
  })
})

describe('builtAssetPath', () => {
  const instance = (lookup = () => undefined) => ({
    assets: {
      manifest: { lookup },
      defaultCopy: {
        sourceDir: path.resolve('/site/src/assets'),
        targetDir: path.resolve('/site/public'),
        directory: path.resolve('/site'),
      },
    },
  })

  it('names the built file, with a stylesheet compiled to .css', () => {
    expect(builtAssetPath(instance(), 'src/assets/css/site.scss')).toBe(
      path.resolve('/site/public/css/site.css'),
    )
    expect(builtAssetPath(instance(), 'src/assets/img/logo.png')).toBe(
      path.resolve('/site/public/img/logo.png'),
    )
  })

  it('names the hashed file under a renaming policy', () => {
    const state = instance((name) =>
      name === 'css/site.css' ? 'css/site.a1b2c3d4.css' : undefined,
    )
    expect(builtAssetPath(state, 'src/assets/css/site.scss')).toBe(
      path.resolve('/site/public/css/site.a1b2c3d4.css'),
    )
  })

  it('is the root when there is no asset copy to name', () => {
    const state = { assets: { defaultCopy: { sourceDir: null } } }
    expect(builtAssetPath(state, 'x.css')).toBe('/')
  })
})

// A model that cannot be resolved is a build failure, and a replay drops every
// failure it does not carry (`failures.carried`: a stylesheet, the helpers, the
// dev server). So a model file missing on the first build and saved before the
// next replay clears the failure with no code of its own; carrying it would
// leave the build red with the page built.
describe('replaySession and a model failure', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
    site = null
  })

  it('clears once the missing model file is restored', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'ok',
      'src/pages/about.hbs': '{{model.title}}',
    })
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, error: vi.fn() },
    })
      .page({ view: 'index.hbs', model: {} })
      .page({ view: 'about.hbs', model: 'about.json' })
      .generate()
    await expect(kiss.complete()).rejects.toThrow('1 build failure: about.hbs')
    expect(kiss.report().ok).toBe(false)

    await site.touch('src/models/about.json', '{ "title": "About us" }')
    await replaySession(stateOf(kiss))
    expect(kiss.report().failures).toEqual([])
    expect(kiss.report().ok).toBe(true)
    expect(await site.read('public/about.html')).toBe('About us')
  })
})

describe('reload', () => {
  it('does nothing without a dev server, and never throws for a dead socket', () => {
    expect(() =>
      reload({ site: { logger: silent() }, watch: { devServer: null } }),
    ).not.toThrow()
    const refresh = vi.fn(() => {
      throw new Error('socket gone')
    })
    const state = {
      site: { logger: silent() },
      watch: { devServer: { refresh } },
    }
    expect(() => reload(state)).not.toThrow()
    expect(refresh).toHaveBeenCalledWith('/')
    expect(state.site.logger.debug).toHaveBeenCalled()
  })
})
