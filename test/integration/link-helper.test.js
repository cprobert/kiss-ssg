import { describe, it, expect, afterEach, vi } from 'vitest'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'
import { requestReplay } from '../../lib/rebuild.js'

// The dev-mode degrade is one of the cases below, and binding a real livereload
// port to prove it would be neither necessary nor kind to the test run.
vi.mock('../../lib/dev-server.js', () => ({
  startDevServer: () => ({
    ready: Promise.resolve(),
    close: async () => {},
    refresh: () => {},
  }),
}))
const { default: Kiss } = await import('../helpers/kiss.js')

const SITE_URL = 'https://site.example'

let site
let kiss
let notices
let warnings

// A logger that records the two lines identity can produce — the collision
// notice and the dev-mode warning — and stays silent otherwise.
const recording = () => {
  notices = []
  warnings = []
  return {
    ...silentLogger,
    notice: (...args) => notices.push(args.join(' ')),
    warn: (...args) => warnings.push(args.join(' ')),
  }
}

const config = (extra = {}) => ({
  folders: site.folders,
  siteUrl: SITE_URL,
  logger: recording(),
  ...extra,
})

const idsOf = (report) =>
  Object.fromEntries(report.pages.map((p) => [p.buildTo, p.id]))

afterEach(async () => {
  if (kiss) await kiss.close()
  kiss = null
  if (site) await site.cleanup()
  site = null
})

describe('page identity', () => {
  it('defaults a .page() and a .scan() page to its view route', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<p>home</p>',
      'src/pages/about.hbs': '<p>about</p>',
      'src/pages/blog/listing.hbs': '<p>listing</p>',
    })
    kiss = new Kiss(config())
      // Registered by name, and the rest found by the scan — both arrive at the
      // same rule, the view's route with its extension removed.
      .page({ view: 'about.hbs' })
      .scan()
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/about.html`]: 'about',
      [`${site.build}/index.html`]: 'index',
      [`${site.build}/blog/listing.html`]: 'blog/listing',
    })
  })

  it('gives an inline template and a generate:false page no id', async () => {
    site = await makeSite({ 'src/pages/hidden.hbs': '<p>hidden</p>' })
    kiss = new Kiss(config())
      .page({ view: '<p>inline</p>', slug: 'snippet' })
      .page({ view: 'hidden.hbs', generate: false })
      .generate()
    await kiss.complete()

    expect(kiss.report().pages.map((p) => p.id)).toEqual([null, null])
  })

  it('defaults a fan-out item to the view route and the normalised slug', async () => {
    site = await makeSite({
      'src/pages/blog/post.hbs': '<p>{{model.title}}</p>',
      'src/models/posts.json': [{ title: 'Hello World' }, { title: 'Second' }],
    })
    kiss = new Kiss(config())
      .pages({
        view: 'blog/post.hbs',
        model: 'posts.json',
        path: 'blog',
        // The slug is only normalised by `KissPage`, which is why the id is
        // computed after `prepare()` — `Hello World` is linked as `hello-world`.
        controller: ({ model }) => ({ slug: model.title }),
      })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/blog/hello-world.html`]: 'blog/post/hello-world',
      [`${site.build}/blog/second.html`]: 'blog/post/second',
    })
  })

  it('uses a registration id as the prefix, so one view fans out twice without colliding', async () => {
    site = await makeSite({
      'src/pages/blog/post.hbs': '<p>{{model.title}}</p>',
    })
    const records = [{ title: 'One', slug: 'one' }]
    kiss = new Kiss(config())
      .pages({
        view: 'blog/post.hbs',
        model: records,
        path: 'blog',
        controller: ({ model }) => ({ slug: model.slug }),
      })
      // The same view into another folder: the registration's `id` is the
      // items' prefix, never an id an item claims.
      .pages({
        view: 'blog/post.hbs',
        model: records,
        path: 'archive',
        id: 'archive',
        controller: ({ model }) => ({ slug: model.slug }),
      })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/blog/one.html`]: 'blog/post/one',
      [`${site.build}/archive/one.html`]: 'archive/one',
    })
    expect(notices).toEqual([])
  })

  it("lets a record's own id win over the prefix", async () => {
    site = await makeSite({ 'src/pages/blog/post.hbs': '<p>post</p>' })
    kiss = new Kiss(config())
      .pages({
        view: 'blog/post.hbs',
        path: 'blog',
        model: [
          { slug: 'one', id: 'the-first-post' },
          { slug: 'two' },
          // Not an id: a record whose `id` field is a database integer is data
          // about the record, not a claim on a page's identity.
          { slug: 'three', id: 7 },
        ],
        controller: ({ model }) => ({ slug: model.slug }),
      })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/blog/one.html`]: 'the-first-post',
      [`${site.build}/blog/two.html`]: 'blog/post/two',
      [`${site.build}/blog/three.html`]: 'blog/post/three',
    })
  })
})

