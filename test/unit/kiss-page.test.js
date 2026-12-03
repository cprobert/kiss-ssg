import { describe, it, expect, afterEach } from 'vitest'
import Handlebars from 'handlebars'
import { KissPage, loadMinifier, preloadMinifier } from '../../lib/kiss-page.js'
import { silentLogger } from '../../lib/logger.js'
import fs from 'fs-extra'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makeSite } from '../helpers/site.js'
import { extractReferences as extractLinks } from '../../lib/links.js'
import { extractPageFacts } from '../../lib/audit.js'
import { extractReferences as extractPackageReferences } from '../../lib/packages.js'
import { extractIntegrity } from '../../lib/integrity.js'

const make = (view, opts = {}) => {
  const page = new KissPage(view, {
    hbs: Handlebars.create(),
    logger: silentLogger,
  })
  page.buildDir = opts.buildDir || 'out'
  page.pagesDir = opts.pagesDir || 'pages'
  page.path = opts.path
  page.slug = opts.slug
  if (opts.ext) page.ext = opts.ext
  page.extLess = !!opts.extLess
  page.isDev = !!opts.dev
  if (opts.livereloadPort) page.livereloadPort = opts.livereloadPort
  page.options = opts.options || {}
  return page.prepare()
}

describe('url inference', () => {
  it('updates the cached filesystem path after route changes and build promotion', () => {
    const p = make('v.hbs', { slug: 'first' })
    expect(p.outputPath).toBe(path.resolve('out/first.html'))
    p.slug = 'second'
    expect(p.outputPath).toBe(path.resolve('out/second.html'))
    p.path = 'nested'
    expect(p.outputPath).toBe(path.resolve('out/nested/second.html'))
    p.ext = 'xml'
    expect(p.outputPath).toBe(path.resolve('out/nested/second.xml'))
    p.extLess = true
    expect(p.outputPath).toBe(path.resolve('out/nested/second/index.xml'))
    p.buildDir = 'promoted'
    expect(p.outputPath).toBe(path.resolve('promoted/nested/second/index.xml'))
  })
  it('builds <path>/<slug>.<ext> with a slugified path and slug', () => {
    const p = make('v.hbs', {
      path: '/About Us/',
      slug: 'Our Team',
      ext: '.xml',
    })
    expect(p.pageURL()).toBe('about-us/our-team.xml')
    expect(p.buildTo).toBe('out/about-us/our-team.xml')
  })

  it('sanitizes the extension so it cannot steer the output path', () => {
    const p = make('v.hbs', { slug: 's', ext: '../../x' })
    expect(p.buildTo).toBe('out/s.x')
    expect(make('v.hbs', { slug: 's', ext: '.xml' }).buildTo).toBe('out/s.xml')
  })

  it('defaults to index.html at the root', () => {
    expect(make('v.hbs').pageURL()).toBe('index.html')
  })

  it('extension-less mode nests non-index pages under <slug>/index.html', () => {
    expect(make('v.hbs', { slug: 'about', extLess: true }).pageURL()).toBe(
      'about/index.html',
    )
    expect(make('v.hbs', { slug: 'index', extLess: true }).pageURL()).toBe(
      'index.html',
    )
  })

  it('prepare() fills default title/path/slug/generate without clobbering options', () => {
    const p = make('v.hbs', { slug: 'x', options: { title: 'T' } })
    expect(p.options).toMatchObject({ title: 'T', slug: 'x', generate: true })
  })

  // Until the launch-readiness release the default title was computed in the constructor, from the
  // default slug `'index'`, before the page's own slug was set — so every
  // untitled page was "Index", and the launch-readiness audit reported the
  // whole site as `title-duplicate`. It is the page's own slug now.
  it('defaults the title to the page’s own slug, title-cased', () => {
    expect(make('about.hbs', { slug: 'about-us' }).options.title).toBe(
      'About Us',
    )
    expect(make('index.hbs', { slug: 'index' }).options.title).toBe('Index')
  })
})

