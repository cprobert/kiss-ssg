import { describe, it, expect, afterEach } from 'vitest'
import * as v from 'valibot'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

// A page's `schema` through a real Standard Schema library kiss did not
// write (Valibot, the one devDependency the contract plan's move 4 allows),
// on every pull request. test/integration/model-schema.test.js covers the
// edge cases with hand-written schemas; the clean room installs another
// library again (Zod).

let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  kiss = null
  if (site) await site.cleanup()
  site = null
})

const Post = v.object({ title: v.string(), tags: v.array(v.string()) })

const build = async (files, register) => {
  site = await makeSite(files)
  kiss = new Kiss({ folders: site.folders, logger: silentLogger })
  register(kiss)
  kiss.generate()
  const result = await kiss.complete().catch((e) => e)
  return result instanceof Error ? result.report.failures : []
}

describe('a Valibot schema', () => {
  it("fails a folder's bad record by its file and field, and builds the rest", async () => {
    const failures = await build(
      {
        'src/pages/post.hbs': '<h1>{{model.title}}</h1>',
        'src/models/blog/a.json': '{"title":"A","tags":["x"]}',
        'src/models/blog/b.json': '{"title":"B","tags":["x",2]}',
      },
      (k) => k.pages({ view: 'post.hbs', model: 'blog', schema: Post }),
    )
    // What kiss writes is pinned exactly; Valibot's own sentence loosely, so
    // a reworded message in a later release does not fail kiss's CI.
    expect(failures).toHaveLength(1)
    expect(failures[0].view).toBe('post.hbs [item 2]')
    expect(failures[0].message).toMatch(
      /^schema: blog\/b\.json: tags\[1\]: .*string.* \(post\.hbs\)$/i,
    )
    expect(await site.read('public/post-1.html')).toContain('<h1>A</h1>')
  })

  it("leaves the template the record as written, whatever the schema's output", async () => {
    const failures = await build(
      {
        'src/pages/a.hbs':
          '<p>{{model.title}}|{{model.extra}}|{{model.added}}</p>',
        'src/models/a.json': '{"title":"T","extra":"kept"}',
      },
      (k) =>
        k.page({
          view: 'a.hbs',
          model: 'a.json',
          // Strips unknown keys, fills a default and transforms the title.
          schema: v.object({
            title: v.pipe(v.string(), v.toUpperCase()),
            added: v.optional(v.string(), 'filled'),
          }),
        }),
    )
    expect(failures).toEqual([])
    expect(await site.read('public/a.html')).toContain('<p>T|kept|</p>')
  })
})
