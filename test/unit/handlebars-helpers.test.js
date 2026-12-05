import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import path from 'node:path'
import Handlebars from 'handlebars'
import MarkdownIt from 'markdown-it'
import { registerHandlebarsHelpers } from '../../lib/handlebars-helpers.js'
import { createAssetManifest } from '../../lib/asset-manifest.js'
import { KissPage } from '../../lib/kiss-page.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

let hbs
let warnings
let errors
const render = (src, ctx = {}) => hbs.compile(src)(ctx)

// A recording logger so the degrade-instead-of-throw paths can assert that the
// template author was told, not just that nothing blew up.
const makeHbs = (config = {}, assets, lookupPage, pageIds) => {
  const env = Handlebars.create()
  registerHandlebarsHelpers(
    env,
    { dev: false, sass: { includePaths: [] }, ...config },
    {
      assets,
      lookupPage,
      pageIds,
      markdown: new MarkdownIt({ html: true, xhtmlOut: true, breaks: true }),
      logger: {
        ...silentLogger,
        warn: (...args) => warnings.push(args),
        error: (...args) => errors.push(args),
      },
    },
  )
  return env
}

beforeEach(() => {
  warnings = []
  errors = []
  hbs = makeHbs()
})

describe('markdown', () => {
  it('renders a block and an inline string', () => {
    expect(render('{{#markdown}}# Hi{{/markdown}}')).toContain('<h1>Hi</h1>')
    expect(render('{{markdown text}}', { text: '**b**' })).toContain(
      '<strong>b</strong>',
    )
  })

  it('renders nothing and warns for null, a plain object or an array', () => {
    expect(render('{{markdown intro}}', { intro: null })).toBe('')
    expect(render('{{markdown model}}', { model: { a: 1 } })).toBe('')
    expect(render('{{markdown list}}', { list: ['a'] })).toBe('')
    expect(warnings).toHaveLength(3)
    expect(errors).toHaveLength(3)
  })

  it('renders nothing and warns for an undefined value or another type', () => {
    expect(render('{{markdown missing}}')).toBe('')
    expect(warnings).toHaveLength(1)
    expect(errors).toHaveLength(0)
    expect(render('{{markdown n}}', { n: 42 })).toBe('')
    expect(warnings).toHaveLength(2)
    expect(errors).toHaveLength(1)
  })
})

describe('sass', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
    site = undefined
  })

  it('compiles an inline block', () => {
    expect(render('{{#sass}}$c: red; a { color: $c }{{/sass}}')).toContain(
      'color: red',
    )
  })

  it('compiles a file given as an absolute path', async () => {
    site = await makeSite({ 'css/main.scss': '$c: red; b { color: $c }' })
    expect(render(`{{#sass "${site.root}/css/main.scss"}}{{/sass}}`)).toContain(
      'color:red',
    )
  })

  it('resolves a relative file against process.cwd(), expanded only in dev', async () => {
    site = await makeSite({ 'css/rel.scss': '$c: blue; i { color: $c }' })
    const relative = path
      .relative(process.cwd(), `${site.root}/css/rel.scss`)
      .replace(/\\/g, '/')
    expect(render(`{{sass "${relative}"}}`)).toContain('color:blue')
    const dev = makeHbs({ dev: true })
    expect(dev.compile(`{{sass "${relative}"}}`)({})).toContain('color: blue')
  })
})

describe('offset and stringify', () => {
  it('offset adds one; stringify pretty-prints', () => {
    expect(render('{{offset i}}', { i: 0 })).toBe('1')
    expect(render('{{{stringify o}}}', { o: { a: 1 } })).toBe(
      JSON.stringify({ a: 1 }, null, 3),
    )
  })
})