describe('generate', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
  })

  it('renders a string view, minifies, and resolves after the file is written', async () => {
    site = await makeSite({})
    const p = make('<p>  {{model.a}}  </p>', {
      buildDir: site.build,
      slug: 's',
      options: { model: { a: 1 } },
    })
    const out = await p.generate()
    expect(out).toBe(`${site.build}/s.html`)
    expect(await site.read('public/s.html')).toBe('<p>1</p>')
  })

  it('records the sha1 of the bytes it wrote, not of the template', async () => {
    site = await makeSite({})
    const p = make('<p>  {{model.a}}  </p>', {
      buildDir: site.build,
      slug: 'h',
      options: { model: { a: 1 } },
    })
    expect(p.hash).toBeNull()

    await p.generate()

    // The written file, minified — so the hash follows the output, and two
    // different templates that minify to the same HTML hash the same.
    const written = await site.read('public/h.html')
    expect(p.hash).toBe(createHash('sha1').update(written).digest('hex'))
    expect(p.hash).toMatch(/^[0-9a-f]{40}$/)
  })

  it('changes the hash when the render does and keeps it when it does not', async () => {
    site = await makeSite({})
    const render = async (a) => {
      const p = make('<p>{{model.a}}</p>', {
        buildDir: site.build,
        slug: 'same',
        options: { model: { a } },
      })
      await p.generate()
      return p.hash
    }
    expect(await render(1)).toBe(await render(1))
    expect(await render(1)).not.toBe(await render(2))
  })

  it('leaves the hash null for a page that was not generated', async () => {
    site = await makeSite({})
    const p = make('x', {
      buildDir: site.build,
      slug: 'skipped',
      options: { generate: false },
    })
    await p.generate()
    expect(p.hash).toBeNull()
  })

  it('clears the hash when a re-render fails after an earlier write', async () => {
    site = await makeSite({})
    const p = make('<p>x</p>', { buildDir: site.build, slug: 's' })
    await p.generate()
    expect(p.hash).not.toBeNull()

    // The same page, now writing outside the build folder: the write never
    // happens, so the hash must not still name the bytes of the last one.
    p._path = '../../escaped'
    await expect(p.generate()).rejects.toThrow(/build folder/)
    expect(p.hash).toBeNull()
  })

  it('in dev mode injects livereload, keeps whitespace, and writes a debug json', async () => {
    site = await makeSite({})
    const p = make('<body>\n<p>x</p>\n</body>', {
      buildDir: site.build,
      slug: 'd',
      dev: true,
      options: { model: {} },
    })
    await p.generate()
    const html = await site.read('public/d.html')
    expect(html).toContain('livereload.js')
    expect(html).toContain('\n')
    expect(JSON.parse(await site.read('public/d.json')).pageURL).toBe('d.html')
  })

  // Flipped: this used to assert the hardcoded 'http://localhost:<port>' URL.
  // The snippet now resolves the host in the browser, so a page opened from
  // another device reaches the livereload server it was served from.
  it('builds the dev snippet URL from location.hostname and the configured port', async () => {
    site = await makeSite({})
    const p = make('<body>\n<p>x</p>\n</body>', {
      buildDir: site.build,
      slug: 'lr',
      dev: true,
      livereloadPort: 41234,
      options: { model: {} },
    })
    await p.generate()
    const html = await site.read('public/lr.html')
    expect(html).toContain('location.hostname')
    expect(html).toContain(':41234/livereload.js?snipver=1')
    expect(html).not.toContain('http://localhost:')
  })

  it('reads .hbs views from pagesDir', async () => {
    site = await makeSite({ 'pages/a.hbs': 'A={{title}}' })
    const p = make('a.hbs', {
      buildDir: site.build,
      pagesDir: `${site.root}/pages`,
      slug: 'a',
      options: { title: 'T' },
    })
    await p.generate()
    expect(await site.read('public/a.html')).toBe('A=T')
  })

  it('fails the page when a .hbs view cannot be read', async () => {
    site = await makeSite({})
    const p = make('missing.hbs', {
      buildDir: site.build,
      pagesDir: `${site.root}/pages`,
      slug: 'missing',
    })
    await expect(p.generate()).rejects.toThrow(/missing\.hbs/)
    expect(await site.exists('public/missing.html')).toBe(false)
  })

  it('compiles a view without a .hbs extension as an inline template', async () => {
    site = await makeSite({})
    const p = make('<p>{{title}}</p>', {
      buildDir: site.build,
      pagesDir: `${site.root}/pages`,
      slug: 'inline',
      options: { title: 'Inline' },
    })
    await p.generate()
    expect(await site.read('public/inline.html')).toBe('<p>Inline</p>')
  })

  it('refuses to write outside the build folder', async () => {
    site = await makeSite({})
    const p = make('<p>x</p>', { buildDir: site.build, slug: 's' })
    // Bypasses the setters deliberately: the guard is belt-and-braces behind
    // them, so it can only be exercised by crafting the buildTo directly.
    p._path = '../../escaped'
    const escaped = path.resolve(p.buildTo)
    await expect(p.generate()).rejects.toThrow(/build folder/)
    expect(await fs.pathExists(escaped)).toBe(false)
  })

  it('skips when options.generate is false', async () => {
    site = await makeSite({})
    const p = make('x', {
      buildDir: site.build,
      slug: 'n',
      options: { generate: false },
    })
    await p.generate()
    expect(await site.exists('public/n.html')).toBe(false)
  })

  it('names itself to its partials through the data frame, clearing its edges first', async () => {
    site = await makeSite({})
    const hbs = Handlebars.create()
    const seen = []
    hbs.registerPartial('p', (ctx, options) => {
      seen.push(options?.data?.kissPage)
      return 'P'
    })
    const calls = []
    const graph = {
      clearPage: (page) => calls.push(['clear', page]),
      usesOf: () => ['p'],
    }
    const page = new KissPage('<i>{{> p}}</i>', {
      hbs,
      logger: silentLogger,
      graph,
    })
    page.buildDir = site.build
    page.slug = 's'
    page.isDev = true
    page.options = {}
    page.prepare()
    await page.generate()
    expect(seen).toEqual([page.buildTo])
    expect(calls).toEqual([['clear', page.buildTo]])
    const sibling = JSON.parse(await site.read('public/s.json'))
    expect(sibling.partials).toEqual(['p'])
  })

  // The sibling is written into the served build folder, and `config` is the
  // site's whole resolved config, `fetch.headers` (an API token) included.
  it('writes the dev sibling without config, keeping the model and every other option', async () => {
    site = await makeSite({})
    const config = {
      siteUrl: 'https://example.com',
      fetch: { headers: { Authorization: 'Bearer SECRET-TOKEN-1' } },
    }
    const p = make('<body><p>{{config.siteUrl}}</p></body>', {
      buildDir: site.build,
      slug: 'c',
      dev: true,
      options: { model: { a: 1 }, title: 'T', aliases: ['old'], config },
    })
    await p.generate()

    const text = await site.read('public/c.json')
    expect(text).not.toContain('SECRET-TOKEN-1')
    const sibling = JSON.parse(text)
    expect(sibling).not.toHaveProperty('config')
    expect(sibling).toMatchObject({
      model: { a: 1 },
      title: 'T',
      aliases: ['old'],
      slug: 'c',
    })
    // The render read it, and the page still holds it: only the dump omits it.
    expect(await site.read('public/c.html')).toContain(
      '<p>https://example.com</p>',
    )
    expect(p.options.config).toBe(config)
  })

  it('writes the dev sibling without config when it lists the partials too', async () => {
    site = await makeSite({})
    const page = new KissPage('<i>x</i>', {
      hbs: Handlebars.create(),
      logger: silentLogger,
      graph: { clearPage: () => {}, usesOf: () => ['p'] },
    })
    page.buildDir = site.build
    page.slug = 'g'
    page.isDev = true
    page.options = {
      model: { a: 1 },
      config: {
        fetch: { headers: { Authorization: 'Bearer SECRET-TOKEN-1' } },
      },
    }
    page.prepare()
    await page.generate()

    const text = await site.read('public/g.json')
    expect(text).not.toContain('SECRET-TOKEN-1')
    const sibling = JSON.parse(text)
    expect(sibling).not.toHaveProperty('config')
    expect(sibling.partials).toEqual(['p'])
    expect(sibling.model).toEqual({ a: 1 })
  })

  it('renders identically with no graph injected', async () => {
    site = await makeSite({})
    const p = make('<i>{{title}}</i>', {
      buildDir: site.build,
      slug: 't',
      options: { title: 'T' },
    })
    await p.generate()
    expect(await site.read('public/t.html')).toBe('<i>T</i>')
  })
})

