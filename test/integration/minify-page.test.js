import { describe, it, expect, afterEach } from 'vitest'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

let site
afterEach(async () => {
  if (site) await site.cleanup()
  site = null
})

// A page every browser renders must not fail the build because the HTML
// minifier cannot parse it (#109): an imported site had 27 of 182 pages fail
// on markup like these two. Such a page is written as rendered, unminified,
// with a warning naming it and the parse error.
describe('a page the HTML minifier cannot parse', () => {
  it.each([
    ['a stray quoted token in a tag', '<div class="a" "b">x</div>'],
    ['a tag opened twice', '<a class="x" <a class="x" href="/y">y</a>'],
  ])('is written unminified, with a warning, for %s', async (_label, body) => {
    const page = `<html>\n  <body>\n    ${body}\n    <p>after</p>\n  </body>\n</html>`
    site = await makeSite({
      'src/pages/odd.hbs': page,
      'src/pages/fine.hbs':
        '<html>\n  <body>\n    <p>fine</p>\n  </body>\n</html>',
    })
    const warnings = []
    const kiss = new Kiss({
      folders: site.folders,
      logger: { ...silentLogger, warn: (...a) => warnings.push(a.join(' ')) },
    })
      .scan()
      .generate()
    await kiss.complete()
    expect(kiss.report().ok).toBe(true)
    // As rendered: the whitespace a minified page would have lost is there.
    expect(await site.read('public/odd.html')).toBe(page)
    // Every other page is still minified.
    expect(await site.read('public/fine.html')).toBe(
      '<html><body><p>fine</p></body></html>',
    )
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatch(
      /^odd\.hbs is written unminified: the HTML minifier could not parse it \(Parse Error: </,
    )
    // The minifier quotes the rest of the document; the warning keeps a line.
    expect(warnings[0].length).toBeLessThan(220)
  })
})