describe('isActive', () => {
  const tpl = '{{#isActive page href=href}}[{{active}}]{{/isActive}}'

  // The trap two independent agents fell into on a fresh site, one of them
  // shipping a nav of five blank links on a green build. The block context was
  // built from the hash ALONE, so a data-driven nav —
  // `{{#each nav}}{{#isActive ../page href=href}}{{label}}{{/isActive}}{{/each}}`
  // — rendered nothing for `{{label}}`, because the surrounding `{{#each}}`
  // item was not in scope inside the block. Nothing warned: the helper cannot
  // tell a missing key from one the caller never wanted.
  it('keeps the surrounding context visible inside the block', () => {
    const nav = [
      { href: '/about', label: 'About' },
      { href: '/contact', label: 'Contact' },
    ]
    const out = render(
      '{{#each nav}}{{#isActive ../page href=href}}{{label}}:{{active}} {{/isActive}}{{/each}}',
      { page: { pageURL: 'about.html' }, nav },
    )
    expect(out).toBe('About:active Contact: ')
  })

  // `@current` is the exact page, whatever `folderMatch` says. It was a
  // context key, `current`, from round 9, which hid a site's own `current`
  // and needed a warning, a mark and a shape check in turn, each of which
  // failed in the next review (rounds 10-14). As private data, like
  // `@index`, it collides with nothing, so the tests are about the answer.
  it('gives the exact page as @current, and leaves a site key called current alone', () => {
    const nav = [
      { href: '/docs', current: 'yes' },
      { href: '/docs/intro', current: 'no' },
    ]
    const out = render(
      '{{#each nav}}{{#isActive ../page href=href folderMatch=true}}{{current}}:{{active}}:{{@current}} {{/isActive}}{{/each}}',
      { page: { pageURL: 'docs/intro.html' }, nav },
    )
    expect(out).toBe('yes:active:false no:active:true ')
    expect(warnings).toEqual([])
  })

  it('answers @current for each block, nested or through a partial', () => {
    hbs.registerPartial(
      'item',
      '{{#isActive page href=h}}{{@current}}{{/isActive}}',
    )
    const out = render(
      '{{#isActive page href="/"}}{{@current}}|{{#isActive ../page href="/about"}}{{@current}}{{/isActive}}|{{> item page=page h="/about"}}|{{@current}}{{/isActive}}',
      { page: { pageURL: 'about.html' } },
    )
    expect(out).toBe('false|true|true|false')
    expect(warnings).toEqual([])
  })

  // Round 19: a nav item with no href was coalesced to '', the home page's
  // key, so on the home page it got aria-current="page" beside the real Home
  // link. A missing href names no page; an explicit href="" still names home.
  it('is never @current without an href, though an explicit "" is home', () => {
    const t =
      '{{#each nav}}{{#isActive ../page href=href}}{{label}}:{{@current}} {{/isActive}}{{/each}}'
    const nav = [{ label: 'none' }, { label: 'home', href: '' }]
    expect(render(t, { page: { pageURL: 'index.html' }, nav })).toBe(
      'none:false home:true ',
    )
  })

  // Round 20: round 19 required a string href, and a SafeString from a
  // helper (as `link`, `asset`, `absUrl` or a site helper may return) set
  // {{active}} but never {{@current}}. Missing means null or undefined.
  it('gives @current for an href a helper returned as a SafeString', () => {
    hbs.registerHelper('safe', (s) => new hbs.SafeString(s))
    expect(
      render(
        '{{#isActive page href=(safe "/about")}}[{{active}}|{{@current}}]{{/isActive}}',
        { page: { pageURL: 'about.html' } },
      ),
    ).toBe('[active|true]')
  })

  it('keeps @current inside the block', () => {
    expect(
      render('{{#isActive page href="/about"}}{{/isActive}}[{{@current}}]', {
        page: { pageURL: 'about.html' },
      }),
    ).toBe('[]')
  })

  it('lets the hash win over a same-named key in the surrounding context', () => {
    expect(
      render(
        '{{#isActive page href="/about" label="Hash"}}{{label}}{{/isActive}}',
        {
          page: { pageURL: 'about.html' },
          label: 'Context',
        },
      ),
    ).toBe('Hash')
  })
  it('matches the page URL exactly, treating index as /', () => {
    expect(
      render(tpl, { page: { pageURL: 'about.html' }, href: '/about' }),
    ).toBe('[active]')
    expect(render(tpl, { page: { pageURL: 'index.html' }, href: '/' })).toBe(
      '[active]',
    )
    expect(
      render(tpl, { page: { pageURL: 'about.html' }, href: '/contact' }),
    ).toBe('[]')
  })

  it('matches by folder when folderMatch is set', () => {
    const t =
      '{{#isActive page href="/docs" folderMatch=true}}[{{active}}]{{/isActive}}'
    expect(render(t, { page: { pageURL: 'docs/intro.html' } })).toBe('[active]')
  })

  describe('folderMatch compares path segments, not substrings', () => {
    const t =
      '{{#isActive page href=href folderMatch=true}}[{{active}}]{{/isActive}}'
    const cases = [
      ['blog/post.html', '/blog', '[active]'],
      ['my-blog-post.html', '/blog', '[]'],
      ['abc/index.html', '/a', '[]'],
      ['news/docs-archive.html', '/docs', '[]'],
      ['foo/bar/docs.html', '/docs', '[]'],
      ['products/index.html', '/product', '[]'],
    ]
    it.each(cases)('%s against %s renders %s', (pageURL, href, expected) => {
      expect(render(t, { page: { pageURL }, href })).toBe(expected)
    })

    it('an empty href matches the root page only', () => {
      const empty =
        '{{#isActive page href="" folderMatch=true}}[{{active}}]{{/isActive}}'
      expect(render(empty, { page: { pageURL: 'anything.html' } })).toBe('[]')
      expect(render(empty, { page: { pageURL: 'index.html' } })).toBe(
        '[active]',
      )
    })

    // Round 21: a missing href was read as '' and marked the home page, so a
    // nav item with no href (a label, a separator) got the class there, while
    // @current (round 19) did not. A missing href names no page, for both.
    it('a missing href matches no page, not even the root', () => {
      const missing =
        '{{#isActive page folderMatch=true}}[{{active}}|{{@current}}]{{/isActive}}'
      expect(render(missing, { page: { pageURL: 'index.html' } })).toBe(
        '[|false]',
      )
    })
  })

  describe('the same href works under either extensionLess setting', () => {
    const pageURLFor = (slug, extLess) => {
      const page = new KissPage('view.hbs', { hbs, logger: silentLogger })
      page.slug = slug
      page.extLess = extLess
      return page.pageURL()
    }
    const table = [
      [false, 'about', '/about', '[active]'],
      [false, 'about', '/about/', '[active]'],
      [false, 'about', '/', '[]'],
      [false, 'index', '/about', '[]'],
      [false, 'index', '/about/', '[]'],
      [false, 'index', '/', '[active]'],
      [true, 'about', '/about', '[active]'],
      [true, 'about', '/about/', '[active]'],
      [true, 'about', '/', '[]'],
      [true, 'index', '/about', '[]'],
      [true, 'index', '/about/', '[]'],
      [true, 'index', '/', '[active]'],
    ]
    it.each(table)(
      'extensionLess=%s, %s page, href=%s renders %s',
      (extLess, slug, href, expected) => {
        const pageURL = pageURLFor(slug, extLess)
        expect(render(tpl, { page: { pageURL }, href })).toBe(expected)
      },
    )
  })

  describe('degrades to inactive instead of throwing', () => {
    it('treats an explicitly undefined href as the home page href', () => {
      expect(render(tpl, { page: { pageURL: 'a.html' } })).toBe('[]')
      expect(warnings).toHaveLength(0)
    })

    it('warns when the page context carries no pageURL', () => {
      expect(
        render('{{#isActive page href="/x"}}[{{active}}]{{/isActive}}', {
          page: {},
        }),
      ).toBe('[]')
      expect(warnings).toHaveLength(1)
    })

    it('warns when the page argument is missing altogether', () => {
      expect(render('{{#isActive href="/x"}}[{{active}}]{{/isActive}}')).toBe(
        '[]',
      )
      expect(warnings).toHaveLength(1)
    })

    it('renders nothing when used as a non-block helper', () => {
      expect(render('{{isActive page href="/x"}}', { page: {} })).toBe('')
      expect(warnings).toHaveLength(1)
    })
  })
})