// `describeOutput`: what the packager and the integrity check used to read
// back from disk is parked on the page at the write, each with its own null
// rule (lib/kiss-page.js, the `facts` and `integrity` fields; learning
// packages' `references` is `facts.references`).
describe('the facts parked at the write', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
  })
  const body =
    '<a href="/next.html">n</a><img src="/i.png"><script src="/s.js" integrity="sha384-X"></script>'

  it('parks references only for an .html page in a package', async () => {
    site = await makeSite({})
    const member = make(body, {
      buildDir: site.build,
      slug: 'm',
      options: { package: 'a' },
    })
    await member.generate()
    expect(member.facts.references).toEqual({
      needs: ['/i.png', '/s.js'],
      anchors: ['/next.html'],
      base: null,
    })
    const loose = make(body, { buildDir: site.build, slug: 'l' })
    await loose.generate()
    expect(loose.hash).not.toBeNull()
    expect(loose.facts).toBeNull()
    const data = make(body, {
      buildDir: site.build,
      slug: 'd',
      ext: 'json',
      options: { package: 'a' },
    })
    await data.generate()
    expect(data.hash).not.toBeNull()
    expect(data.facts).toBeNull()
    expect(data.integrity).toBeNull()
  })

  it('parks integrity for every written .html page but not in dev', async () => {
    site = await makeSite({})
    const built = make(body, { buildDir: site.build, slug: 'b' })
    await built.generate()
    expect(built.integrity).toEqual([{ ref: '/s.js', integrity: 'sha384-X' }])
    const dev = make(`<body>${body}</body>`, {
      buildDir: site.build,
      slug: 'v',
      dev: true,
      options: { package: 'a' },
    })
    await dev.generate()
    expect(dev.hash).not.toBeNull()
    expect(dev.integrity).toBeNull()
    // Nor references: the packager does not run in dev either.
    expect(dev.facts).toBeNull()
  })

  it('clears both with the hash when a re-render fails', async () => {
    site = await makeSite({})
    const p = make(body, {
      buildDir: site.build,
      slug: 's',
      options: { package: 'a' },
    })
    await p.generate()
    expect(p.facts.references).not.toBeNull()
    expect(p.integrity).not.toBeNull()
    p._path = '../../escaped'
    await expect(p.generate()).rejects.toThrow(/build folder/)
    expect(p.facts).toBeNull()
    expect(p.integrity).toBeNull()
  })

  it('describes the new bytes after replaceInOutput, all four facts', async () => {
    site = await makeSite({})
    // A document, so the audit reads it (`html: true`), and a title the
    // replacement changes, so a stale audit fact cannot pass.
    const p = make(
      `<html><head><title>Old /s.js</title></head><body>${body}</body></html>`,
      { buildDir: site.build, slug: 'r', options: { package: 'a' } },
    )
    await p.generate()
    expect(p.audit.title).toBe('Old /s.js')
    expect(await p.replaceInOutput('/s.js', '/t.js')).toBe(true)
    const html = await fs.readFile(p.outputPath, 'utf8')
    expect(html).toContain('/t.js')
    expect(p.audit.title).toBe('Old /t.js')
    expect(p.links).toEqual(extractLinks(html))
    expect(p.audit).toEqual(extractPageFacts(html, p.outputPath))
    expect(p.facts.references).toEqual(extractPackageReferences(html))
    expect(p.integrity).toEqual(extractIntegrity(html))
    expect(p.integrity).toEqual([{ ref: '/t.js', integrity: 'sha384-X' }])
  })

  // The write encodes a lone surrogate as U+FFFD, and a read gives U+FFFD
  // back, so the two facts that replace a read are taken from that round
  // trip, not from the string as rendered.
  it('matches what the extractors find in the file read back, with a lone surrogate', async () => {
    site = await makeSite({})
    const p = make(
      '<a href="/x{{model.u}}.html">a</a><script src="/s{{model.u}}.js" integrity="sha384-{{model.u}}"></script>',
      {
        buildDir: site.build,
        slug: 'u',
        options: { package: 'a', model: { u: '\ud800' } },
      },
    )
    await p.generate()
    const read = await fs.readFile(p.outputPath, 'utf8')
    expect(read).toContain('/x�.html')
    expect(p.facts.references).toEqual(extractPackageReferences(read))
    expect(p.integrity).toEqual(extractIntegrity(read))
    expect(p.integrity).toEqual([{ ref: '/s�.js', integrity: 'sha384-�' }])
  })
})