// Issue #90: two clean-room agents out of two expected a record's `slug` to
// name its page. It now does, on the rule `id` and `aliases` follow: the
// record's own wins over the registration's, and a controller wins over both.
describe("a record's own slug", () => {
  // The title runs the other way to the slug: a record's `title` loses to the
  // registration's, as GUIDE.md § .pages() says (`applyController`).
  it("takes a record's title only when neither the controller nor the registration sets one", async () => {
    site = await makeSite({ 'src/pages/bakes/bake.hbs': '<h1>{{title}}</h1>' })
    kiss = new Kiss(config())
      .pages({
        view: 'bakes/bake.hbs',
        path: 'bakes',
        model: [{ slug: 'rye', title: 'Dark Rye' }],
      })
      .pages({
        view: 'bakes/bake.hbs',
        path: 'loaves',
        title: 'A Loaf',
        model: [{ slug: 'rye', title: 'Dark Rye' }],
      })
      .pages({
        view: 'bakes/bake.hbs',
        path: 'rolls',
        title: 'A Loaf',
        model: [{ slug: 'rye', title: 'Dark Rye' }],
        controller: () => ({ title: 'A Roll' }),
      })
      .generate()
    await kiss.complete()

    expect(await site.read('public/bakes/rye.html')).toBe('<h1>Dark Rye</h1>')
    expect(await site.read('public/loaves/rye.html')).toBe('<h1>A Loaf</h1>')
    expect(await site.read('public/rolls/rye.html')).toBe('<h1>A Roll</h1>')
  })

  it('names its page with no controller, and {{link}} reaches it', async () => {
    site = await makeSite({
      'src/pages/bakes/bake.hbs': '<h1>{{title}}</h1>',
      'src/pages/index.hbs':
        '<a href="{{link "bakes/bake" slug="sourdough"}}">s</a>',
      'src/models/bakes.json': [
        // `name` is not read: the title comes from the slug.
        { slug: 'sourdough', name: 'Sour Dough Loaf' },
        { slug: 'Rye Bread' },
      ],
    })
    kiss = new Kiss(config())
      .pages({ view: 'bakes/bake.hbs', model: 'bakes.json', path: 'bakes' })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/bakes/sourdough.html`]: 'bakes/bake/sourdough',
      [`${site.build}/bakes/rye-bread.html`]: 'bakes/bake/rye-bread',
      [`${site.build}/index.html`]: 'index',
    })
    expect(await site.read('public/bakes/sourdough.html')).toBe(
      '<h1>Sourdough</h1>',
    )
    expect(await site.read('public/index.html')).toBe(
      '<a href="/bakes/sourdough.html">s</a>',
    )
  })

  it("beats the registration's slug, loses to a controller's, and is only a non-empty string", async () => {
    site = await makeSite({ 'src/pages/bakes/bake.hbs': '<p>bake</p>' })
    // What each controller call was given as `options.slug` (GUIDE.md § .pages()).
    const seen = []
    kiss = new Kiss(config())
      .pages({
        view: 'bakes/bake.hbs',
        path: 'bakes',
        slug: 'bake',
        model: [
          { slug: 'rye' },
          { slug: 'wrong', override: 'spelt' },
          // Not a slug: a number, an empty or blank string, or no field at all
          // keeps the registration's `<slug>-N`.
          { slug: 7 },
          { slug: '  ' },
          {},
        ],
        controller: ({ model, slug }) => {
          seen.push(slug)
          return model.override ? { slug: model.override } : {}
        },
      })
      .generate()
    await kiss.complete()

    expect(seen).toEqual(['rye', 'wrong', 'bake-3', 'bake-4', 'bake-5'])
    expect(Object.keys(idsOf(kiss.report())).sort()).toEqual(
      [
        `${site.build}/bakes/bake-3.html`,
        `${site.build}/bakes/bake-4.html`,
        `${site.build}/bakes/bake-5.html`,
        `${site.build}/bakes/rye.html`,
        `${site.build}/bakes/spelt.html`,
      ].sort(),
    )
  })

  it('names the pages the same way on a whole-site replay', async () => {
    site = await makeSite({
      'src/pages/bakes/bake.hbs': '<p>{{model.slug}}</p>',
      'src/pages/index.hbs':
        '<a href="{{link "bakes/bake" slug="spelt"}}">s</a>',
      'src/models/bakes.json': [{ slug: 'sourdough' }, { slug: 'spelt' }],
    })
    kiss = new Kiss(config())
      .pages({ view: 'bakes/bake.hbs', model: 'bakes.json', path: 'bakes' })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    // An edited model is a whole-site rebuild, which replays the registration
    // from its snapshot and reads the records again.
    await site.touch(
      'src/models/bakes.json',
      JSON.stringify([{ slug: 'rye' }, { slug: 'spelt' }]),
    )
    await requestReplay(stateOf(kiss))

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/bakes/rye.html`]: 'bakes/bake/rye',
      [`${site.build}/bakes/spelt.html`]: 'bakes/bake/spelt',
      [`${site.build}/index.html`]: 'index',
    })
    expect(await site.read('public/bakes/rye.html')).toBe('<p>rye</p>')
    expect(await site.read('public/index.html')).toBe(
      '<a href="/bakes/spelt.html">s</a>',
    )
  })

  // diploma-msc's shape: an upcoming course whose controller only says
  // `generate: false` once the course is in the catalog, which is written at
  // the same `/p/<slug>`. The skipped item now carries that slug too, and must
  // claim neither the path nor the id.
  it('lets a skipped record share its slug with a page that is written', async () => {
    site = await makeSite({
      'src/pages/upcoming.hbs': '<p>upcoming</p>',
      'src/pages/catalog.hbs': '<p>catalog</p>',
      'src/pages/index.hbs': '<a href="{{link "p/podiatry"}}">p</a>',
    })
    kiss = new Kiss(config())
      .pages({
        view: 'upcoming.hbs',
        id: 'p',
        path: 'p',
        model: [{ slug: 'podiatry' }, { slug: 'psychology' }],
        controller: ({ model }) =>
          model.slug === 'podiatry' ? { generate: false } : {},
      })
      .page({
        view: 'catalog.hbs',
        path: 'p',
        slug: 'podiatry',
        id: 'p/podiatry',
      })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(kiss.report().ok).toBe(true)
    expect(await site.read('public/p/podiatry.html')).toBe('<p>catalog</p>')
    expect(await site.read('public/p/psychology.html')).toBe('<p>upcoming</p>')
    expect(await site.read('public/index.html')).toBe(
      '<a href="/p/podiatry.html">p</a>',
    )
  })

  it('fails the build when two records carry one slug, naming the path', async () => {
    site = await makeSite({ 'src/pages/bakes/bake.hbs': '<p>bake</p>' })
    kiss = new Kiss(config())
      .pages({
        view: 'bakes/bake.hbs',
        path: 'bakes',
        model: [{ slug: 'rye' }, { slug: 'Rye' }],
      })
      .generate()

    const error = await kiss.complete().catch((err) => err)
    expect(error.failures.map((f) => f.error.message)).toEqual([
      `Page already processed: ${site.build}/bakes/rye.html`,
    ])
  })

  // The Upgrading note's recipe for a site whose pages moved: the record keeps
  // its old `-N` address as an alias, and the host redirects it.
  it('redirects a moved page from its old -N address through the record', async () => {
    site = await makeSite({ 'src/pages/bakes/bake.hbs': '<p>bake</p>' })
    kiss = new Kiss(config({ redirects: { format: 'netlify' } }))
      .pages({
        view: 'bakes/bake.hbs',
        path: 'bakes',
        model: [{ slug: 'rye', aliases: ['/bakes/bakes-bake-1.html'] }],
      })
      .generate()
    await kiss.complete()

    expect(await site.read('public/_redirects')).toBe(
      '/bakes/bakes-bake-1.html /bakes/rye 301\n',
    )
  })

  it("gives the item its path as its id under ids: 'path'", async () => {
    site = await makeSite({ 'src/pages/bakes/bake.hbs': '<p>bake</p>' })
    kiss = new Kiss(config({ ids: 'path' }))
      .pages({
        view: 'bakes/bake.hbs',
        path: 'bakes',
        model: [{ slug: 'sourdough' }],
      })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/bakes/sourdough.html`]: 'bakes/sourdough',
    })
  })
})

// `config.ids: 'path'` (planning/plans/2026-11-05-path-ids.md): a page's
// default id is where it is served, so pages that share a view (pagination,
// a catalog that picks the view per item) each have one. diploma-msc gave
// 123 of 686 pages an explicit id to get this.
describe("ids: 'path'", () => {
  it('gives pages that share a view, and a catalog picking views, an id each, and {{link}} finds them', async () => {
    site = await makeSite({
      'src/pages/blog/listing.hbs': '<p>page {{model.number}}</p>',
      'src/pages/search/course.hbs': '<p>{{model.title}}</p>',
      'src/pages/search/static-courses.hbs': '<p>{{model.title}}</p>',
      'src/pages/index.hbs':
        '<a href="{{link "blog"}}">1</a><a href="{{link "blog/page/2"}}">2</a><a href="{{link "c/acute"}}">c</a><a href="{{link "p/one"}}">p</a>',
    })
    kiss = new Kiss(config({ ids: 'path' }))
      .page({ view: 'blog/listing.hbs', path: 'blog', slug: 'index' })
      .page({ view: 'blog/listing.hbs', path: 'blog/page', slug: '2' })
      .page({ view: 'search/static-courses.hbs', path: 'c', slug: 'acute' })
      .page({ view: 'search/static-courses.hbs', path: 'p', slug: 'one' })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/blog/index.html`]: 'blog',
      [`${site.build}/blog/page/2.html`]: 'blog/page/2',
      [`${site.build}/c/acute.html`]: 'c/acute',
      [`${site.build}/p/one.html`]: 'p/one',
      [`${site.build}/index.html`]: 'index',
    })
    expect(notices).toEqual([])
    expect(await site.read('public/index.html')).toBe(
      '<a href="/blog/">1</a><a href="/blog/page/2.html">2</a><a href="/c/acute.html">c</a><a href="/p/one.html">p</a>',
    )
    expect(kiss.report().ids).toBe('path')
  })

  it("gives a fan-out item its path, ignores a registration id with one notice, and lets a record's id win", async () => {
    site = await makeSite({
      'src/pages/blog/post.hbs': '<p>post</p>',
      // The GUIDE's claim: the `slug=` sugar's first argument is the path
      // prefix under 'path', so it reaches the item written under blog/.
      'src/pages/index.hbs':
        '<a href="{{link "blog" slug="Hello World"}}">h</a>',
    })
    kiss = new Kiss(config({ ids: 'path' }))
      .pages({
        view: 'blog/post.hbs',
        model: [{ title: 'Hello World' }, { title: 'Two', id: 'second' }],
        path: 'blog',
        id: 'posts',
        controller: ({ model }) => ({ slug: model.title }),
      })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/blog/hello-world.html`]: 'blog/hello-world',
      [`${site.build}/blog/two.html`]: 'second',
      [`${site.build}/index.html`]: 'index',
    })
    expect(await site.read('public/index.html')).toBe(
      '<a href="/blog/hello-world.html">h</a>',
    )
    expect(notices).toEqual([
      `ids: 'path' gives each page of blog/post.hbs its own path as its id, so the registration's id "posts" is not used as a prefix`,
    ])
  })

  it('withdraws both ids when two outputs reduce to one key, with no extensionLess anywhere', async () => {
    site = await makeSite({ 'src/pages/a.hbs': 'a', 'src/pages/b.hbs': 'b' })
    kiss = new Kiss(config({ ids: 'path' }))
      .page({ view: 'a.hbs', path: 'courses', slug: 'index' })
      .page({ view: 'b.hbs', slug: 'courses' })
      .generate()
    await kiss.complete()

    expect(kiss.report().pages.map((p) => p.id)).toEqual([null, null])
    expect(notices).toEqual([
      'Two pages share the default id "courses" (a.hbs, b.hbs): neither can be linked — set an explicit id on each',
    ])
  })

  it('keeps a non-HTML extension, as extensionLess writes it', async () => {
    site = await makeSite({ 'src/pages/feed.hbs': '<rss/>' })
    kiss = new Kiss(config({ ids: 'path', extensionLess: true }))
      .page({ view: 'feed.hbs', ext: 'xml' })
      .generate()
    await kiss.complete()
    expect(kiss.report().pages.map((p) => p.id)).toEqual(['feed/index.xml'])
  })

  it('gives an inline template the id of its given slug, and none to a slug the engine invented', async () => {
    site = await makeSite({})
    kiss = new Kiss(config({ ids: 'path' }))
      .page({ view: '<p>given</p>', slug: 'given' })
      .page({ view: '<p>invented</p>' })
      .generate()
    await kiss.complete()
    expect(kiss.report().pages.map((p) => p.id)).toEqual(['given', null])
  })

  it('is site-wide: a per-page config ids is ignored', async () => {
    site = await makeSite({
      'src/blog/x.hbs': 'x',
      'src/pages/blog/x.hbs': 'x',
    })
    kiss = new Kiss(config())
      .page({ view: 'blog/x.hbs', slug: 'y', config: { ids: 'path' } })
      .generate()
    await kiss.complete()
    expect(kiss.report().pages.map((p) => p.id)).toEqual(['blog/x'])
    expect(kiss.report().ids).toBe('view')
  })

  it('refuses an unknown value, naming the two it takes', () => {
    site = { cleanup: async () => {} }
    expect(() => new Kiss({ ids: 'paths', logger: silentLogger })).toThrow(
      `config.ids must be 'view' or 'path' (received "paths")`,
    )
  })
})