describe('canonical', () => {
  const pageURLFor = (slug, extLess) => {
    const page = new KissPage('view.hbs', { hbs, logger: silentLogger })
    page.slug = slug
    page.extLess = extLess
    return page.pageURL()
  }

  beforeEach(() => {
    hbs = makeHbs({ siteUrl: 'https://e.com' })
  })

  it('joins siteUrl to the page URL, without the extension', () => {
    expect(render('{{canonical}}', { pageURL: 'about.html' })).toBe(
      'https://e.com/about',
    )
  })

  it('gives the home page the site root with one trailing slash', () => {
    expect(render('{{canonical}}', { pageURL: 'index.html' })).toBe(
      'https://e.com/',
    )
  })

  it('keeps a nested page nested', () => {
    expect(render('{{canonical}}', { pageURL: 'blog/2026/post.html' })).toBe(
      'https://e.com/blog/2026/post',
    )
  })

  // Changed deliberately: a directory index is served at the URL with the
  // trailing slash, and a static host answers the bare path with a 301. The
  // canonical must be the URL that returns 200.
  it('gives a directory index the trailing slash the host serves', () => {
    expect(render('{{canonical}}', { pageURL: 'courses/index.html' })).toBe(
      'https://e.com/courses/',
    )
  })

  // Under `extensionLess` every page but the home page *is* a directory index
  // (`about/index.html`), so its canonical ends in `/` too — that is the URL
  // the host serves, so the two settings legitimately differ here.
  const table = [
    [false, 'about', 'https://e.com/about'],
    [true, 'about', 'https://e.com/about/'],
    [false, 'index', 'https://e.com/'],
    [true, 'index', 'https://e.com/'],
  ]
  it.each(table)(
    'canonicalises the built URL with extensionLess=%s on the %s page',
    (extLess, slug, expected) => {
      const pageURL = pageURLFor(slug, extLess)
      expect(render('{{canonical}}', { pageURL })).toBe(expected)
    },
  )

  it('does not double the slash when siteUrl carries one', () => {
    hbs = makeHbs({ siteUrl: 'https://e.com/' })
    expect(render('{{canonical}}', { pageURL: 'about.html' })).toBe(
      'https://e.com/about',
    )
    expect(render('{{canonical}}', { pageURL: 'index.html' })).toBe(
      'https://e.com/',
    )
  })

  it('follows a siteUrl the page overrides for itself', () => {
    expect(
      render('{{canonical}}', {
        pageURL: 'about.html',
        config: { siteUrl: 'https://de.example' },
      }),
    ).toBe('https://de.example/about')
  })

  it('renders nothing and warns once per page when there is no siteUrl', () => {
    hbs = makeHbs()
    expect(render('{{canonical}}{{canonical}}', { pageURL: 'a.html' })).toBe('')
    expect(warnings).toHaveLength(1)
    render('{{canonical}}', { pageURL: 'b.html' })
    expect(warnings).toHaveLength(2)
  })

  it('finds the page when passed a context, as v1 templates did', () => {
    expect(render('{{canonical this}}', { pageURL: 'about.html' })).toBe(
      'https://e.com/about',
    )
    expect(warnings).toHaveLength(0)
  })

  it('warns rather than guessing when there is no page context', () => {
    expect(render('{{canonical}}')).toBe('')
    expect(warnings).toHaveLength(1)
  })
})

