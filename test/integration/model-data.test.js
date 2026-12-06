import { describe, it, expect, afterEach, vi } from 'vitest'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'

// What a site receives about its models, pinned before model schemas
// (the contract plan's move 4) carry each record's source beside its data:
// the data array `complete()` resolves with, and what a failed `.pages()`
// item says. Recorded from the code at 04fd575.
let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  kiss = null
  if (site) await site.cleanup()
  site = null
  vi.unstubAllGlobals()
})

const config = () => ({ folders: site.folders, logger: silentLogger })

describe("complete()'s data, one entry per registration", () => {
  it('is { id, data } for a file, a folder and a URL model, in registration order', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ n: 1 }),
      text: async () => '{"n":1}',
    }))
    site = await makeSite({
      'src/pages/home.hbs': '<p>{{model.title}}</p>',
      'src/pages/list.hbs': '<p>{{model.length}}</p>',
      'src/pages/remote.hbs': '<p>{{model.n}}</p>',
      'src/models/home.json': '{"title":"Home"}',
      'src/models/blog/a.json': '{"t":"a"}',
      // A file holding `null` is dropped from a folder model.
      'src/models/blog/b.json': 'null',
      'src/models/blog/c.json': '{"t":"c"}',
    })
    kiss = new Kiss(config())
      .page({ view: 'home.hbs', model: 'home.json' })
      .page({ view: 'list.hbs', model: 'blog' })
      .page({ view: 'remote.hbs', model: 'https://api.example/x?key=k' })
      .generate()
    const data = await kiss.complete()
    // Entry 0 is the default asset copy.
    expect(data.slice(1)).toEqual([
      { id: 'home.json', data: { title: 'Home' } },
      { id: 'blog', data: [{ t: 'a' }, { t: 'c' }] },
      { id: 'https://api.example/x?key=k', data: { n: 1 } },
    ])
  })

  it('is { id, data: null, error } for a model that fails, and the whole array for a fan-out', async () => {
    site = await makeSite({
      'src/pages/page.hbs': '<p>{{model.t}}</p>',
      'src/pages/post.hbs': '<p>{{model.t}}</p>',
      'src/models/posts.json': '[{"t":"a"},{"t":"b"}]',
    })
    kiss = new Kiss(config())
      .page({ view: 'page.hbs', model: 'missing.json' })
      .pages({ view: 'post.hbs', model: 'posts.json' })
      .generate()
    const err = await kiss.complete().catch((e) => e)
    expect(err.failures.map((f) => f.view)).toEqual(['page.hbs'])
    // `complete()` rejected, so the data array is the build's own chains:
    // what it would have resolved with.
    const [, missing, posts] = await Promise.all(stateOf(kiss).build.promises)
    expect(missing).toEqual({
      id: 'missing.json',
      data: null,
      error: expect.objectContaining({
        message: 'Model not found: missing.json',
      }),
    })
    expect(posts).toEqual({
      id: 'posts.json',
      data: [{ t: 'a' }, { t: 'b' }],
    })
  })

  it('is { id, data: null, error } for a .pages() whose model is not an array', async () => {
    site = await makeSite({
      'src/pages/post.hbs': '<p>{{model.t}}</p>',
      'src/models/post-list.json': '{"t":"a"}',
    })
    kiss = new Kiss(config())
      .pages({ view: 'post.hbs', model: 'post-list.json' })
      .generate()
    const err = await kiss.complete().catch((e) => e)
    expect(err.failures.map((f) => f.view)).toEqual(['post.hbs'])
    // The registration failed, so its entry says so, as any failed page's
    // does: not the object it could not fan out.
    const [, posts] = await Promise.all(stateOf(kiss).build.promises)
    expect(posts).toEqual({
      id: 'post-list.json',
      data: null,
      error: expect.objectContaining({
        message:
          '.pages() needs a model that resolves to an array, and post-list.json gave object (post.hbs)',
      }),
    })
  })
})

describe('a failed .pages() item', () => {
  it('is reported under its view and position, and its log line names only that', async () => {
    const lines = []
    const log =
      (level) =>
      (...args) =>
        lines.push(`${level}: ${args.map(String).join(' ')}`)
    site = await makeSite({
      'src/pages/post.hbs': '<h1>{{model.title}}</h1>',
      'src/models/posts.json': JSON.stringify([
        { title: 'One' },
        { title: 'Two', slug: 'two' },
      ]),
      'src/controllers/post.js':
        "export default (o) => { if (o.model.title === 'Two') throw new Error('it broke'); return o }\n",
    })
    kiss = new Kiss({
      folders: site.folders,
      logger: {
        ...silentLogger,
        error: log('error'),
        warn: log('warn'),
        notice: log('notice'),
      },
    })
      .pages({ view: 'post.hbs', model: 'posts.json' })
      .generate()
    const err = await kiss.complete().catch((e) => e)
    expect(err.message).toBe('1 build failure: post.hbs [item 2: two]')
    expect(err.report.failures).toEqual([
      {
        view: 'post.hbs [item 2: two]',
        buildTo: null,
        message: 'Error in controller for post.hbs: it broke',
      },
    ])
    // The log names the item and its cause. Until move 4's slice 2 it named
    // only the item, and the cause reached nothing but the report.
    expect(lines).toEqual([
      'error: Error preparing page post.hbs [item 2: two]: Error in controller for post.hbs: it broke',
    ])
  })
})