describe('id collisions', () => {
  it('fails the build when two pages claim one explicit id', async () => {
    site = await makeSite({
      'src/pages/a.hbs': '<p>a</p>',
      'src/pages/b.hbs': '<p>b</p>',
    })
    kiss = new Kiss(config())
      .page({ view: 'a.hbs', id: 'home' })
      .page({ view: 'b.hbs', id: 'home' })
      .generate()

    const error = await kiss.complete().catch((err) => err)
    expect(error.failures.map((f) => f.error.message)).toEqual([
      'Page id already claimed: home',
    ])
    expect(error.report.ok).toBe(false)
  })

  it('withdraws both default ids when two pages arrive at one, with a notice', async () => {
    site = await makeSite({
      'src/pages/blog/listing.hbs': '<p>page {{model.number}}</p>',
      'src/pages/index.hbs': '<a href="{{link "blog/listing"}}">list</a>',
    })
    kiss = new Kiss(config())
      // The shape this rule exists for: one view registered twice, which is how
      // pagination is written.
      .page({ view: 'blog/listing.hbs', path: 'blog', slug: 'index' })
      .page({ view: 'blog/listing.hbs', path: 'blog/page', slug: '2' })
      .page({ view: 'index.hbs' })
      .generate()

    const error = await kiss.complete().catch((err) => err)
    // The build still queues both pages — it is the *id* that is withdrawn, not
    // the page — and only the page that tried to link it failed.
    expect(notices).toEqual([
      'Two pages share the default id "blog/listing" (blog/listing.hbs, blog/listing.hbs): neither can be linked — set an explicit id on each',
    ])
    expect(error.failures.map((f) => f.error.message)).toEqual([
      `link: id "blog/listing" is the default id of more than one page (blog/listing.hbs, blog/listing.hbs), so no page claims it — set an explicit id (asked by index.hbs / /)`,
    ])
    // Withdrawn means withdrawn: neither page carries the id on the record.
    expect(
      error.report.pages
        .filter((p) => p.view === 'blog/listing.hbs')
        .map((p) => p.id),
    ).toEqual([null, null])
  })

  it('lets an explicit id beat a default one, and says which page lost', async () => {
    site = await makeSite({
      'src/pages/blog.hbs': '<p>the listing</p>',
      'src/pages/blog/index.hbs': '<p>the section</p>',
      'src/pages/index.hbs': '<a href="{{link "blog"}}">list</a>',
    })
    kiss = new Kiss(config())
      .page({ view: 'blog.hbs' })
      // Claims the id `blog.hbs` would have defaulted to.
      .page({ view: 'blog/index.hbs', id: 'blog' })
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(notices).toEqual([
      'Page id "blog" is claimed by blog/index.hbs, so the default id of blog.hbs is withdrawn: set an explicit id to link to it',
    ])
    // The explicit page is what the link resolves to, and the loser reports no
    // id at all.
    expect(await site.read('public/index.html')).toContain('href="/blog/"')
    expect(idsOf(kiss.report())).toMatchObject({
      [`${site.build}/blog.html`]: null,
      [`${site.build}/blog/index.html`]: 'blog',
    })
  })
})

