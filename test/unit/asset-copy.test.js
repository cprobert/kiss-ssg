import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import {
  assetCopyKey,
  canonical,
  copyAssetFolder,
} from '../../lib/asset-copy.js'
import { createAssetManifest } from '../../lib/asset-manifest.js'
import { OutputRegistry } from '../../lib/output-registry.js'
import { silentLogger } from '../../lib/logger.js'
import { resolveConfig } from '../../lib/config.js'
import { bindState, stateOf } from '../helpers/state.js'
import { refreshReport } from '../../lib/build-finish.js'

// `copyAssetFolder` calls `refreshReport` directly: stubbed here, as the
// instance's `_refreshReport` was, so a test can see the copy asked for it.
vi.mock('../../lib/build-finish.js', () => ({ refreshReport: vi.fn() }))

let temp
afterEach(async () => {
  if (temp) await fs.remove(temp)
  temp = null
})

const makeTemp = async () =>
  (temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-asset-copy-')))

// The state `copyAssetFolder` reads and writes on a Kiss instance, and no more:
// the fields still on the instance, and the parts of its build state.
const instance = (build) => {
  const kiss = {
    config: resolveConfig({ folders: { src: path.dirname(build), build } }),
    logger: silentLogger,
    _sassFailures: new Map(),
    _assetCopies: new Map(),
    _restorableAssets: new Map(),
  }
  vi.mocked(refreshReport).mockClear()
  bindState(kiss, {
    staging: { stagingDir: null },
    failures: { list: [], carried: new WeakSet() },
    assets: {
      manifest: createAssetManifest(),
      outputs: new OutputRegistry(silentLogger),
      defaultCopy: { targetDir: build },
      copySources: new Set(),
    },
    build: { assetQueue: Promise.resolve(), promises: [] },
  })
  return kiss
}

describe('canonical', () => {
  it('gives a folder the same key before and after it exists', async () => {
    const root = await makeTemp()
    const future = path.join(root, 'vendor')
    const before = canonical(future)
    await fs.ensureDir(future)
    expect(canonical(future)).toBe(before)
  })
})

describe('assetCopyKey', () => {
  it('is null when either half of the copy is missing', () => {
    expect(assetCopyKey(null, 'public')).toBe(null)
    expect(assetCopyKey('src/assets', undefined)).toBe(null)
  })

  it('is one key for two spellings of the same folders', async () => {
    const root = await makeTemp()
    await fs.ensureDir(path.join(root, 'src', 'assets'))
    expect(
      assetCopyKey(path.join(root, 'src', 'assets'), path.join(root, 'out')),
    ).toBe(
      assetCopyKey(
        path.join(root, 'src', '.', 'assets'),
        path.join(root, 'src', '..', 'out'),
      ),
    )
  })
})

describe('copyAssetFolder', () => {
  it('queues registration copies in order and tracks them on build.promises', async () => {
    const root = await makeTemp()
    await fs.outputFile(path.join(root, 'a', 'one.txt'), '1')
    await fs.outputFile(path.join(root, 'b', 'two.txt'), '2')
    const build = path.join(root, 'public')
    const kiss = instance(build)

    const first = copyAssetFolder(kiss, path.join(root, 'a'), build)
    const second = copyAssetFolder(kiss, path.join(root, 'b'), build)

    expect(stateOf(kiss).build.assetQueue).toBe(second)
    expect(stateOf(kiss).build.promises).toEqual([first, second])
    await second
    expect(await fs.readFile(path.join(build, 'one.txt'), 'utf8')).toBe('1')
    expect(await fs.readFile(path.join(build, 'two.txt'), 'utf8')).toBe('2')
  })

  it('keeps a watch copy off build.promises', async () => {
    const root = await makeTemp()
    await fs.outputFile(path.join(root, 'a', 'one.txt'), '1')
    const kiss = instance(path.join(root, 'public'))
    await copyAssetFolder(
      kiss,
      path.join(root, 'a'),
      path.join(root, 'public'),
      true,
    )
    expect(stateOf(kiss).build.promises).toEqual([])
  })

  it('records a stylesheet that will not compile as a failure the copy owns, and clears it when fixed', async () => {
    const root = await makeTemp()
    const source = path.join(root, 'assets')
    const build = path.join(root, 'public')
    await fs.outputFile(path.join(source, 'bad.scss'), 'a { color: ')
    const kiss = instance(build)

    await copyAssetFolder(kiss, source, build)
    const failures = () => stateOf(kiss).failures.list
    expect(failures()).toHaveLength(1)
    expect(failures()[0].view).toMatch(/^<sass: .*\/bad\.scss>$/)
    // A compile error, not a copy that could not run at all.
    expect(failures()[0].error.message).toMatch(/expected/i)
    expect(failures()[0].buildTo).toBe(null)
    const key = assetCopyKey(source, build)
    expect(kiss._sassFailures.get(key)?.has(failures()[0])).toBe(true)
    expect(kiss._assetCopies.get(key)).toEqual({
      sourceDir: source,
      targetDir: build,
    })
    expect(refreshReport).toHaveBeenCalledWith(stateOf(kiss))

    await fs.outputFile(path.join(source, 'bad.scss'), 'a { color: red }')
    await copyAssetFolder(kiss, source, build)
    expect(failures()).toEqual([])
    expect(kiss._sassFailures.has(key)).toBe(false)
    expect(kiss._assetCopies.has(key)).toBe(false)
  })

  it("does not clear another copy's failure for a file of the same name", async () => {
    const root = await makeTemp()
    const build = path.join(root, 'public')
    await fs.outputFile(path.join(root, 'one', 'theme.scss'), 'a { color: ')
    await fs.outputFile(
      path.join(root, 'two', 'theme.scss'),
      'a { color: red }',
    )
    const kiss = instance(build)

    await copyAssetFolder(kiss, path.join(root, 'one'), path.join(build, 'one'))
    await copyAssetFolder(kiss, path.join(root, 'two'), path.join(build, 'two'))
    expect(stateOf(kiss).failures.list).toHaveLength(1)
    expect(stateOf(kiss).failures.list[0].view).toMatch(/one\/theme\.scss>$/)
  })
})
