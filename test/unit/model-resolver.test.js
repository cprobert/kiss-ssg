import fs from 'fs-extra'
import { inspect } from 'node:util'
import { describe, it, expect, afterEach } from 'vitest'
import {
  readRecordsFromFolder,
  resolveModel,
} from '../../lib/model-resolver.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

let site
afterEach(async () => {
  if (site) await site.cleanup()
})
const deps = (modelsDir, extra = {}) => ({
  modelsDir,
  logger: silentLogger,
  ...extra,
})

// Each record of a folder model with its file, for a model schema to name a
// failing record by (the contract plan's move 4). The data is the folder
// model's own array, and a file holding `null` drops its name with it.
describe('readRecordsFromFolder', () => {
  it('pairs each record with its file, a null file dropped with its name', async () => {
    site = await makeSite({
      'm/blog/a.json': { t: 'a' },
      'm/blog/b.json': 'null',
      'm/blog/c.json': { t: 'c' },
    })
    const dir = `${site.root}/m`
    const records = readRecordsFromFolder(dir, 'blog')
    expect(records).toEqual([
      { file: 'blog/a.json', data: { t: 'a' } },
      { file: 'blog/c.json', data: { t: 'c' } },
    ])
    expect(readRecordsFromFolder(dir, 'missing')).toEqual([])
  })
})

