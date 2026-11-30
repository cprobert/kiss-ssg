import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite, waitFor } from '../helpers/site.js'

// Characterisation tests, not regression tests: each pins what a build does
// today at the start seam (plan 2026-11-29-phase-3-build-state.md § 4) and
// must pass on the base as well as after `start` leaves the constructor.
// `node scripts/red-first.mjs` exiting 1 (passed on the base) is the wanted
// result here.

// The default asset copy's stylesheet, as the build writes it.
const DEFAULT_ASSET = 'css/site.css'

let site
let kiss
let sibling
const cwd = process.cwd()
afterEach(async () => {
  process.chdir(cwd)
  vi.unstubAllEnvs()
  if (kiss) await kiss.close()
  kiss = null
  if (site) await site.cleanup()
  site = null
  if (sibling) await fs.remove(sibling)
  sibling = null
})

// An empty folder beside the site, for a script that changes directory.
const makeSibling = async () =>
  (await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-sibling-'))).replace(
    /\\/g,
    '/',
  )

// Every file under a folder and its bytes, keyed by its relative path.
const snapshot = (dir) => {
  const files = {}
  for (const rel of fs.readdirSync(dir, { recursive: true })) {
    const file = path.join(dir, String(rel))
    if (fs.statSync(file).isFile())
      files[String(rel).replace(/\\/g, '/')] = fs
        .readFileSync(file)
        .toString('base64')
  }
  return files
}

// The default asset copy's entry in the data `complete()` resolves with: the
// copy from the site's assets folder into its build folder. Its `data` is the
// copy's message, a string no model this file passes can be. Matched by shape,
// because the message names each folder relative to the working directory
// when it is inside it (lib/asset-copy.js) and absolute when it is not.
const isDefaultCopy = (entry) =>
  typeof entry?.data === 'string' &&
  /^Copied assets: .*src\/assets to .*public$/.test(entry.data)

describe('the default asset copy is the first entry of the data', () => {
  const files = () => ({
    'src/pages/index.hbs': 'home',
    'src/pages/list.hbs': '{{model.name}}',
    'src/assets/css/site.css': 'body{}',
    'extra/logo.svg': '<svg/>',
  })

  it('when the first call is .copyAssets()', async () => {
    site = await makeSite(files())
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.copyAssets(`${site.root}/extra`, `${site.build}/extra`)
    kiss.page({ view: 'index.hbs' }).generate()
    const data = await kiss.complete()

    expect(data.findIndex(isDefaultCopy)).toBe(0)
    expect(data[1].data).toMatch(/^Copied assets: .*extra to .*public\/extra$/)
    expect(data[2].data).toEqual({})
    expect(data).toHaveLength(3)
  })

  it('when the first call is .page()', async () => {
    site = await makeSite(files())
    const model = { title: 'Home' }
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'index.hbs', model }).generate()
    const data = await kiss.complete()

    expect(data.findIndex(isDefaultCopy)).toBe(0)
    expect(data[1].data).toEqual(model)
    expect(data).toHaveLength(2)
  })

  it('when the first call is .pages()', async () => {
    site = await makeSite(files())
    const model = [{ name: 'a' }, { name: 'b' }]
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.pages({ view: 'list.hbs', model, buildTo: '{{name}}.html' }).generate()
    const data = await kiss.complete()

    expect(data.findIndex(isDefaultCopy)).toBe(0)
    expect(data[1].data).toEqual(model)
    expect(data).toHaveLength(2)
  })
})

describe('a change of directory between new Kiss() and the first call', () => {
  const files = () => ({
    'src/pages/index.hbs': 'home',
    'src/assets/css/site.css': 'body{}',
  })
  // Relative on purpose: absolute folders would make the change of directory
  // irrelevant to where anything goes.
  const relative = { src: './src', build: './public' }

  // Only where the default asset files go. The folders stay relative, so this
  // script's pages are written under the sibling; that is not pinned here.
  it('copies the default assets into the site the instance was made in', async () => {
    site = await makeSite(files())
    sibling = await makeSibling()
    process.chdir(site.root)
    try {
      kiss = new Kiss({ folders: relative, logger: silentLogger })
      process.chdir(sibling)
      kiss.scan().generate()
      await kiss.complete()
    } finally {
      process.chdir(cwd)
    }

    expect(await site.exists(`public/${DEFAULT_ASSET}`)).toBe(true)
    expect(await fs.pathExists(`${sibling}/public/${DEFAULT_ASSET}`)).toBe(
      false,
    )
  })

  it("under cleanBuild: 'atomic', publishes nothing before complete()", async () => {
    site = await makeSite({ ...files(), 'public/published.txt': 'old' })
    sibling = await makeSibling()
    process.chdir(site.root)
    try {
      kiss = new Kiss({
        folders: relative,
        cleanBuild: 'atomic',
        logger: silentLogger,
      })
      process.chdir(sibling)
      let generated = false
      kiss.scan().generate(() => {
        generated = true
      })
      await waitFor(() => generated)
      await kiss.close()
      kiss = null
    } finally {
      process.chdir(cwd)
    }

    expect(await site.read('public/published.txt')).toBe('old')
    expect(await site.exists(`public/${DEFAULT_ASSET}`)).toBe(false)
  })

  it('under a check run request, leaves the build folder as it was', async () => {
    site = await makeSite({ ...files(), 'public/published.txt': 'old' })
    sibling = await makeSibling()
    const before = snapshot(site.build)
    vi.stubEnv('KISS_CHECK', '1')
    process.chdir(site.root)
    try {
      kiss = new Kiss({ folders: relative, logger: silentLogger })
      process.chdir(sibling)
      kiss.scan().generate()
      await kiss.complete()
    } finally {
      process.chdir(cwd)
      vi.unstubAllEnvs()
    }

    expect(snapshot(site.build)).toEqual(before)
  })
})

describe('construction effects a build script relies on', () => {
  it('keeps a file written into the build folder after new Kiss()', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    await site.touch('public/kept.txt', 'mine')
    kiss.scan().generate()
    await kiss.complete()

    expect(await site.read('public/kept.txt')).toBe('mine')
    expect(await site.exists('public/index.html')).toBe(true)
  })

  it("a helper the script registers after an await wins over the site's registrar", async () => {
    site = await makeSite({
      'src/pages/index.hbs': '{{shout}}',
      'helpers/index.js':
        "export function registerHelpers(kiss) { kiss.handlebars.registerHelper('shout', () => 'theirs') }",
    })
    kiss = new Kiss({
      folders: { ...site.folders, helpers: `${site.root}/helpers` },
      logger: silentLogger,
    })
    // Until the registrar has run, so the script's helper is the later one.
    await waitFor(() => kiss.handlebars.helpers.shout !== undefined)
    kiss.handlebars.registerHelper('shout', () => 'mine')
    kiss.scan().generate()
    await kiss.complete()

    expect(await site.read('public/index.html')).toContain('mine')
    expect(await site.read('public/index.html')).not.toContain('theirs')
  })

  it('copies the default assets with no call after new Kiss()', async () => {
    site = await makeSite({ 'src/assets/css/site.css': 'body{color:red}' })
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })

    // Until the copy has finished writing, not merely created, the file.
    const copied = () =>
      site.read(`public/${DEFAULT_ASSET}`).then(
        (text) => text === 'body{color:red}',
        () => false,
      )
    await waitFor(copied)
    expect(await copied()).toBe(true)
  })
})