// The template cache is the reason `_getTemplate` no longer reads and compiles
// on every render. These pin the three properties that make it safe rather
// than the fact that it is fast.
describe('markdown copy', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
  })

  const withCopy = (view, opts) => {
    const p = make(view, opts)
    p.markdownCopy = { selector: 'main' }
    return p
  }

  it('writes a .md copy of the written page beside it', async () => {
    site = await makeSite({})
    const p = withCopy(
      '<html><body><header>Site</header><main><h1>{{model.t}}</h1><p><a href="../x/">x</a></p></main></body></html>',
      { buildDir: site.build, slug: 'about', options: { model: { t: 'Hi' } } },
    )
    expect(p.markdownTo).toBe(`${site.build}/about.md`)
    expect(p.markdown).toBeNull()
    await p.generate()
    expect(await site.read('public/about.md')).toBe('# Hi\n\n[x](../x/)\n')
    expect(p.markdown).toBe(`${site.build}/about.md`)
  })

  it('names a directory index index.md, the llmstxt.org spelling', async () => {
    site = await makeSite({})
    const p = withCopy('<main><p>t</p></main>', {
      buildDir: site.build,
      slug: 'team',
      extLess: true,
    })
    await p.generate()
    expect(p.markdown).toBe(`${site.build}/team/index.md`)
    expect(await site.read('public/team/index.md')).toBe('t\n')
  })

  it('writes no copy when copies are off', async () => {
    site = await makeSite({})
    const p = make('<main><p>t</p></main>', { buildDir: site.build, slug: 's' })
    expect(p.markdownTo).toBeNull()
    await p.generate()
    expect(p.markdown).toBeNull()
    expect(await fs.pathExists(`${site.build}/s.md`)).toBe(false)
  })

  it('writes no copy of a page that is not HTML, or not written', async () => {
    site = await makeSite({})
    const xml = withCopy('<x/>', {
      buildDir: site.build,
      slug: 'feed',
      ext: 'xml',
    })
    const skipped = withCopy('<main>t</main>', {
      buildDir: site.build,
      slug: 'gone',
      options: { generate: false },
    })
    expect(xml.markdownTo).toBeNull()
    expect(skipped.markdownTo).toBeNull()
    await xml.generate()
    await skipped.generate()
    expect(xml.markdown).toBeNull()
    expect(await fs.pathExists(`${site.build}/feed.md`)).toBe(false)
  })

  it('converts the dev output without its live reload script', async () => {
    site = await makeSite({})
    const p = withCopy('<html><body><p>t</p></body></html>', {
      buildDir: site.build,
      slug: 'd',
      dev: true,
    })
    await p.generate()
    expect(await site.read('public/d.md')).toBe('t\n')
  })

  it('clears the copy path when a re-render fails after an earlier write', async () => {
    site = await makeSite({})
    const p = withCopy('<main>x</main>', { buildDir: site.build, slug: 's' })
    await p.generate()
    expect(p.markdown).not.toBeNull()
    p._path = '../../escaped'
    await expect(p.generate()).rejects.toThrow(/build folder/)
    expect(p.markdown).toBeNull()
  })
})

