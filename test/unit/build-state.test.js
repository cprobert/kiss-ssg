import { describe, it, expect } from 'vitest'
import {
  bindState,
  carry,
  clearPageFailure,
  createBuildState,
  drain,
  freshBuild,
  recordPageFailure,
  resetBuild,
  stateOf,
} from '../../lib/build-state.js'
import { DependencyGraph } from '../../lib/dependency-graph.js'

describe('createBuildState', () => {
  const config = { folders: { build: 'public' } }
  const api = {}
  const run = { mode: 'check', owner: null }

  it('starts every field of every part at its initial value', () => {
    expect(createBuildState({ config, api, run })).toEqual({
      site: {
        config,
        logger: null,
        handlebars: null,
        verbose: false,
        api,
        run: { mode: 'check', owner: null },
        checkMode: false,
        ownsFolder: true,
        keepFolder: false,
        helpersExplicit: false,
        imageCacheDir: null,
      },
      lifecycle: {
        started: false,
        closing: false,
        drainDepth: 0,
        generateRequested: false,
      },
      extensions: {
        images: { outputs: new Set() },
        packages: { devNoticed: false },
        consent: { bannerTexts: new Map() },
      },
      staging: {
        stagingDir: null,
        oldDir: null,
        buildTarget: null,
        settled: false,
        promotedFrom: null,
      },
      failures: {
        list: [],
        reported: false,
        carried: new WeakSet(),
        byPage: new WeakMap(),
      },
      registry: {
        registrations: [],
        directories: new WeakMap(),
        scanned: new WeakSet(),
        scanning: false,
        scanRequested: false,
        replaying: false,
        seq: 0,
        requests: { sitemap: null, llms: null, feed: null, robots: null },
      },
      render: {
        graph: expect.any(DependencyGraph),
        imageIndex: {
          record: expect.any(Function),
          variants: expect.any(Function),
          pagesUsing: expect.any(Function),
          reset: expect.any(Function),
        },
        partialNames: [],
        transformFailures: new Map(),
        siteHelpers: [],
        builtinHelperNames: [],
        helpersReady: expect.any(Promise),
        transformsReady: expect.any(Promise),
      },
      assets: {
        outputs: null,
        manifest: null,
        defaultCopy: null,
        copySources: new Set(),
        pipeline: null,
        sassFailures: new Map(),
        copies: new Map(),
        restorable: new Map(),
      },
      build: {
        stack: [],
        promises: [],
        generating: [],
        callbacks: [],
        assetQueue: expect.any(Promise),
        idIndex: null,
        idNoticed: new Set(),
        startedAt: expect.any(Number),
        debugWritten: false,
        finishedAt: null,
        report: null,
        pipelineResults: [],
        paths: {
          sitemap: null,
          llms: null,
          feed: null,
          redirects: null,
          redirectsJson: null,
        },
        redirectsFormats: [],
        redirectsFiles: [],
        results: {
          links: null,
          audit: null,
          robots: null,
          redirects: null,
          aikb: null,
        },
        extensions: {
          purge: { run: null, result: null },
          images: { run: null, result: null },
          hosting: {
            runs: { redirects: null, cacheHeaders: null },
            cacheHeaders: null,
            redirectsUnset: false,
          },
          packages: { run: null, result: null },
          consent: { registry: null, client: null, clientName: null },
        },
      },
      watch: {
        watcher: null,
        devServer: null,
        inFlight: null,
        pendingReplay: false,
        pendingTargets: new Set(),
        pendingAssets: new Map(),
        unswept: [],
      },
    })
  })

  it('gives each state its own build part, and freshBuild a new one each call', () => {
    const one = createBuildState({ config, api, run })
    const two = createBuildState({ config, api, run })
    expect(one.build).not.toBe(two.build)
    expect(one.render.graph).not.toBe(two.render.graph)
    expect(one.render.imageIndex).not.toBe(two.render.imageIndex)
    const a = freshBuild()
    const b = freshBuild()
    expect(a).toEqual({
      ...b,
      startedAt: a.startedAt,
      assetQueue: a.assetQueue,
    })
    expect(a.stack).not.toBe(b.stack)
    expect(a.idNoticed).not.toBe(b.idNoticed)
    expect(a.paths).not.toBe(b.paths)
    expect(a.results).not.toBe(b.results)
    expect(a.extensions.hosting.runs).not.toBe(b.extensions.hosting.runs)
  })

  it('keeps a frozen copy of the run request, never the request itself', () => {
    const state = createBuildState({ config, api, run })
    expect(Object.isFrozen(state.site.run)).toBe(true)
    expect(state.site.run).not.toBe(run)
    expect(Object.isFrozen(run)).toBe(false)
  })
})