describe('absUrl', () => {
  beforeEach(() => {
    hbs = makeHbs({ siteUrl: 'https://e.com/' })
  })

  // `about/` and `/about/index.html` changed deliberately: a trailing slash is
  // now preserved rather than trimmed, and an `index` segment becomes one,
  // because that is the URL a static host serves without a redirect. A bare
  // path still stays bare.
  const paths = [
    ['/about', 'https://e.com/about'],
    ['about', 'https://e.com/about'],
    ['about/', 'https://e.com/about/'],
    ['css/site.css', 'https://e.com/css/site.css'],
    ['/about/index.html', 'https://e.com/about/'],
    ['/courses/index.html', 'https://e.com/courses/'],
  ]
  it.each(paths)('resolves %s to %s', (p, expected) => {
    expect(render('{{absUrl p}}', { p })).toBe(expected)
  })

  it('returns an already absolute URL unchanged, siteUrl or not', () => {
    const cdn = 'https://cdn.example/logo.png'
    expect(render('{{absUrl p}}', { p: cdn })).toBe(cdn)
    hbs = makeHbs()
    expect(render('{{absUrl p}}', { p: cdn })).toBe(cdn)
    expect(warnings).toHaveLength(0)
  })

  it('is the page canonical when called with no path', () => {
    expect(render('{{absUrl}}', { pageURL: 'about.html' })).toBe(
      'https://e.com/about',
    )
    expect(render('{{absUrl}}', { pageURL: 'courses/index.html' })).toBe(
      'https://e.com/courses/',
    )
  })

  it('renders nothing and warns once per page when there is no siteUrl', () => {
    hbs = makeHbs()
    expect(render('{{absUrl "/a"}}{{absUrl "/b"}}', {})).toBe('')
    expect(warnings).toHaveLength(1)
  })

  it('warns when the path it was handed is not a string', () => {
    expect(render('{{absUrl p}}', { p: null })).toBe('')
    expect(warnings).toHaveLength(1)
  })
})

describe('env', () => {
  it('chooses the branch by config.dev', () => {
    expect(render('{{#env is="prod"}}P{{else}}D{{/env}}')).toBe('P')
    const dev = makeHbs({ dev: true })
    expect(dev.compile('{{#env is="dev"}}D{{else}}P{{/env}}')({})).toBe('D')
  })

  it('renders the inverse for an environment name it does not know', () => {
    expect(render('{{#env is="staging"}}X{{else}}Y{{/env}}')).toBe('Y')
  })

  it('renders nothing and logs when "is" is missing or not a string', () => {
    expect(render('{{#env}}X{{else}}Y{{/env}}')).toBe('')
    expect(render('{{#env is=n}}X{{else}}Y{{/env}}', { n: 5 })).toBe('')
    expect(errors).toHaveLength(2)
  })
})

describe('lookup', () => {
  const obj = { present: 'yes' }

  it('returns the value with no warning when the key is present', () => {
    expect(render('{{lookup obj "present"}}', { obj })).toBe('yes')
    expect(warnings).toHaveLength(0)
  })

  it('renders nothing and warns naming the key when it is undefined', () => {
    expect(render('{{lookup obj "missing"}}', { obj })).toBe('')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].join(' ')).toContain("'missing'")
  })

  it('names the page view when the root context carries one', () => {
    render('{{lookup obj "missing"}}', { obj, view: 'handbooks/uob.hbs' })
    expect(warnings[0].join(' ')).toContain('handbooks/uob.hbs')
  })

  it('warns once per page per key, however many times it is called', () => {
    render('{{lookup obj "a"}}{{lookup obj "a"}}{{lookup obj "b"}}', { obj })
    expect(warnings).toHaveLength(2)
    render('{{lookup obj "a"}}', { obj })
    expect(warnings).toHaveLength(3)
  })

  it('refuses prototype access exactly as the built-in does', () => {
    const plain = Handlebars.create()
    for (const key of ['__proto__', 'constructor']) {
      const src = `[{{lookup obj "${key}"}}]`
      expect(render(src, { obj })).toBe(plain.compile(src)({ obj }))
    }
  })

  it('still renders a dynamic partial whose key is present', () => {
    hbs.registerPartial('greeting', 'Hi')
    expect(render('{{> (lookup . "p")}}', { p: 'greeting' })).toBe('Hi')
    expect(warnings).toHaveLength(0)
  })

  it('fails the render as before when a dynamic partial key is missing', () => {
    expect(() => render('{{> (lookup . "p")}}', {})).toThrow(
      'The partial undefined could not be found',
    )
    expect(warnings).toHaveLength(1)
    expect(warnings[0].join(' ')).toContain("'p'")
  })
})