describe('template caching', () => {
  let site
  afterEach(async () => {
    if (site) await site.cleanup()
  })

  const pageOn = (hbs, view, opts) => {
    const page = new KissPage(view, { hbs, logger: silentLogger })
    page.buildDir = opts.buildDir
    page.pagesDir = opts.pagesDir
    page.slug = opts.slug
    page.options = opts.options || {}
    return page.prepare()
  }

  it('compiles a repeated view once and renders each page with its own model', async () => {
    site = await makeSite({ 'pages/item.hbs': '<p>{{model.a}}</p>' })
    const hbs = Handlebars.create()
    let compiles = 0
    const realCompile = hbs.compile.bind(hbs)
    hbs.compile = (text) => {
      compiles++
      return realCompile(text)
    }
    const opts = { buildDir: site.build, pagesDir: `${site.root}/pages` }

    for (const a of [1, 2, 3])
      await pageOn(hbs, 'item.hbs', {
        ...opts,
        slug: `s${a}`,
        options: { model: { a } },
      }).generate()

    expect(compiles).toBe(1)
    // The cached template is shared; the output must not be.
    expect(await site.read('public/s1.html')).toBe('<p>1</p>')
    expect(await site.read('public/s2.html')).toBe('<p>2</p>')
    expect(await site.read('public/s3.html')).toBe('<p>3</p>')
  })

  // The reason the cache hangs off a WeakMap on the environment rather than a
  // module-level Map: `hbs.compile` closes over the environment it was called
  // on, so a template compiled against one instance's helpers must never be
  // served to another's. Two environments, same view path, different helper.
  it('does not share a compiled template between Handlebars environments', async () => {
    site = await makeSite({ 'pages/v.hbs': '<p>{{shout}}</p>' })
    const opts = { buildDir: site.build, pagesDir: `${site.root}/pages` }

    const first = Handlebars.create()
    first.registerHelper('shout', () => 'FIRST')
    const second = Handlebars.create()
    second.registerHelper('shout', () => 'SECOND')

    await pageOn(first, 'v.hbs', { ...opts, slug: 'one' }).generate()
    await pageOn(second, 'v.hbs', { ...opts, slug: 'two' }).generate()

    expect(await site.read('public/one.html')).toBe('<p>FIRST</p>')
    expect(await site.read('public/two.html')).toBe('<p>SECOND</p>')
  })

  // The cache is validated by content, not mtime, so this pins the case an
  // mtime check gets wrong: the file changes but its timestamp does not. That
  // is what a coarse-granularity filesystem (exFAT, some network and WSL2
  // mounts) looks like when two saves land inside one tick.
  it('recompiles when the content changes even though the mtime does not', async () => {
    site = await makeSite({ 'pages/e.hbs': '<p>before</p>' })
    const hbs = Handlebars.create()
    const opts = { buildDir: site.build, pagesDir: `${site.root}/pages` }
    const file = path.join(site.root, 'pages/e.hbs')
    const { atime, mtime } = fs.statSync(file)

    await pageOn(hbs, 'e.hbs', { ...opts, slug: 'a' }).generate()
    expect(await site.read('public/a.html')).toBe('<p>before</p>')

    await fs.outputFile(file, '<p>after</p>')
    fs.utimesSync(file, atime, mtime)
    // utimes rounds to whole milliseconds; the point is only that it did not
    // move forward.
    expect(Math.abs(fs.statSync(file).mtimeMs - mtime.getTime())).toBeLessThan(
      1,
    )

    await pageOn(hbs, 'e.hbs', { ...opts, slug: 'b' }).generate()
    expect(await site.read('public/b.html')).toBe('<p>after</p>')
  })

  it('does not recompile when the file is rewritten with the same content', async () => {
    site = await makeSite({ 'pages/same.hbs': '<p>x</p>' })
    const hbs = Handlebars.create()
    let compiles = 0
    const realCompile = hbs.compile.bind(hbs)
    hbs.compile = (text) => {
      compiles++
      return realCompile(text)
    }
    const opts = { buildDir: site.build, pagesDir: `${site.root}/pages` }
    const file = path.join(site.root, 'pages/same.hbs')

    await pageOn(hbs, 'same.hbs', { ...opts, slug: 'a' }).generate()
    // A save that changes nothing (a formatter no-op, a touch) bumps the mtime
    // and used to force a recompile; the content check sees through it.
    await fs.outputFile(file, '<p>x</p>')
    const future = new Date(Date.now() + 2000)
    fs.utimesSync(file, future, future)
    await pageOn(hbs, 'same.hbs', { ...opts, slug: 'b' }).generate()

    expect(compiles).toBe(1)
    expect(await site.read('public/b.html')).toBe('<p>x</p>')
  })
})

describe('minifier loading', () => {
  // Every page's render starts concurrently, so the load must be one shared
  // promise — not a cached result that each early caller finds unset.
  it('hands every caller the same in-flight load', async () => {
    const a = loadMinifier()
    const b = loadMinifier()
    expect(a).toBe(b)
    expect(typeof (await a)).toBe('function')
  })

  it('preload starts the same load without waiting for it', async () => {
    preloadMinifier()
    expect(typeof (await loadMinifier())).toBe('function')
  })
})
