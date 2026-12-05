import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite, waitFor } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'
import { replaySession } from '../../lib/rebuild.js'

// A page's `schema` (the contract plan's move 4), through `Kiss`, with
// hand-written Standard Schemas: the edge cases a library would not reach.
// test/integration/model-schema-library.test.js validates through a real one.

let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  kiss = null
  if (site) await site.cleanup()
  site = null
  vi.unstubAllGlobals()
})

/**
 * A Standard Schema from a check returning the issues for a value.
 *
 * @param {(value: any) => { message: string, path?: any[] }[]} check
 * @param {{ transform?: (value: any) => any, async?: boolean }} [extra]
 */
const schemaOf = (check, extra = {}) => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) => {
      const issues = check(value)
      const result = issues.length
        ? { issues }
        : { value: extra.transform ? extra.transform(value) : value }
      return extra.async ? Promise.resolve(result) : result
    },
  },
})
// `title` must be a string.
const titled = (extra) =>
  schemaOf(
    (value) =>
      typeof value?.title === 'string'
        ? []
        : [{ message: 'Expected string', path: ['title'] }],
    extra,
  )

const build = async (files, register, extra = {}) => {
  site = await makeSite(files)
  const lines = []
  const log =
    (level) =>
    (...args) =>
      lines.push(`${level}: ${args.map(String).join(' ')}`)
  kiss = new Kiss({
    folders: site.folders,
    logger: { ...silentLogger, error: log('error'), warn: log('warn') },
    ...extra,
  })
  register(kiss)
  kiss.generate()
  const result = await kiss.complete().catch((e) => e)
  const failures = result instanceof Error ? result.report.failures : []
  return { result, failures, lines }
}
const messages = (failures) => failures.map((f) => `${f.view} => ${f.message}`)

describe('the shape, checked once at registration', () => {
  it('refuses a value that is not a Standard Schema, once for a fan-out', async () => {
    const { failures, result } = await build(
      {
        'src/pages/post.hbs': '<p>{{model.title}}</p>',
        'src/models/posts.json': '[{"title":"a"},{"title":"b"}]',
      },
      (k) => k.pages({ view: 'post.hbs', model: 'posts.json', schema: {} }),
    )
    expect(messages(failures)).toEqual([
      'post.hbs => schema must be a Standard Schema, from a library that implements standardschema.dev, got object (post.hbs)',
    ])
    // Recorded by the chain's one catch, so the registration still has its
    // entry in the data, failed.
    const data = await Promise.all(stateOf(kiss).build.promises)
    expect(data[1]).toMatchObject({ data: null })
    expect(result.failures).toHaveLength(1)
  })

  it('points schema.org structured data at the template', async () => {
    const { failures } = await build({ 'src/pages/a.hbs': '<p>a</p>' }, (k) =>
      k.page({
        view: 'a.hbs',
        model: { a: 1 },
        schema: { '@context': 'https://schema.org', '@type': 'Course' },
      }),
    )
    expect(messages(failures)).toEqual([
      'a.hbs => schema must be a Standard Schema, got a schema.org object: structured data goes in the template, as a <script type="application/ld+json"> (a.hbs)',
    ])
  })

  it('takes undefined as no schema, and refuses null', async () => {
    const { failures } = await build(
      {
        'src/pages/a.hbs': '<p>{{model.title}}</p>',
        'src/pages/b.hbs': '<p>{{model.title}}</p>',
      },
      (k) =>
        k
          .page({ view: 'a.hbs', model: { title: 1 }, schema: undefined })
          .page({ view: 'b.hbs', model: { title: 1 }, schema: null }),
    )
    expect(messages(failures)).toEqual([
      'b.hbs => schema must be a Standard Schema, from a library that implements standardschema.dev, got null (b.hbs)',
    ])
  })

  it('needs a model, counting one the view auto-maps', async () => {
    const { failures } = await build(
      {
        'src/pages/bare.hbs': '<p>bare</p>',
        'src/pages/about.hbs': '<p>{{model.title}}</p>',
        'src/models/about.json': '{"title":"About"}',
      },
      (k) =>
        k
          .page({ view: 'bare.hbs', schema: titled() })
          .page({ view: 'about.hbs', schema: titled() }),
    )
    expect(messages(failures)).toEqual([
      'bare.hbs => schema needs a model to check, and this page has none: it checks the model as given, not what a controller makes (bare.hbs)',
    ])
    expect(await site.read('public/about.html')).toContain('About')
  })
})