describe('resolveModel', () => {
  it('reads a json file relative to modelsDir', async () => {
    site = await makeSite({ 'm/a.json': { x: 1 } })
    await expect(
      resolveModel('a.json', deps(`${site.root}/m`)),
    ).resolves.toEqual({ id: 'a.json', data: { x: 1 } })
  })

  // The page is not skipped: a model that cannot be resolved fails the build
  // (`lib/page-registry.js`), so the message says what is wrong, not what kiss
  // did about it.
  it('rejects a missing json file, naming it as not found', async () => {
    site = await makeSite({})
    await expect(
      resolveModel('nope.json', deps(`${site.root}/m`)),
    ).rejects.toThrow('Model not found: nope.json')
  })

  it('says a same-named .json exists when a missing model folder is asked for', async () => {
    site = await makeSite({ 'm/bakes.json': [{ n: 1 }] })
    const dir = `${site.root}/m`
    await expect(resolveModel('bakes', deps(dir))).rejects.toThrow(
      `Model folder not found: bakes — ${dir}/bakes.json exists: write model: 'bakes.json' to read that file`,
    )
  })

  it('says a same-named folder exists when a missing .json file is asked for', async () => {
    site = await makeSite({ 'm/bakes/a.json': { n: 1 } })
    const dir = `${site.root}/m`
    await expect(resolveModel('bakes.json', deps(dir))).rejects.toThrow(
      `Model not found: bakes.json — ${dir}/bakes/ is a folder: write model: 'bakes' to read the .json files in it`,
    )
  })

  it('adds no hint when nothing of the other form exists', async () => {
    site = await makeSite({ 'm/other.json': {} })
    const dir = `${site.root}/m`
    await expect(resolveModel('bakes', deps(dir))).rejects.toThrow(
      /^Model folder not found: bakes$/,
    )
    await expect(resolveModel('bakes.json', deps(dir))).rejects.toThrow(
      /^Model not found: bakes\.json$/,
    )
  })

  it('logs nothing when a model file is missing', async () => {
    site = await makeSite({})
    const logged = []
    const logger = { ...silentLogger, error: (...a) => logged.push(a) }
    await resolveModel('nope.json', {
      modelsDir: `${site.root}/m`,
      logger,
    }).catch(() => {})
    expect(logged).toEqual([])
  })

  it('loads every json in a folder as an array', async () => {
    site = await makeSite({
      'm/team/a.json': { n: 'a' },
      'm/team/b.json': { n: 'b' },
    })
    const { data } = await resolveModel('team', deps(`${site.root}/m`))
    expect(data).toEqual([{ n: 'a' }, { n: 'b' }])
  })

  // From the one read that gave the data: a model schema names a failing
  // record by it, and a second read could find the folder changed.
  it("returns each folder record's file beside the data, a null file dropped with it", async () => {
    site = await makeSite({
      'm/team/a.json': { n: 'a' },
      'm/team/b.json': 'null',
      'm/team/c.json': { n: 'c' },
    })
    await expect(resolveModel('team', deps(`${site.root}/m`))).resolves.toEqual(
      {
        id: 'team',
        data: [{ n: 'a' }, { n: 'c' }],
        files: ['team/a.json', 'team/c.json'],
      },
    )
  })

  it('loads a folder model when modelsDir has a trailing slash', async () => {
    site = await makeSite({
      'm/team/a.json': { n: 'a' },
      'm/team/b.json': { n: 'b' },
    })
    const { data } = await resolveModel('team', deps(`${site.root}/m/`))
    expect(data).toEqual([{ n: 'a' }, { n: 'b' }])
  })

  it('rejects an unknown folder', async () => {
    site = await makeSite({})
    await expect(resolveModel('ghost', deps(`${site.root}/m`))).rejects.toThrow(
      'Model folder not found: ghost',
    )
  })

  it('resolves a folder with no json in it to no records (#110)', async () => {
    // A blog before its first post: the folder is there and empty, which is
    // a site with nothing to list yet, not a broken one.
    site = await makeSite({ 'm/empty/readme.txt': 'not a model' })
    await expect(
      resolveModel('empty', deps(`${site.root}/m`)),
    ).resolves.toEqual({ id: 'empty', data: [], files: [] })
  })

  it('fetches http(s) models with the injected fetch', async () => {
    const fetchImpl = async (url) => ({ ok: true, json: async () => ({ url }) })
    await expect(
      resolveModel('https://x/y', deps('m', { fetchImpl })),
    ).resolves.toEqual({
      id: 'https://x/y',
      data: { url: 'https://x/y' },
    })
  })

  it('rejects when fetch fails, attaching the cause', async () => {
    const fetchImpl = async () => {
      throw new Error('boom')
    }
    await expect(
      resolveModel('http://x', deps('m', { fetchImpl })),
    ).rejects.toMatchObject({
      // The fetch's own text (`boom`) is never shown: kiss writes the message
      // from the redacted URL and the error's name, and says the name is all
      // it has.
      message:
        'Model fetch failed: http://x/ → an error kiss cannot describe (Error)',
      error: { message: expect.stringContaining('Model fetch failed') },
      cause: { message: expect.stringContaining('Model fetch failed') },
    })
  })

  it('rejects an error response instead of using its JSON body as the model', async () => {
    const fetchImpl = async () => ({
      ok: false,
      status: 500,
      statusText: 'Server Error',
      json: async () => ({ error: 'upstream down' }),
    })
    await expect(
      resolveModel('https://cms.example/api/posts', deps('m', { fetchImpl })),
    ).rejects.toThrow(/https:\/\/cms\.example\/api\/posts.*500/)
  })

  it('passes objects through with a content hash id, and undefined as {}', async () => {
    const a = await resolveModel({ k: 1 }, deps('m'))
    const b = await resolveModel({ k: 1 }, deps('m'))
    expect(a.data).toEqual({ k: 1 })
    expect(a.id).toBe(b.id)
    await expect(resolveModel(undefined, deps('m'))).resolves.toEqual({
      data: {},
    })
  })

  it('rejects other types', async () => {
    await expect(resolveModel(42, deps('m'))).rejects.toThrow(
      'Unexpected model type: number',
    )
  })
})

const okResponse = (data) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => data,
})
const errorResponse = (status, statusText = 'Error') => ({
  ok: false,
  status,
  statusText,
  json: async () => ({ error: statusText }),
})
// A fetch stub that records every call, so a test can assert how many
// attempts the policy made and what it sent.
function recorder(handler) {
  const calls = []
  const fetchImpl = async (url, options) => {
    calls.push({ url, options })
    return handler(calls.length, url, options)
  }
  return { calls, fetchImpl }
}

