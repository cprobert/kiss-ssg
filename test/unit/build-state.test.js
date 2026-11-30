import { describe, it, expect } from 'vitest'
import { bindState, createBuildState, stateOf } from '../../lib/build-state.js'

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

describe('stateOf', () => {
  it('finds the state bound to an instance, and none for another', () => {
    const kiss = {}
    const state = createBuildState({ config: {}, api: kiss, run: {} })
    bindState(kiss, state)
    expect(stateOf(kiss)).toBe(state)
    expect(stateOf({})).toBeUndefined()
  })
})