describe('a record that does not match fails its own page, naming its source', () => {
  it('names a file, an inline model and a redacted URL', async () => {
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ title: 3 }),
      text: async () => '{"title":3}',
    }))
    const { failures } = await build(
      {
        'src/pages/a.hbs': '<p>a</p>',
        'src/models/a.json': '{"title":1}',
      },
      (k) =>
        k
          .page({ view: 'a.hbs', model: 'a.json', schema: titled() })
          .page({
            view: 'a.hbs',
            slug: 'inline',
            model: { title: 2 },
            schema: titled(),
          })
          .page({
            view: 'a.hbs',
            slug: 'remote',
            model: 'https://api.example/a?token=secret',
            schema: titled(),
          }),
    )
    expect(messages(failures)).toEqual([
      'a.hbs => schema: a.json: title: Expected string (a.hbs)',
      'a.hbs => schema: inline model: title: Expected string (a.hbs)',
      'a.hbs => schema: https://api.example/a?token=[redacted]: title: Expected string (a.hbs)',
    ])
  })

  it('names a fan-out item by [item i], counting from 1 like its page, and the rest build', async () => {
    const { failures, lines } = await build(
      {
        'src/pages/post.hbs': '<p>{{model.title}}</p>',
        'src/models/posts.json': '[{"title":"a"},{"title":2},{"title":"c"}]',
      },
      (k) =>
        k.pages({ view: 'post.hbs', model: 'posts.json', schema: titled() }),
    )
    expect(messages(failures)).toEqual([
      'post.hbs [item 2] => schema: posts.json [item 2]: title: Expected string (post.hbs)',
    ])
    expect(lines).toContain(
      'error: Error preparing page post.hbs [item 2]: schema: posts.json [item 2]: title: Expected string (post.hbs)',
    )
    expect(await site.exists('public/post-1.html')).toBe(true)
    expect(await site.exists('public/post-3.html')).toBe(true)
  })

  it("names a folder's record by its file, aligned past a file holding null", async () => {
    const { failures } = await build(
      {
        'src/pages/post.hbs': '<p>{{model.title}}</p>',
        'src/pages/list.hbs': '<p>{{model.length}}</p>',
        'src/models/blog/a.json': '{"title":"a"}',
        'src/models/blog/b.json': 'null',
        'src/models/blog/c.json': '{"title":3}',
      },
      (k) =>
        k.pages({ view: 'post.hbs', model: 'blog', schema: titled() }).page({
          view: 'list.hbs',
          model: 'blog',
          schema: schemaOf((list) =>
            list.flatMap((record, i) =>
              typeof record.title === 'string'
                ? []
                : [{ message: 'Expected string', path: [i, 'title'] }],
            ),
          ),
        }),
    )
    expect(messages(failures)).toEqual([
      'list.hbs => schema: blog/c.json: title: Expected string (list.hbs)',
      'post.hbs [item 2] => schema: blog/c.json: title: Expected string (post.hbs)',
    ])
  })

  // Codex, on slice 2: each failing item re-read the whole folder to name its
  // file, N failures costing N² reads. Then Codex, at the phase exit: one
  // re-read named the wrong file when the folder changed between the read
  // and the naming. The names now come from the one read that resolved it.
  it("reads a folder's files once, however many items fail", async () => {
    const files = Object.fromEntries(
      [...Array(4)].map((_, i) => [
        `src/models/blog/p${i}.json`,
        '{"title":1}',
      ]),
    )
    const reads = vi.spyOn(fs, 'readFileSync')
    const { failures } = await build(
      { 'src/pages/post.hbs': '<p>{{model.title}}</p>', ...files },
      (k) => k.pages({ view: 'post.hbs', model: 'blog', schema: titled() }),
    )
    const blogReads = reads.mock.calls.filter((call) =>
      String(call[0]).includes('/blog/'),
    ).length
    reads.mockRestore()
    expect(failures).toHaveLength(4)
    expect(blogReads).toBe(4)
  })

  // Codex, at the phase exit: a file removed while a record is checked moved
  // the next file into its index, and the failure named the wrong file.
  it('names the file the record was read from, though the folder changed since', async () => {
    let removed = false
    const { failures } = await build(
      {
        'src/pages/post.hbs': '<p>{{model.title}}</p>',
        'src/models/blog/a.json': '{"title":1}',
        'src/models/blog/b.json': '{"title":"b"}',
      },
      (k) =>
        k.pages({
          view: 'post.hbs',
          model: 'blog',
          schema: schemaOf((value) => {
            if (!removed) {
              fs.removeSync(`${site.src}/models/blog/a.json`)
              removed = true
            }
            return typeof value?.title === 'string'
              ? []
              : [{ message: 'Expected string', path: ['title'] }]
          }),
        }),
    )
    expect(messages(failures)).toEqual([
      'post.hbs [item 1] => schema: blog/a.json: title: Expected string (post.hbs)',
    ])
  })

  // One record, named by .pages() with [item i] counting from 1 like its
  // page, and by .page() with a JSON path counting from 0.
  it("names one file's array by [item i] under .pages() and by [i] under .page()", async () => {
    const titles = schemaOf((list) =>
      list.flatMap((record, i) =>
        typeof record.title === 'string'
          ? []
          : [{ message: 'Expected string', path: [i, 'title'] }],
      ),
    )
    const { failures } = await build(
      {
        'src/pages/post.hbs': '<p>{{model.title}}</p>',
        'src/pages/list.hbs': '<p>{{model.length}}</p>',
        'src/models/posts.json': '[{"title":"a"},{"title":2}]',
      },
      (k) =>
        k
          .pages({ view: 'post.hbs', model: 'posts.json', schema: titled() })
          .page({ view: 'list.hbs', model: 'posts.json', schema: titles }),
    )
    expect(messages(failures)).toEqual([
      'list.hbs => schema: posts.json: [1].title: Expected string (list.hbs)',
      'post.hbs [item 2] => schema: posts.json [item 2]: title: Expected string (post.hbs)',
    ])
  })

  it('names the source once, and counts the issues past ten', async () => {
    const keys = [...Array(11)].map((_, i) => `k${i}`)
    const { failures } = await build({ 'src/pages/a.hbs': '<p>a</p>' }, (k) =>
      k.page({
        view: 'a.hbs',
        model: { x: 1 },
        schema: schemaOf(() =>
          keys.map((key) => ({ message: 'missing', path: [key] })),
        ),
      }),
    )
    expect(failures[0].message).toBe(
      `schema: inline model: ${keys
        .slice(0, 10)
        .map((key) => `${key}: missing`)
        .join('; ')}; and 1 more issue (a.hbs)`,
    )
  })

  it('fails the page with the source when the schema itself throws', async () => {
    const { failures } = await build({ 'src/pages/a.hbs': '<p>a</p>' }, (k) =>
      k.page({
        view: 'a.hbs',
        model: { x: 1 },
        schema: {
          '~standard': {
            version: 1,
            validate: () => {
              throw new Error('boom')
            },
          },
        },
      }),
    )
    expect(messages(failures)).toEqual([
      'a.hbs => schema: inline model: boom (a.hbs)',
    ])
  })

  // Codex, at the phase exit: a schema library's message quotes the value it
  // rejected, so a record's URL reached the log with its credentials. Every
  // URL in the sentence is redacted as a URL model's source is. Round 2: an
  // issue's path too, since a record's key may be a URL.
  it('redacts a URL a schema quotes, from an issue, a path and a throw', async () => {
    const url = 'https://user:pass@example.test/data?token=probe-secret#frag'
    const { failures } = await build(
      {
        'src/pages/a.hbs': '<p>a</p>',
        'src/pages/b.hbs': '<p>b</p>',
        'src/pages/c.hbs': '<p>c</p>',
      },
      (k) =>
        k
          .page({
            view: 'a.hbs',
            model: { link: url },
            schema: schemaOf((value) => [
              {
                message: `Expected number but received "${value.link}"`,
                path: ['link'],
              },
            ]),
          })
          .page({
            view: 'b.hbs',
            model: { link: url },
            schema: {
              '~standard': {
                version: 1,
                validate: (value) => {
                  throw new Error(`cannot read ${value.link}`)
                },
              },
            },
          })
          .page({
            view: 'c.hbs',
            model: { [url]: 1 },
            schema: schemaOf((value) =>
              Object.keys(value).map((key) => ({
                message: 'Expected string',
                path: [key],
              })),
            ),
          }),
    )
    expect(messages(failures).sort()).toEqual([
      'a.hbs => schema: inline model: link: Expected number but received "https://example.test/data?token=[redacted]" (a.hbs)',
      'b.hbs => schema: inline model: cannot read https://example.test/data?token=[redacted] (b.hbs)',
      'c.hbs => schema: inline model: https://example.test/data?token=[redacted]: Expected string (c.hbs)',
    ])
  })

  it('waits for a schema that answers asynchronously', async () => {
    const { failures } = await build({ 'src/pages/a.hbs': '<p>a</p>' }, (k) =>
      k.page({
        view: 'a.hbs',
        model: { title: 1 },
        schema: titled({ async: true }),
      }),
    )
    expect(messages(failures)).toEqual([
      'a.hbs => schema: inline model: title: Expected string (a.hbs)',
    ])
  })
})