describe('resolveModel fetch policy', () => {
  it('sends the configured headers with the request', async () => {
    const { calls, fetchImpl } = recorder(() => okResponse({ ok: 1 }))
    await resolveModel(
      'https://api.example/data',
      deps('m', {
        fetchImpl,
        fetchConfig: { headers: { Authorization: 'Bearer t' } },
      }),
    )
    expect(calls[0].options.headers).toEqual({ Authorization: 'Bearer t' })
  })

  it('rejects with a timeout that names the url', async () => {
    const fetchImpl = () => new Promise(() => {})
    await expect(
      resolveModel(
        'https://api.example/slow',
        deps('m', { fetchImpl, fetchConfig: { timeout: 20 } }),
      ),
    ).rejects.toThrow(/timed out after 20ms: https:\/\/api\.example\/slow/)
  })

  it('retries a 5xx and resolves on the next attempt', async () => {
    const { calls, fetchImpl } = recorder((n) =>
      n === 1 ? errorResponse(500, 'Server Error') : okResponse({ ok: 1 }),
    )
    await expect(
      resolveModel(
        'https://api.example/flaky',
        deps('m', { fetchImpl, fetchConfig: { retries: 1 } }),
      ),
    ).resolves.toEqual({ id: 'https://api.example/flaky', data: { ok: 1 } })
    expect(calls).toHaveLength(2)
  })

  it('never retries a 4xx', async () => {
    const { calls, fetchImpl } = recorder(() => errorResponse(404, 'Not Found'))
    await expect(
      resolveModel(
        'https://api.example/gone',
        deps('m', { fetchImpl, fetchConfig: { retries: 3 } }),
      ),
    ).rejects.toThrow(/404/)
    expect(calls).toHaveLength(1)
  })

  it('makes exactly one attempt with the default retries', async () => {
    const { calls, fetchImpl } = recorder(() =>
      errorResponse(500, 'Server Error'),
    )
    await expect(
      resolveModel('https://api.example/down', deps('m', { fetchImpl })),
    ).rejects.toThrow(/500/)
    expect(calls).toHaveLength(1)
  })

  it('reads the on-disk cache instead of fetching the same url twice', async () => {
    site = await makeSite({})
    const cache = `${site.root}/.kiss-cache`
    const { calls, fetchImpl } = recorder(() => okResponse({ n: 1 }))
    const args = deps('m', { fetchImpl, fetchConfig: { cache } })
    await resolveModel('https://api.example/posts', args)
    await expect(
      resolveModel('https://api.example/posts', args),
    ).resolves.toEqual({ id: 'https://api.example/posts', data: { n: 1 } })
    expect(calls).toHaveLength(1)
  })

  it('treats a different header set as a different cache entry', async () => {
    site = await makeSite({})
    const cache = `${site.root}/.kiss-cache`
    const { calls, fetchImpl } = recorder(() => okResponse({ n: 1 }))
    await resolveModel(
      'https://api.example/posts',
      deps('m', { fetchImpl, fetchConfig: { cache, headers: { A: '1' } } }),
    )
    await resolveModel(
      'https://api.example/posts',
      deps('m', { fetchImpl, fetchConfig: { cache, headers: { A: '2' } } }),
    )
    expect(calls).toHaveLength(2)
  })

  it('never caches an error response', async () => {
    site = await makeSite({})
    const cache = `${site.root}/.kiss-cache`
    const { fetchImpl } = recorder(() => errorResponse(500, 'Server Error'))
    await expect(
      resolveModel(
        'https://api.example/down',
        deps('m', { fetchImpl, fetchConfig: { cache } }),
      ),
    ).rejects.toThrow(/500/)
    expect(await fs.readdir(cache).catch(() => [])).toEqual([])
  })

  it('reads a cache file written by an earlier build', async () => {
    site = await makeSite({})
    const cache = `${site.root}/.kiss-cache`
    await resolveModel(
      'https://api.example/posts',
      deps('m', {
        fetchImpl: async () => okResponse({ n: 7 }),
        fetchConfig: { cache },
      }),
    )
    const fresh = deps('m', {
      fetchImpl: async () => {
        throw new Error('a cached model must not hit the network')
      },
      fetchConfig: { cache },
    })
    await expect(
      resolveModel('https://api.example/posts', fresh),
    ).resolves.toEqual({ id: 'https://api.example/posts', data: { n: 7 } })
  })
})