describe('{{link}} in a real site', () => {
  const FILES = {
    'src/layouts/layout.hbs': [
      '<!doctype html><html><body>',
      '<nav>',
      '<a href="{{link "index"}}">Home</a>',
      '<a href="{{link "about"}}">About</a>',
      '<a href="{{link "blog/post" slug="Cascara Experiment"}}">Post</a>',
      '<a href="{{link "data"}}">Data</a>',
      '<a href="{{link "about" absolute=true}}">About, absolutely</a>',
      '<a href="{{link "data" absolute=true}}">Data, absolutely</a>',
      '<a href="{{link "about" canonical=true}}">About, canonically</a>',
      '</nav>',
      '{{#block "body"}}{{/block}}',
      '</body></html>',
    ].join(''),
    'src/pages/index.hbs':
      '{{#extend "layout"}}{{#content "body"}}<p>home</p>{{/content}}{{/extend}}',
    'src/pages/about.hbs': '<p>about</p>',
    'src/pages/data.hbs': '{"ok":true}',
    'src/pages/blog/post.hbs': '<p>{{model.title}}</p>',
  }

  const withLinks = (extra = {}) =>
    new Kiss(config(extra))
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs' })
      // An `index.<ext>` page: a file, not a directory index, in both the
      // relative and the absolute form.
      .page({ view: 'data.hbs', path: 'data', slug: 'index', ext: 'json' })
      .pages({
        view: 'blog/post.hbs',
        path: 'blog',
        model: [{ title: 'Cascara Experiment', slug: 'Cascara Experiment' }],
        controller: ({ model }) => ({ slug: model.slug }),
      })
      .generate()

  it('renders the path each page is actually served at, extensions and all', async () => {
    site = await makeSite(FILES)
    kiss = withLinks()
    await kiss.complete()

    const home = await site.read('public/index.html')
    expect(home).toContain('href="/"')
    expect(home).toContain('href="/about.html"')
    expect(home).toContain('href="/blog/cascara-experiment.html"')
    expect(home).toContain('href="/data/index.json"')
    expect(home).toContain(`href="${SITE_URL}/about.html"`)
    // The case `toAbsoluteUrl` would have got wrong: `/data/` is a directory
    // with no index.html in it.
    expect(home).toContain(`href="${SITE_URL}/data/index.json"`)
    expect(home).toContain('href="/about"')
  })

  it('follows the same pages under extensionLess, with no template change', async () => {
    site = await makeSite(FILES)
    kiss = withLinks({ extensionLess: true })
    await kiss.complete()

    const home = await site.read('public/index.html')
    expect(home).toContain('href="/"')
    expect(home).toContain('href="/about/"')
    expect(home).toContain('href="/blog/cascara-experiment/"')
    // `extLess` is ignored for a slug of `index`, so this page does not move.
    expect(home).toContain('href="/data/index.json"')
    expect(home).toContain(`href="${SITE_URL}/about/"`)
    // Where the site is extension-less the served and canonical forms coincide.
    expect(home).toContain('href="/about/"')
  })

  it('reports no broken links for a site linked entirely by id', async () => {
    site = await makeSite(FILES)
    kiss = withLinks()
    await kiss.complete()

    const { links } = kiss.report()
    expect(links.broken).toEqual([])
    // Every `{{link}}` the layout wrote was classified and resolved, the
    // absolute pair included — a count, not a zero, so the assertion cannot
    // pass by the scan having seen nothing.
    expect(links.checked).toBeGreaterThan(0)
  })

  it('does not list a link to a page that failed to render as broken', async () => {
    site = await makeSite({
      ...FILES,
      'src/pages/index.hbs':
        '<a href="{{link "about"}}">About</a><a href="{{link "gone"}}">Gone</a>',
      // The page exists in the registry and claims an id, but its view does
      // not, so it writes no bytes. Its own failure is the finding; a second
      // "broken link" line for every page that links to it is the same
      // finding again (spec § 5.2, § 6 b).
      'src/pages/about.hbs': '<p>about</p>',
    })
    kiss = new Kiss(config())
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs' })
      .page({ view: 'gone.hbs' })
      .generate()

    const error = await kiss.complete().catch((err) => err)
    expect(error.report.links.broken).toEqual([])
    expect(error.failures.map((f) => f.view)).toEqual(['gone.hbs'])
  })
})