describe('it only checks', () => {
  it("leaves the template the record as written, whatever the schema's output", async () => {
    await build(
      {
        'src/pages/a.hbs':
          '<p>{{model.title}}|{{model.extra}}|{{model.added}}</p>',
      },
      (k) =>
        k.page({
          view: 'a.hbs',
          model: { title: 'T', extra: 'kept' },
          schema: titled({
            transform: ({ title }) => ({
              title: title.toUpperCase(),
              added: 'x',
            }),
          }),
        }),
    )
    expect(await site.read('public/a.html')).toContain('<p>T|kept|</p>')
  })

  it('checks the record before the controller, which still runs on a passing one', async () => {
    await build({ 'src/pages/a.hbs': '<p>{{model.title}}</p>' }, (k) =>
      k.page({
        view: 'a.hbs',
        model: { title: 'From the source' },
        controller: (o) => ({ model: { title: 42 } }),
        schema: titled(),
      }),
    )
    expect(await site.read('public/a.html')).toContain('<p>42</p>')
  })
})

describe('the schema object goes nowhere past the check', () => {
  it('is absent from the template, the controller, the dev sibling and debug.json', async () => {
    const schema = titled()
    let seen
    const options = {
      view: 'a.hbs',
      model: { title: 'T' },
      controller: (o) => {
        seen = Object.keys(o)
      },
      schema,
    }
    await build(
      { 'src/pages/a.hbs': '<p>{{#if schema}}LEAK{{/if}}{{model.title}}</p>' },
      (k) => k.page(options),
      { dev: true, verbose: true },
    )
    expect(seen).not.toContain('schema')
    expect(await site.read('public/a.html')).not.toContain('LEAK')
    const sibling = await site.read('public/a.json')
    expect(sibling).not.toContain('~standard')
    // `debug.json` is written by `.viewStats()`, and not awaited.
    kiss.viewStats()
    await waitFor(() => fs.existsSync(`${site.build}/debug.json`))
    const debug = await fs.readFile(`${site.build}/debug.json`, 'utf8')
    expect(debug).not.toContain('~standard')
    // The site's own object keeps it, so the same options can be used again.
    expect(options.schema).toBe(schema)
  })

  it('checks again on a replay', async () => {
    let calls = 0
    const counted = schemaOf(() => {
      calls++
      return []
    })
    await build({ 'src/pages/a.hbs': '<p>a</p>' }, (k) =>
      k.page({ view: 'a.hbs', model: { title: 'T' }, schema: counted }),
    )
    expect(calls).toBe(1)
    // A whole-site watch replay re-registers from the stored registration,
    // which kept the schema.
    await replaySession(stateOf(kiss))
    expect(calls).toBe(2)
  })

  it('fails the registration, checking nothing, for .pages() over a model that is not an array', async () => {
    let calls = 0
    const { failures, lines } = await build(
      { 'src/pages/post.hbs': '<p>x</p>' },
      (k) =>
        k.pages({
          view: 'post.hbs',
          model: { title: 'one' },
          schema: schemaOf(() => {
            calls++
            return []
          }),
        }),
    )
    // A failure of the registration: until 2026-12-05 it only logged, so
    // the build reported ok with no page built and nothing checked.
    const sentence =
      '.pages() needs a model that resolves to an array, and inline model gave object (post.hbs)'
    expect(calls).toBe(0)
    expect(messages(failures)).toEqual([`post.hbs => ${sentence}`])
    expect(lines).toContain(`error: ${sentence}`)
  })
})
