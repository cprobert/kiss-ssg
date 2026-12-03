import { describe, it, expect, afterEach } from 'vitest'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

// A page's membership of a learning package is `options.package`, and each
// reader tests it its own way. `{{link}}` and consent also read
// config.packages (their pins: handlebars-helpers.test.js, "is the served
// path again when packaging is off"; consent.test.js, "when packages is
// false"). The link scan, the audit and the registration check read the
// option alone, so a page naming a package keeps those rules with packaging
// off. These pin that difference, so moving packages behind the extension
// contract cannot quietly make the readers agree.

let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  if (site) await site.cleanup()
  site = null
  kiss = null
})

const FILES = {
  'src/pages/l1.hbs':
    '<html><head><title>One</title></head><body><a href="../l2/index.html#nope">two</a></body></html>',
  'src/pages/l2.hbs':
    '<html><head><title>Two</title></head><body><h1 id="top-of-two">Two</h1></body></html>',
}

/** Build, and hand back the report and the failures' messages. */
async function build(config, pages) {
  site = await makeSite(FILES)
  kiss = new Kiss({
    folders: site.folders,
    siteUrl: 'https://e.com/',
    logger: silentLogger,
    links: { trailingSlash: false },
    ...config,
  })
  for (const page of pages) kiss.page(page)
  kiss.generate()
  try {
    await kiss.complete()
    return { report: kiss.report(), errors: [] }
  } catch (err) {
    const errors = (err.errors ?? [err]).map((e) => String(e?.message ?? e))
    return { report: kiss.report(), errors }
  }
}

// Two folder-index pages under trailingSlash: false. A member page is opened
// as its file, so `../l2/index.html` from course/l1/index.html is
// course/l2/index.html; served at /course/l1 it would be /l2/index.html.
const pages = (membership) => [
  { view: 'l1.hbs', path: 'course/l1', slug: 'index', ...membership },
  { view: 'l2.hbs', path: 'course/l2', slug: 'index', ...membership },
]

const fragments = (report) =>
  report.audit.findings.filter((f) => f.check === 'fragment-missing')

describe('package membership, with packaging off', () => {
  it('still resolves a member page’s links as its file, and never calls it an orphan', async () => {
    const { report, errors } = await build(
      { packages: false },
      pages({ package: 'l1' }),
    )
    expect(errors).toEqual([])
    expect(report.links.broken).toEqual([])
    expect(report.links.orphans).toEqual([])
    expect(report.packages).toBeNull()
  })

  it('still audits a member page’s fragments against its file’s folder', async () => {
    const { report } = await build(
      { packages: false },
      pages({ package: 'l1' }),
    )
    expect(fragments(report)).toEqual([
      {
        check: 'fragment-missing',
        page: `${site.build}/course/l1/index.html`,
        detail: '../l2/index.html#nope',
      },
    ])
  })

  it('resolves the same pages by their served URL when they name no package', async () => {
    const { report } = await build({ packages: false }, pages({}))
    expect(report.links.broken).toEqual([
      {
        page: `${site.build}/course/l1/index.html`,
        href: '../l2/index.html#nope',
      },
    ])
    expect(report.links.orphans).toContain(`${site.build}/course/l1/index.html`)
    expect(fragments(report)).toEqual([])
  })
})

describe('the package option, checked at registration', () => {
  const message = (got) =>
    `package must be a slug (lower-case letters, digits and hyphens), got '${got}' (l1.hbs)`

  for (const packages of [undefined, false]) {
    it(`fails a page whose package is not a slug, naming the view (packages: ${packages})`, async () => {
      const { errors } = await build({ packages }, [
        { view: 'l1.hbs', package: 'Not A Slug' },
        { view: 'l1.hbs', slug: 'again', package: 5 },
      ])
      expect(errors).toEqual(
        expect.arrayContaining([message('Not A Slug'), message('5')]),
      )
    })
  }
})