describe('resolveModel: a token in the query string', () => {
  const TOKEN = 'SECRET-TOKEN-F'
  const URL_WITH_TOKEN = `https://cdn.example.com/entries?access_token=${TOKEN}&type=course`
  const SHOWN =
    'https://cdn.example.com/entries?access_token=[redacted]&type=[redacted]'

  it('hands back the real URL as the id, and fetched the real URL', async () => {
    const { calls, fetchImpl } = recorder(() => okResponse({ n: 1 }))
    await expect(
      resolveModel(URL_WITH_TOKEN, deps('m', { fetchImpl })),
    ).resolves.toEqual({ id: URL_WITH_TOKEN, data: { n: 1 } })
    expect(calls.map((c) => c.url)).toEqual([URL_WITH_TOKEN])
  })

  it('logs nothing and rejects with the URL redacted, the attached error too', async () => {
    const logged = []
    const logger = {
      ...silentLogger,
      error: (...args) => logged.push(args),
      debug: (...args) => logged.push(args),
    }
    const { fetchImpl } = recorder(() => errorResponse(404, 'Not Found'))
    let error
    try {
      await resolveModel(URL_WITH_TOKEN, { modelsDir: 'm', logger, fetchImpl })
    } catch (e) {
      error = e
    }
    // The owner of the line is `lib/page-registry.js`; this site only throws.
    expect(logged).toEqual([])
    // The cause already names the URL, so no context is added to it.
    expect(error.message).toBe(`Model fetch failed: ${SHOWN} → 404 Not Found`)
    // What the page registry's catch prints: the message, then the attached
    // original error — with its stack and anything hanging off it.
    const printed = inspect(error, { depth: Infinity })
    expect(printed).not.toContain(TOKEN)
    expect(inspect(error.error, { depth: Infinity })).not.toContain(TOKEN)
  })

  // A scheme is not case-sensitive and a leading space is a typo: fetch takes
  // both. Taken for a folder, such a model was never fetched and its whole
  // spelling went into the folder message (code review of b8be845, 2026-11-06).
  it.each([
    ['an upper-case scheme', `HTTPS://cdn.example.com/entries?token=${TOKEN}`],
    ['a leading space', ` https://cdn.example.com/entries?token=${TOKEN}`],
  ])('fetches a URL written with %s', async (_label, url) => {
    const { calls, fetchImpl } = recorder(() => okResponse({ n: 1 }))
    await expect(resolveModel(url, deps('m', { fetchImpl }))).resolves.toEqual({
      id: url,
      data: { n: 1 },
    })
    expect(calls.map((c) => c.url)).toEqual([url])
  })

  // A string with a scheme kiss does not fetch is not a model at all, and its
  // spelling is shown the way a URL's is: no credentials, no query.
  it.each([
    [
      'a folder',
      `ftp://user:${TOKEN}@files.example.com/data?key=${TOKEN}`,
      'Model folder not found: ftp://files.example.com/data?[redacted]',
    ],
    [
      'a file',
      `ftp://user:${TOKEN}@files.example.com/data.json`,
      'Model not found: ftp://files.example.com/data.json',
    ],
  ])(
    'shows a model with another scheme, read as %s, without its credentials',
    async (_label, model, message) => {
      site = await makeSite({})
      const logged = []
      const logger = {
        ...silentLogger,
        error: (...args) => logged.push(args),
        debug: (...args) => logged.push(args),
      }
      let error
      try {
        await resolveModel(model, { modelsDir: `${site.root}/m`, logger })
      } catch (e) {
        error = e
      }
      expect(error.message).toBe(message)
      expect(inspect(error, { depth: Infinity })).not.toContain(TOKEN)
      expect(inspect(logged, { depth: Infinity })).not.toContain(TOKEN)
    },
  )

  it('still names a missing file and an unknown folder as written', async () => {
    site = await makeSite({})
    const dir = `${site.root}/m`
    await expect(resolveModel('team/a b.json', deps(dir))).rejects.toThrow(
      'Model not found: team/a b.json',
    )
    await expect(resolveModel('who?', deps(dir))).rejects.toThrow(
      'Model folder not found: who?',
    )
  })
})