describe('asset', () => {
  const manifestOf = (entries) => {
    const manifest = createAssetManifest()
    manifest.reconcile('fixture', new Map(Object.entries(entries)))
    return manifest
  }
  const plain = { 'css/site.css': 'css/site.css' }
  const hashed = { 'css/site.css': 'css/site.a1b2c3d4.css' }

  it('is the plain site-relative path when no policy is on', () => {
    hbs = makeHbs({ assets: { hash: false, version: null } }, manifestOf(plain))
    expect(render('{{asset "css/site.css"}}')).toBe('css/site.css')
  })

  it('is the hashed name the copy emitted when hashing is on', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    expect(render('{{asset "css/site.css"}}')).toBe('css/site.a1b2c3d4.css')
  })

  it('leaves the base to the template', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    // Root-relative, and the relative climb the layouts use, from one helper.
    expect(render('/{{asset "css/site.css"}}')).toBe('/css/site.a1b2c3d4.css')
    expect(render('{{root}}{{asset "css/site.css"}}', { root: '../' })).toBe(
      '../css/site.a1b2c3d4.css',
    )
  })

  it('appends the version query when a version is set', () => {
    hbs = makeHbs(
      { assets: { hash: false, version: '1.2.3' } },
      manifestOf(plain),
    )
    expect(render('{{asset "css/site.css"}}')).toBe('css/site.css?v=1.2.3')
    expect(render('/{{asset "css/site.css"}}')).toBe('/css/site.css?v=1.2.3')
  })

  it('ignores the version when hashing is on — the name already carries it', () => {
    hbs = makeHbs(
      { assets: { hash: true, version: '1.2.3' } },
      manifestOf(hashed),
    )
    expect(render('{{asset "css/site.css"}}')).toBe('css/site.a1b2c3d4.css')
  })

  it('takes a leading slash or none', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    expect(render('{{asset "/css/site.css"}}')).toBe('css/site.a1b2c3d4.css')
  })

  it('composes with absUrl, keeping the hashed extension', () => {
    hbs = makeHbs(
      { siteUrl: 'https://e.com', assets: { hash: true, version: null } },
      manifestOf(hashed),
    )
    expect(render('{{absUrl (asset "css/site.css")}}')).toBe(
      'https://e.com/css/site.a1b2c3d4.css',
    )
    expect(warnings).toHaveLength(0)
  })

  it('composes with absUrl, keeping the version query unescaped', () => {
    hbs = makeHbs(
      { siteUrl: 'https://e.com/', assets: { hash: false, version: '1.2.3' } },
      manifestOf(plain),
    )
    expect(render('{{absUrl (asset "css/site.css")}}')).toBe(
      'https://e.com/css/site.css?v=1.2.3',
    )
    expect(warnings).toHaveLength(0)
  })

  it('passes a URL on another domain through untouched', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    const cdn = 'https://cdn.example/site.css'
    expect(render('{{asset p}}', { p: cdn })).toBe(cdn)
    expect(render('{{absUrl (asset p)}}', { p: cdn })).toBe(cdn)
    expect(warnings).toHaveLength(0)
  })

  // The case for failing rather than warning is that a rejected reference would
  // otherwise be a 404. That is true of a missing file and false of all four
  // shapes below, so failing them was the fix overreaching: an SVG sprite
  // reference `img/logo.svg#symbol` names a file that IS in the manifest, and
  // the build died telling the author it was not. `lib/links.js` already
  // settles what counts as a reference into this build; `asset` follows it.
  describe('references that are not a path into this build', () => {
    const shapes = [
      ['a protocol-relative host', '//cdn.example/x.css'],
      ['a data: URI', 'data:image/png;base64,AA'],
      ['a mailto: scheme', 'mailto:hi@example.com'],
      ['an http URL', 'https://cdn.example/x.css'],
    ]
    it.each(shapes)('passes %s through untouched', (_name, value) => {
      hbs = makeHbs({}, manifestOf(plain))
      expect(render(`{{asset "${value}"}}`)).toBe(value)
    })
  })

  describe('a query or fragment on a path that IS in the build', () => {
    it('keeps the fragment, and resolves the file', () => {
      hbs = makeHbs({}, manifestOf(plain))
      expect(render('{{asset "css/site.css#symbol"}}')).toBe(
        'css/site.css#symbol',
      )
    })

    it('keeps the fragment under a renaming policy', () => {
      hbs = makeHbs(
        { assets: { hash: true, version: null } },
        manifestOf(hashed),
      )
      expect(render('{{asset "css/site.css#symbol"}}')).toBe(
        'css/site.a1b2c3d4.css#symbol',
      )
    })

    it('keeps the author query, and does not add a second one under version', () => {
      hbs = makeHbs(
        { assets: { hash: false, version: '1.4.5' } },
        manifestOf(plain),
      )
      const out = render('{{asset "css/site.css?v=1"}}')
      expect(out).toContain('css/site.css?v')
      expect(out).not.toContain('1.4.5')
    })

    it('still fails when the path under the query is not in the build', () => {
      hbs = makeHbs({}, manifestOf(plain))
      expect(() => render('{{asset "css/nope.css?v=1"}}')).toThrow(
        /css\/nope\.css/,
      )
    })

    // The message used to name only the lookup key, so an author who wrote
    // `{{asset "/css/nope.css#x"}}` was told `'css/nope.css'` was missing — a
    // string that does not appear in their template, and a file that may well
    // be there under the fragment they actually got wrong. It names what was
    // written, and the key underneath it when the two differ.
    it('names the reference the template wrote and the key it looked up', () => {
      hbs = makeHbs({}, manifestOf(plain))
      expect(() => render('{{asset "/css/nope.css#x"}}')).toThrow(
        /asset: '\/css\/nope\.css#x' is not in the build/,
      )
      expect(() => render('{{asset "/css/nope.css#x"}}')).toThrow(
        /emitted 'css\/nope\.css'\./,
      )
    })

    it('names the path once when the reference is the path', () => {
      hbs = makeHbs({}, manifestOf(plain))
      expect(() => render('{{asset "css/typo.css"}}')).toThrow(
        /asset: 'css\/typo\.css' is not in the build.* emitted it\./,
      )
    })
  })

  // A path no copy emitted fails the build, the same shape as `{{link}}` on an
  // id no page claims — they are the two halves of "never hand-write an
  // internal URL" and they used to be checked to different depths. Warning and
  // rendering meant the build passed, `report().ok` stayed true, and the site
  // shipped a 404, which is the verdict-versus-reality gap kiss's own bar
  // exists to close.
  it('fails the build on a path no copy emitted', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    expect(() =>
      hbs.compile('{{asset "css/nope.css"}}')({ view: 'index.hbs' }),
    ).toThrow(/css\/nope\.css/)
  })

  it('names the view that asked, so the failure is findable', () => {
    hbs = makeHbs({ assets: { hash: true, version: null } }, manifestOf(hashed))
    expect(() =>
      hbs.compile('{{asset "css/nope.css"}}')({ view: 'about.hbs' }),
    ).toThrow(/about\.hbs/)
  })

  it('fails with no manifest at all', () => {
    hbs = makeHbs()
    expect(() => render('{{asset "css/site.css"}}')).toThrow()
  })

  // Dev is the one place the file you are about to add legitimately is not
  // there yet — so it warns, once per page per path, and renders the path AS
  // WRITTEN rather than the stripped form, so the browser's 404 names what the
  // template actually asked for.
  it('warns instead in dev, keeping the path as written', () => {
    hbs = makeHbs(
      { dev: true, assets: { hash: true, version: null } },
      manifestOf(hashed),
    )
    const page = { view: 'index.hbs' }
    expect(
      hbs.compile('{{asset "/css/nope.css"}}{{asset "/css/nope.css"}}')(page),
    ).toBe('/css/nope.css/css/nope.css')
    expect(warnings).toHaveLength(1)
    expect(String(warnings[0][0])).toContain('index.hbs')
    hbs.compile('{{asset "css/nope.css"}}')({ view: 'about.hbs' })
    expect(warnings).toHaveLength(2)
  })

  it('warns when the path it was handed is not a string', () => {
    hbs = makeHbs({}, manifestOf(plain))
    expect(render('{{asset p}}', { p: null })).toBe('')
    expect(render('{{asset}}')).toBe('')
    expect(warnings).toHaveLength(2)
  })
})