describe('what can be linked', () => {
  const LATE = {
    'src/pages/index.hbs': '<a href="{{link "late"}}">Late</a>',
    'src/pages/late.hbs': '<p>late</p>',
  }

  it('resolves a page registered after .generate() when its model settles in time', async () => {
    site = await makeSite(LATE)
    kiss = new Kiss(config())
    kiss.page({ view: 'index.hbs' }).generate()
    // Synchronously after the call: the model chain settles in microtasks,
    // before generate's own `.then` iterates the stack.
    kiss.page({ view: 'late.hbs' })
    await kiss.complete()

    expect(await site.read('public/index.html')).toContain('href="/late.html"')
  })

  it('fails the linking page when the late registration is deferred', async () => {
    site = await makeSite(LATE)
    kiss = new Kiss(config())
    kiss.page({ view: 'index.hbs' }).generate()
    // Registered after that render pass has finished, rather than in the
    // microtasks before it: order-dependent and unsupported, and it fails
    // loudly rather than shipping a bad href. (A wall-clock delay would race
    // the asset copy the render pass waits on, which is the race itself.)
    await Promise.allSettled(stateOf(kiss).build.generating)
    kiss.page({ view: 'late.hbs' })

    const error = await kiss.complete().catch((err) => err)
    expect(error.failures[0].error.message).toContain(
      'link: no page with id "late"',
    )
  })

  it('names the nearest id when the id is a typo', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<a href="{{link "abuot"}}">About</a>',
      'src/pages/about.hbs': '<p>about</p>',
    })
    kiss = new Kiss(config()).scan().generate()

    const error = await kiss.complete().catch((err) => err)
    expect(error.failures[0].error.message).toContain(
      'link: no page with id "abuot". Did you mean "about"? (asked by index.hbs',
    )
  })

  it('says how many ids the build has when none is close', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<a href="{{link "zzzzzz"}}">Nowhere</a>',
      'src/pages/about.hbs': '<p>about</p>',
    })
    kiss = new Kiss(config()).scan().generate()

    const error = await kiss.complete().catch((err) => err)
    expect(error.failures[0].error.message).toContain(
      "This build has 2 ids; each page's is its `id` in kiss-ssg check's JSON report.",
    )
  })

  it('sees the new registry after a whole-site replay', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<a href="{{link "about"}}">About</a>',
      'src/pages/about.hbs': '<p>about</p>',
    })
    kiss = new Kiss(config()).scan().generate()
    await kiss.complete()
    expect(await site.read('public/index.html')).toContain('href="/about.html"')

    // A replay throws the whole stack away and rebuilds it; a lookup that had
    // captured the array (or an index built at helper registration) would serve
    // the first build's registry forever.
    await site.touch('src/pages/contact.hbs', '<p>contact</p>')
    await site.touch(
      'src/pages/index.hbs',
      '<a href="{{link "contact"}}">Contact</a>',
    )
    await requestReplay(stateOf(kiss))

    expect(await site.read('public/index.html')).toContain(
      'href="/contact.html"',
    )
  })
})

