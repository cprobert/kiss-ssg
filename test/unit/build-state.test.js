import { describe, it, expect } from 'vitest'
import {
  bindState,
  carry,
  clearPageFailure,
  createBuildState,
  recordPageFailure,
  stateOf,
} from '../../lib/build-state.js'

describe('createBuildState', () => {
  const config = { folders: { build: 'public' } }
  const api = {}
  const run = { mode: 'check', owner: null }

  it('starts every field of every part at its initial value', () => {
    expect(createBuildState({ config, api, run })).toEqual({
      site: {
        config,
        logger: null,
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
        packagesDevNoticed: false,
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
      assets: { outputs: null, manifest: null },
    })
  })

  it('keeps a frozen copy of the run request, never the request itself', () => {
    const state = createBuildState({ config, api, run })
    expect(Object.isFrozen(state.site.run)).toBe(true)
    expect(state.site.run).not.toBe(run)
    expect(Object.isFrozen(run)).toBe(false)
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

describe('stateOf', () => {
  it('finds the state bound to an instance, and none for another', () => {
    const kiss = {}
    const state = createBuildState({ config: {}, api: kiss, run: {} })
    bindState(kiss, state)
    expect(stateOf(kiss)).toBe(state)
    expect(stateOf({})).toBeUndefined()
  })
})