describe('link', () => {
  // The registry as `lookupPage` answers it, stubbed: a page is whatever
  // carries a `pageURL()`, which is the one thing the helper reads off it.
  const registry = (pages) => {
    const asked = []
    const lookup = (id) => {
      asked.push(id)
      const pageURL = pages[id]
      if (pageURL === undefined) return null
      if (Array.isArray(pageURL))
        return { withdrawn: true, views: /** @type {string[]} */ (pageURL) }
      return { entry: { view: `${id}.hbs`, page: { pageURL: () => pageURL } } }
    }
    return { lookup, asked }
  }
  const linkHbs = (pages, config = {}) => {
    const { lookup, asked } = registry(pages)
    const ids = () =>
      Object.keys(pages).filter((id) => !Array.isArray(pages[id]))
    hbs = makeHbs(config, undefined, lookup, ids)
    return asked
  }
  // A page context with the data frame `KissPage.generate()` fills, so a
  // failure message can name both the view and the file that asked.
  const renderIn = (src, ctx = { view: 'index.hbs', pageURL: 'index.html' }) =>
    hbs.compile(src)(ctx, { data: { kissPage: './public/index.html' } })

  it('renders the served path, root-relative, for every page shape', () => {
    linkHbs({
      home: 'index.html',
      about: 'about.html',
      courses: 'courses/index.html',
      contact: 'contact/index.html',
    })
    expect(renderIn('{{link "home"}}')).toBe('/')
    expect(renderIn('{{link "about"}}')).toBe('/about.html')
    expect(renderIn('{{link "courses"}}')).toBe('/courses/')
    // The same call on an extension-less site: the page's own URL changed, the
    // helper did not.
    expect(renderIn('{{link "contact"}}')).toBe('/contact/')
  })

  it('joins a slug= hash after normalising it, the way the default id was built', () => {
    const asked = linkHbs({ 'blog/post/hello-world': 'blog/hello-world.html' })
    expect(
      renderIn('{{link "blog/post" slug=title}}', {
        view: 'index.hbs',
        title: 'Hello World',
      }),
    ).toBe('/blog/hello-world.html')
    expect(asked).toEqual(['blog/post/hello-world'])
  })

  it('makes an absolute URL by joining siteUrl to the served path', () => {
    linkHbs({ about: 'about.html' }, { siteUrl: 'https://e.com' })
    expect(renderIn('{{link "about" absolute=true}}')).toBe(
      'https://e.com/about.html',
    )
  })

  it('tolerates a trailing slash on siteUrl and keeps a path prefix', () => {
    linkHbs(
      { about: 'about.html', home: 'index.html' },
      { siteUrl: 'https://e.com/' },
    )
    expect(renderIn('{{link "about" absolute=true}}')).toBe(
      'https://e.com/about.html',
    )
    expect(renderIn('{{link "home" absolute=true}}')).toBe('https://e.com/')
    linkHbs(
      { about: 'about.html', home: 'index.html' },
      { siteUrl: 'https://e.com/docs' },
    )
    expect(renderIn('{{link "about" absolute=true}}')).toBe(
      'https://e.com/docs/about.html',
    )
    expect(renderIn('{{link "home" absolute=true}}')).toBe(
      'https://e.com/docs/',
    )
  })

  // The case `toAbsoluteUrl` got wrong: it strips a trailing `index` segment
  // with any extension, so the absolute form would have pointed at `/data/`
  // while the relative form pointed at the file.
  it('keeps an index.<ext> page a file in both forms', () => {
    linkHbs({ data: 'data/index.json' }, { siteUrl: 'https://e.com' })
    expect(renderIn('{{link "data"}}')).toBe('/data/index.json')
    expect(renderIn('{{link "data" absolute=true}}')).toBe(
      'https://e.com/data/index.json',
    )
  })

  it('renders the canonical form on request, the string the sitemap uses', () => {
    linkHbs({
      home: 'index.html',
      about: 'about.html',
      courses: 'courses/index.html',
    })
    expect(renderIn('{{link "about" canonical=true}}')).toBe('/about')
    expect(renderIn('{{link "courses" canonical=true}}')).toBe('/courses/')
    expect(renderIn('{{link "home" canonical=true}}')).toBe('/')
  })

  it('takes the canonical form from config.links.canonical', () => {
    linkHbs(
      {
        home: 'index.html',
        about: 'about.html',
        courses: 'courses/index.html',
      },
      { links: { canonical: true } },
    )
    expect(renderIn('{{link "about"}}')).toBe('/about')
    expect(renderIn('{{link "courses"}}')).toBe('/courses/')
    expect(renderIn('{{link "home"}}')).toBe('/')
  })

  it('lets one call opt back out of a config-level canonical', () => {
    linkHbs({ about: 'about.html' }, { links: { canonical: true } })
    expect(renderIn('{{link "about" canonical=false}}')).toBe('/about.html')
  })

  // An LMS serves a package's files as they are, from wherever it unpacks it:
  // a root-relative, folder or extension-less link from a member page points
  // out of the package. So a member page links the file, relative to itself.
  describe('from a page in a learning package', () => {
    const member = {
      view: 'l1/tab-1.hbs',
      pageURL: 'course/l1/tab-1.html',
      package: 'l1',
    }
    const pages = {
      next: 'course/l1/tab-2.html',
      other: 'course/l2/tab-1.html',
      folder: 'course/l2/index.html',
      home: 'index.html',
    }

    it('links the file, relative to the page, whatever the site-wide shape', () => {
      linkHbs(pages, {
        links: { canonical: true, trailingSlash: false },
      })
      expect(renderIn('{{link "next"}}', member)).toBe('tab-2.html')
      expect(renderIn('{{link "other"}}', member)).toBe('../l2/tab-1.html')
      expect(renderIn('{{link "folder"}}', member)).toBe('../l2/index.html')
      expect(renderIn('{{link "home"}}', member)).toBe('../../index.html')
    })

    it('links itself by its own file name', () => {
      linkHbs({ self: 'course/l1/tab-1.html' })
      expect(renderIn('{{link "self"}}', member)).toBe('tab-1.html')
    })

    it('keeps absolute=true absolute, and relative=false the served path', () => {
      linkHbs(pages, { siteUrl: 'https://e.com' })
      expect(renderIn('{{link "next" absolute=true}}', member)).toBe(
        'https://e.com/course/l1/tab-2.html',
      )
      expect(renderIn('{{link "folder" relative=false}}', member)).toBe(
        '/course/l2/',
      )
    })

    it('is the served path again when packaging is off', () => {
      linkHbs(pages, { packages: false })
      expect(renderIn('{{link "next"}}', member)).toBe('/course/l1/tab-2.html')
    })

    it('is available to any page with relative=true', () => {
      linkHbs(pages)
      expect(
        renderIn('{{link "folder" relative=true}}', {
          view: 'l1/tab-2.hbs',
          pageURL: 'course/l1/tab-2.html',
        }),
      ).toBe('../l2/index.html')
    })
  })

  it('leaves the extension on when config.links.canonical is off', () => {
    linkHbs({ about: 'about.html' }, { links: { canonical: false } })
    expect(renderIn('{{link "about"}}')).toBe('/about.html')
    linkHbs({ about: 'about.html' })
    expect(renderIn('{{link "about"}}')).toBe('/about.html')
  })

  // `canonical` decides the shape of the path, `absolute` whether it carries
  // the origin — so a site that opted into the pretty form emits it in its OG
  // tags and feed too, rather than advertising the redirecting form there.
  it('composes the canonical path with absolute=true', () => {
    linkHbs(
      { about: 'about.html', courses: 'courses/index.html' },
      { links: { canonical: true }, siteUrl: 'https://e.com' },
    )
    expect(renderIn('{{link "about" absolute=true}}')).toBe(
      'https://e.com/about',
    )
    expect(renderIn('{{link "courses" absolute=true}}')).toBe(
      'https://e.com/courses/',
    )
  })

  it('composes an explicit canonical=true with absolute=true too', () => {
    linkHbs({ about: 'about.html' }, { siteUrl: 'https://e.com' })
    expect(renderIn('{{link "about" canonical=true absolute=true}}')).toBe(
      'https://e.com/about',
    )
  })

  it('degrades a canonical absolute link to the canonical path with no siteUrl', () => {
    linkHbs({ about: 'about.html' }, { links: { canonical: true } })
    expect(renderIn('{{link "about" absolute=true}}')).toBe('/about')
    expect(warnings).toHaveLength(1)
  })

  it('degrades to the root-relative form, with one warning, when there is no siteUrl', () => {
    linkHbs({ about: 'about.html' })
    expect(renderIn('{{link "about" absolute=true}}')).toBe('/about.html')
    expect(warnings).toHaveLength(1)
  })

  it('throws for an unknown id, naming the id and the page that asked', () => {
    linkHbs({ about: 'about.html' })
    expect(() => renderIn('{{link "contact"}}')).toThrow(
      'link: no page with id "contact". This build has 1 id; each page\'s is its `id` in kiss-ssg check\'s JSON report. (asked by index.hbs / /)',
    )
  })

  it('suggests the nearest ids, nearest first, at most three', () => {
    linkHbs({
      about: 'about.html',
      aboot: 'aboot.html',
      abut: 'abut.html',
      abuoit: 'abuoit.html',
      contact: 'contact.html',
    })
    // Three at distance 1 (alphabetical among equals); "about" is at 2, and cut.
    expect(() => renderIn('{{link "abuot"}}')).toThrow(
      'link: no page with id "abuot". Did you mean "aboot", "abuoit", "abut"? (asked by index.hbs / /)',
    )
  })

  it('gives the same hint as the dev warning', () => {
    linkHbs({ about: 'about.html' }, { dev: true })
    expect(renderIn('{{link "abuot"}}')).toBe('#')
    expect(warnings[0][0]).toContain('Did you mean "about"?')
  })

  it('throws for a withdrawn default id, naming the pages that share it', () => {
    linkHbs({ 'blog/listing': ['blog/listing.hbs', 'blog/listing.hbs'] })
    expect(() => renderIn('{{link "blog/listing"}}')).toThrow(
      /link: id "blog\/listing" is the default id of more than one page \(blog\/listing\.hbs, blog\/listing\.hbs\).*asked by index\.hbs/,
    )
  })

  it('throws when it is called with no id at all', () => {
    linkHbs({ about: 'about.html' })
    expect(() => renderIn('{{link}}')).toThrow('link: no page with id ""')
    expect(() => renderIn('{{link missing}}')).toThrow(
      'link: no page with id ""',
    )
  })

  // The `{{asset}}` stance, and only in dev: the live reload shows the page and
  // the mistake, while a real build (and `kiss-ssg check`) stays fatal.
  it('warns and renders # in dev, for every failure mode', () => {
    linkHbs(
      { 'blog/listing': ['a.hbs', 'b.hbs'] },
      { dev: true, siteUrl: 'https://e.com' },
    )
    expect(renderIn('{{link "contact"}}')).toBe('#')
    expect(renderIn('{{link "blog/listing"}}')).toBe('#')
    expect(renderIn('{{link}}')).toBe('#')
    expect(renderIn('{{link "contact" absolute=true}}')).toBe('#')
    expect(warnings).toHaveLength(4)
    expect(warnings[0][0]).toContain('no page with id "contact"')
    expect(warnings[1][0]).toContain('more than one page')
  })

  it('names the view even when the template was compiled without a page', () => {
    linkHbs({ about: 'about.html' })
    expect(() => render('{{link "contact"}}')).toThrow(
      'asked by <unknown view> / <unwritten>',
    )
  })
})

describe('canonical override', () => {
  beforeEach(() => {
    hbs = makeHbs({ siteUrl: 'https://e.com' })
  })

  it('renders a page option `canonical` verbatim in place of the derived URL', () => {
    expect(
      render('{{canonical}}', {
        pageURL: 'c/course.html',
        canonical: 'https://www.diploma-msc.com/c/course',
      }),
    ).toBe('https://www.diploma-msc.com/c/course')
  })

  it('renders the override with no siteUrl at all, and does not warn', () => {
    // Codex, reviewing the branch: the override sat inside canonicalUrl, which
    // the helper only reached once siteUrlFor had found a siteUrl — so a site
    // without one rendered '' for a page that had named its canonical, while
    // the sitemap, llms.txt and the feed still withdrew the page.
    hbs = makeHbs({})
    expect(
      render('{{canonical}}', {
        pageURL: 'c/course.html',
        canonical: 'https://www.diploma-msc.com/c/course',
      }),
    ).toBe('https://www.diploma-msc.com/c/course')
    expect(warnings).toEqual([])
  })

  it('derives the URL as before when the option is absent', () => {
    expect(render('{{canonical}}', { pageURL: 'c/course.html' })).toBe(
      'https://e.com/c/course',
    )
  })
})
