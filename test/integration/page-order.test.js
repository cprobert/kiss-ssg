// Pages finish loading in any order: a page whose model is a URL, or whose
// controller is named by file (and so imported), lands after one registered
// later. Everything written from the stack (the report's `pages`,
// sitemap.xml, llms.txt) lists pages in registration order whatever finished
// first.
import http from 'node:http'
import { it, expect, afterEach } from 'vitest'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

let site
let kiss
let server
afterEach(async () => {
  if (kiss) await kiss.close()
  if (site) await site.cleanup()
  if (server) await new Promise((r) => server.close(r))
  site = null
  kiss = null
  server = null
})

// The first page's options, each a way for it to finish loading last.
const slow = {
  'a URL model that answers late': (port) => ({
    model: `http://127.0.0.1:${port}/first`,
  }),
  'a controller named by file': () => ({ controller: 'first.js', model: {} }),
}

it.each(Object.keys(slow))(
  'keeps registration order when the first page has %s',
  async (kind) => {
    server = http.createServer((req, res) => {
      setTimeout(() => {
        res.setHeader('content-type', 'application/json')
        res.end('{"title":"First"}')
      }, 300)
    })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    site = await makeSite({
      'src/pages/first.hbs': 'FIRST',
      'src/pages/second.hbs': 'SECOND',
      'src/pages/third.hbs': 'THIRD',
      'src/controllers/first.js': 'export default () => ({ title: "First" })\n',
    })
    kiss = new Kiss({
      folders: site.folders,
      siteUrl: 'https://e.com/',
      logger: silentLogger,
    })
      .page({ view: 'first.hbs', ...slow[kind](server.address().port) })
      .page({ view: 'second.hbs', title: 'Second', model: {} })
      .page({ view: 'third.hbs', title: 'Third', model: {} })
      .sitemap()
      .llms({ title: 'Site', summary: 'A site.' })
      .generate()
    await kiss.complete()

    const order = ['first', 'second', 'third']
    const at = (text) => order.map((n) => text.indexOf(`/${n}`))
    for (const file of ['public/sitemap.xml', 'public/llms.txt']) {
      const positions = at(await site.read(file))
      expect(Math.min(...positions), file).toBeGreaterThan(-1)
      expect.soft(positions, file).toEqual([...positions].sort((a, b) => a - b))
    }
    expect(kiss.report().pages.map((p) => p.view)).toEqual(
      order.map((n) => `${n}.hbs`),
    )
  },
)