describe('resetBuild', () => {
  it('puts every build field back at its fresh value, in place, and leaves the other parts alone', async () => {
    const state = createBuildState({ config: {}, api: {}, run: {} })
    const calls = []
    state.assets.outputs = { beginPages: () => calls.push('beginPages') }
    state.render.graph.clear = () => calls.push('graph.clear')
    state.render.imageIndex.reset = () => calls.push('imageIndex.reset')
    // Every build field changed, nested ones included.
    const changed = (value) =>
      value === null
        ? 'changed'
        : Array.isArray(value)
          ? ['changed']
          : value instanceof Set
            ? new Set(['changed'])
            : value instanceof Promise
              ? new Promise(() => {})
              : typeof value === 'number'
                ? -1
                : typeof value === 'boolean'
                  ? !value
                  : 'changed'
    for (const [key, value] of Object.entries(state.build))
      state.build[key] =
        value && value.constructor === Object
          ? Object.fromEntries(
              Object.keys(value).map((name) => [name, 'changed']),
            )
          : changed(value)
    const build = state.build
    const other = {
      failures: state.failures,
      list: [{ view: 'x' }],
      lifecycle: { ...state.lifecycle, drainDepth: 2 },
      staging: { ...state.staging, settled: true },
    }
    state.failures.list = other.list
    state.lifecycle = other.lifecycle
    state.staging = other.staging
    state.registry.seq = 7
    const before = Date.now()

    resetBuild(state)

    expect(state.build).toBe(build)
    // Every key but the clock reading and the queue, which `toEqual` cannot
    // tell apart from the never-settling one it replaced.
    expect({ ...state.build, startedAt: 0, assetQueue: null }).toEqual({
      ...freshBuild(),
      startedAt: 0,
      assetQueue: null,
    })
    expect(state.build.startedAt).toBeGreaterThanOrEqual(before)
    const queue = await Promise.race([
      state.build.assetQueue.then(() => 'settled'),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
    ])
    expect(queue).toBe('settled')
    expect(calls).toEqual(['beginPages', 'graph.clear', 'imageIndex.reset'])
    expect(state.failures).toBe(other.failures)
    expect(state.failures.list).toBe(other.list)
    expect(state.lifecycle).toBe(other.lifecycle)
    expect(state.lifecycle.drainDepth).toBe(2)
    expect(state.registry.seq).toBe(7)
    expect(state.staging).toBe(other.staging)
    expect(state.staging.settled).toBe(true)
  })
})

describe('the failure ledger', () => {
  const fresh = () => createBuildState({ config: {}, api: {}, run: {} })

  it('carry marks the very object and hands it back', () => {
    const state = fresh()
    const failure = { view: '<x>', buildTo: null, error: new Error('x') }
    expect(carry(state, failure)).toBe(failure)
    expect(state.failures.carried.has(failure)).toBe(true)
    expect(state.failures.carried.has({ ...failure })).toBe(false)
  })

  it('a page failure is owned by its entry, and only that entry clears it', () => {
    const state = fresh()
    const one = { view: 'same.hbs', buildTo: 'public/a.html' }
    const two = { view: 'same.hbs', buildTo: 'public/b.html' }
    const error = new Error('boom')
    recordPageFailure(state, one, error)
    recordPageFailure(state, two, error)
    expect(state.failures.list).toEqual([
      { view: 'same.hbs', buildTo: 'public/a.html', error },
      { view: 'same.hbs', buildTo: 'public/b.html', error },
    ])
    clearPageFailure(state, one)
    expect(state.failures.list).toEqual([
      { view: 'same.hbs', buildTo: 'public/b.html', error },
    ])
    expect(state.failures.byPage.has(one)).toBe(false)
    // Nothing recorded for it: a no-op.
    clearPageFailure(state, one)
    expect(state.failures.list).toHaveLength(1)
  })
})

describe('drain', () => {
  const later = () => {
    let resolve
    const promise = new Promise((r) => (resolve = r))
    return { promise, resolve }
  }

  it('waits for work queued while it waits', async () => {
    const state = { build: freshBuild() }
    const first = later()
    const second = later()
    state.build.promises.push(first.promise)
    let done = false
    const drained = drain(state).then(() => (done = true))
    // Queued while the drain waits on the first: it must wait for this too.
    first.promise.then(() => state.build.generating.push(second.promise))
    first.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(done).toBe(false)
    second.resolve()
    await drained
    expect(done).toBe(true)
  })

  it('waits for an asset queue replaced while it waits, with no list growing', async () => {
    const state = { build: freshBuild() }
    const first = later()
    const copy = later()
    state.build.promises.push(first.promise)
    let done = false
    const drained = drain(state).then(() => (done = true))
    // A copy replaces the queue rather than pushing: the lengths stay the same.
    first.promise.then(() => (state.build.assetQueue = copy.promise))
    first.resolve()
    await new Promise((r) => setTimeout(r, 0))
    expect(done).toBe(false)
    copy.resolve()
    await drained
    expect(done).toBe(true)
  })

  it('leaves the callbacks out when asked to', async () => {
    const state = { build: freshBuild() }
    state.build.callbacks.push(new Promise(() => {}))
    await drain(state, true)
    const pending = Symbol('pending')
    const raced = await Promise.race([
      drain(state),
      new Promise((r) => setTimeout(() => r(pending), 20)),
    ])
    expect(raced).toBe(pending)
  })
})

describe('stateOf', () => {
  it('finds the state bound to an instance, and none for another', () => {
    const kiss = {}
    const state = createBuildState({ config: {}, api: kiss, run: {} })
    bindState(kiss, state)
    expect(stateOf(kiss)).toBe(state)
    expect(stateOf({})).toBeUndefined()
  })
})