describe('the record', () => {
  it('carries each page id on the report, the site map and last-build.json', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<p>home</p>',
      'src/pages/about.hbs': '<p>about</p>',
      'src/pages/blog/listing.hbs': '<p>listing</p>',
    })
    // `KISS_AIKB` is read from `process.env` as the build settles, exactly as
    // `kiss-ssg aikb` sets it — the only thing that writes the folder.
    vi.stubEnv('KISS_AIKB', '1')
    kiss = new Kiss(
      config({ folders: { ...site.folders, aikb: `${site.root}/AIKB` } }),
    )
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs', id: 'about-us' })
      // Two registrations of one view: the withdrawn default id is `none` on
      // the map rather than an id `{{link}}` would refuse.
      .page({ view: 'blog/listing.hbs', path: 'blog', slug: 'index' })
      .page({ view: 'blog/listing.hbs', path: 'blog/page', slug: '2' })
      .generate()
    await kiss.complete()

    expect(idsOf(kiss.report())).toEqual({
      [`${site.build}/index.html`]: 'index',
      [`${site.build}/about.html`]: 'about-us',
      [`${site.build}/blog/index.html`]: null,
      [`${site.build}/blog/page/2.html`]: null,
    })

    // The map is the same identity one file over, and it is read as the link
    // autocomplete — so the id sits right after the output path, in the JSON
    // rows and as the `Id` column of the markdown table.
    const map = JSON.parse(await site.read('AIKB/site-map.json'))
    expect(map.pages.map((page) => [page.buildTo, page.id])).toEqual([
      [`${site.build}/about.html`, 'about-us'],
      [`${site.build}/blog/index.html`, null],
      [`${site.build}/blog/page/2.html`, null],
      [`${site.build}/index.html`, 'index'],
    ])
    expect(Object.keys(map.pages[0])).toEqual([
      'buildTo',
      'id',
      'view',
      'model',
      'controller',
      'partials',
    ])
    const mapMd = await site.read('AIKB/site-map.md')
    // The column, right after Output. `table()` pads to the widest cell, so the
    // header is matched by shape rather than by its exact spacing.
    expect(mapMd).toMatch(
      /\| Output +\| Id +\| View +\| Model +\| Controller +\| Partials & layouts +\|/,
    )
    expect(mapMd).toContain('`about-us`')
    // `none`, the same word the Model and Controller columns use for nothing.
    expect(mapMd).toMatch(/blog\/page\/2\.html` +\| none +\|/)

    const last = JSON.parse(await site.read('AIKB/last-build.json'))
    expect(last.pages.map((page) => page.id)).toEqual(
      kiss.report().pages.map((page) => page.id),
    )
  })
})

describe('dev mode', () => {
  it('warns and renders # instead of failing the page', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<a href="{{link "nope"}}">Nope</a>',
    })
    kiss = new Kiss(config({ dev: true, port: 0, livereloadPort: 0 }))
      .page({ view: 'index.hbs' })
      .generate()
    await kiss.complete()

    expect(await site.read('public/index.html')).toContain('href="#"')
    expect(
      warnings.some((w) => w.includes('link: no page with id "nope"')),
    ).toBe(true)
  })
})
