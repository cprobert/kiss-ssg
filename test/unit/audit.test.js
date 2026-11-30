import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import {
  CHECKS,
  MARKETING_WORDS,
  extractPageFacts,
  auditBuild,
  thirdPartyOrigins,
} from '../../lib/audit.js'
import { auditLines, reportedPath } from '../../lib/build-report.js'

// A finished page, minified the way KissPage writes it: every fact the audit
// asks for is present, so a test that breaks one thing sees one finding.
const PAGE = [
  '<!doctype html><html lang="en"><head>',
  '<title>  Shelf &amp; Co\n  — Home </title>',
  '<meta name="description" content="Books &amp; more">',
  '<meta property="og:image" content="https://site.example/og.png">',
  '<link rel="canonical" href="https://site.example/">',
  '<link rel="shortcut icon" href="/favicon.png">',
  '</head><body>',
  '<h1>Shelf</h1><h2>New</h2><h3>Fiction</h3><h2>Old</h2>',
  '<img src="/a.jpg" alt=""><img src="/b.jpg"><img alt="c">',
  '<img data-alt="x" src="/d.jpg">',
  '</body></html>',
].join('')

describe('CHECKS', () => {
  it('is the frozen, ordered public vocabulary', () => {
    expect(CHECKS).toEqual([
      'title-missing',
      'title-duplicate',
      'description-missing',
      'description-duplicate',
      'og-image-missing',
      'og-image-relative',
      'canonical-missing',
      'img-alt-missing',
      'h1-count',
      'heading-skip',
      'viewport-zoom-lock',
      'href-hash',
      'fragment-missing',
      'favicon-missing',
      'not-found-missing',
      'site-url-local',
      'debug-dump',
      'stray-file',
      'console-log',
      'privacy-link-missing',
      'placeholder-left',
      'checkbox-prechecked',
      'consent-missing',
      'consent-ungated',
      'consent-ads-cmp',
      'consent-objection-third-party',
      'consent-settings-missing',
      'consent-google-advanced',
      'consent-records-missing',
      'consent-history-missing',
      'img-dimensions-missing',
      'img-first-lazy',
      'fetchpriority-excess',
      'font-preload-excess',
      'script-blocking',
      'host-unset',
      'image-oversized',
      'image-location-metadata',
      'img-not-responsive',
      'id-slug-mismatch',
    ])
    expect(Object.isFrozen(CHECKS)).toBe(true)
  })
})

// A page with none of the consent manager's markup (`test/unit/audit-consent.test.js`).
const NO_CONSENT = {
  head: false,
  banner: null,
  settings: false,
  gated: false,
  record: false,
  signatures: [],
}

describe('extractPageFacts', () => {
  it('reads every fact from a finished page', () => {
    expect(extractPageFacts(PAGE, 'public/index.html')).toEqual({
      html: true,
      title: 'Shelf & Co — Home',
      description: 'Books & more',
      ogImage: 'https://site.example/og.png',
      canonical: 'https://site.example/',
      icon: true,
      imgMissingAlt: ['/b.jpg', '/d.jpg'],
      headings: [1, 2, 3, 2],
      viewports: [],
      base: false,
      ids: [],
      fragmentLinks: [],
      origins: [],
      forms: [],
      anchors: [],
      placeholders: [],
      prechecked: [],
      imgNoSize: ['/a.jpg', '/b.jpg', '', '/d.jpg'],
      imgFirstLazy: null,
      fetchpriorityHigh: 0,
      fontPreloads: 0,
      blockingScripts: [],
      imageRefs: ['/a.jpg', '/b.jpg', '/d.jpg'],
      imgPlain: ['/a.jpg', '/b.jpg', '/d.jpg'],
      consent: NO_CONSENT,
    })
  })

  it('decides html by extension first, then by the bytes', () => {
    // A .json or .xml output is never audited as a page, whatever it carries.
    expect(extractPageFacts(PAGE, 'public/feed.xml').html).toBe(false)
    expect(extractPageFacts(PAGE, 'public/data.json').html).toBe(false)
    expect(extractPageFacts(PAGE, 'public/old.HTM').html).toBe(true)
    // An .html fragment with no document around it is not a page either.
    expect(extractPageFacts('<p>hi</p>', 'public/frag.html').html).toBe(false)
    expect(extractPageFacts('<body><p>hi</p></body>', 'x.html').html).toBe(true)
  })

  it('reports absent facts as null, false and empty', () => {
    expect(extractPageFacts('<html><body></body></html>', 'a.html')).toEqual({
      html: true,
      title: null,
      description: null,
      ogImage: null,
      canonical: null,
      icon: false,
      imgMissingAlt: [],
      headings: [],
      viewports: [],
      base: false,
      ids: [],
      fragmentLinks: [],
      origins: [],
      forms: [],
      anchors: [],
      placeholders: [],
      prechecked: [],
      imgNoSize: [],
      imgFirstLazy: null,
      fetchpriorityHigh: 0,
      fontPreloads: 0,
      blockingScripts: [],
      imageRefs: [],
      imgPlain: [],
      consent: NO_CONSENT,
    })
  })

  it('collects every viewport meta, in document order', () => {
    const facts = extractPageFacts(
      '<html><head><meta name="viewport" content="width=device-width">' +
        '<meta name="Viewport" content="user-scalable=no"></head></html>',
      'a.html',
    )
    expect(facts.viewports).toEqual(['width=device-width', 'user-scalable=no'])
  })

  it('reads ids from every element, inline svg included, and <a name>', () => {
    const facts = extractPageFacts(
      '<html><body><main id="main"><h2 id="team">Team</h2>' +
        '<a name="legacy"></a><div data-id="not-an-id"></div>' +
        '<svg><symbol id="icon-x"></symbol></svg>' +
        '<template><p id="later"></p></template>' +
        '<script>const s = \'<p id="in-script">\'</script>' +
        '<!-- <p id="in-comment"> --><p id="caf&eacute;">' +
        '<p id="a&amp;b"></p></main></body></html>',
      'a.html',
    )
    expect(facts.ids).toEqual([
      'a&b',
      'caf&eacute;',
      'icon-x',
      'legacy',
      'main',
      'team',
    ])
  })

  it('takes fragment links from <a> and <area> only', () => {
    const facts = extractPageFacts(
      '<html><body><a href="#main">Skip</a><a href="/about.html#team">T</a>' +
        '<a href="/about.html">no fragment</a><area href="#map">' +
        '<link rel="stylesheet" href="/x.css#v"><a href="#">Menu</a>' +
        '<a href="#main">Again</a><a href="/a?x=1&amp;y=2#q">Q</a>' +
        '<svg><use href="#icon-x"></use><a href="#in-svg"></a></svg>' +
        '</body></html>',
      'a.html',
    )
    expect(facts.fragmentLinks).toEqual([
      '#',
      '#main',
      '#map',
      '/a?x=1&y=2#q',
      '/about.html#team',
    ])
  })

  // The 2026-10-21 review: three readings of a tag that turned a missed id or
  // a misread element into a finding. A `>` inside a quoted value used to end
  // the tag early, which is a false negative for the link scan and a false
  // POSITIVE here, where a missed id is a reported link.
  it('reads an id after a quoted value that holds a ">"', () => {
    const facts = extractPageFacts(
      '<html><body><div x-show="count > 0" id="panel"></div>' +
        '<section onclick=\'if(a>b)c()\' id="faq"></section>' +
        '<a title="x > y" href="#panel">go</a></body></html>',
      'a.html',
    )
    expect(facts.ids).toEqual(['faq', 'panel'])
    expect(facts.fragmentLinks).toEqual(['#panel'])
  })

  it('reads an id on a <script>, <style> or <template> tag, but not inside one', () => {
    const facts = extractPageFacts(
      '<html><body><script id="data" type="application/json">{"x":"<p id=\\"no\\">"}</script>' +
        '<style id="theme">p{}</style><template id="tpl"><p id="later"></p></template>' +
        '</body></html>',
      'a.html',
    )
    expect(facts.ids).toEqual(['data', 'theme', 'tpl'])
  })

  it('takes links from <a> and <area> only, never from a custom element named a-…', () => {
    const facts = extractPageFacts(
      '<html><body><a-entity href="#"></a-entity><a-scene href="#x"></a-scene>' +
        '<A HREF="#y">y</A><a\nhref="#z">z</a></body></html>',
      'a.html',
    )
    expect(facts.fragmentLinks).toEqual(['#y', '#z'])
  })

  it('notes a <base href>, which changes what a bare #fragment resolves against', () => {
    const page = (head) =>
      extractPageFacts(
        `<html><head>${head}</head><body></body></html>`,
        'a.html',
      )
    expect(page('<base href="/docs/">').base).toBe(true)
    expect(page('<base target="_blank">').base).toBe(false)
    expect(page('').base).toBe(false)
  })

  it("keeps an empty title as '' so it is told apart from a missing one", () => {
    expect(
      extractPageFacts('<html><title> </title></html>', 'a.html').title,
    ).toBe('')
  })

  it('never counts a heading inside a script, template or svg body', () => {
    const facts = extractPageFacts(
      [
        '<html><body><h1>Real</h1>',
        '<script>document.body.innerHTML = "<h1>Not</h1><h4>x</h4>"</script>',
        '<template><h1>Row</h1><h5>cell</h5></template>',
        '<svg viewBox="0 0 1 1"><title>Logo</title></svg>',
        '<style>h1::before{content:"<h1>"}</style>',
        '<!-- <h1>old</h1> -->',
        '<h2>Also real</h2></body></html>',
      ].join(''),
      'a.html',
    )
    expect(facts.headings).toEqual([1, 2])
  })

  it('never takes an svg <title> as the page title', () => {
    const facts = extractPageFacts(
      '<html><body><svg><title>Icon</title></svg></body></html>',
      'a.html',
    )
    expect(facts.title).toBeNull()
  })

  it('counts alt="" and a bare alt as present', () => {
    const facts = extractPageFacts(
      '<html><img src="/a.png" alt=""><img src="/b.png" alt><img src="/c.png" ALT="C"></html>',
      'a.html',
    )
    expect(facts.imgMissingAlt).toEqual([])
  })

  // Found by the Codex review, 2026-09-28: the word "alt" inside another
  // attribute's value was read as the attribute, hiding a missing alt.
  it('does not read "alt" inside another attribute’s value as an alt', () => {
    const facts = extractPageFacts(
      `<html><img src="/a.png" title="An alt caption"><img src='/b.png' data-note='x alt y'></html>`,
      'a.html',
    )
    expect(facts.imgMissingAlt).toEqual(['/a.png', '/b.png'])
  })

  it("records an <img> with no src and no alt as ''", () => {
    expect(
      extractPageFacts('<html><img class="x"></html>', 'a.html').imgMissingAlt,
    ).toEqual([''])
  })

  it('accepts og:image through name= as well as property=', () => {
    expect(
      extractPageFacts(
        '<html><meta content="/og.png" name="og:image"></html>',
        'a.html',
      ).ogImage,
    ).toBe('/og.png')
  })

  it('finds icon as one token of rel, and canonical by its rel token', () => {
    const facts = extractPageFacts(
      '<html><link href="/c" rel="Canonical"><link rel="apple-touch-icon" href="/t.png"></html>',
      'a.html',
    )
    expect(facts.canonical).toBe('/c')
    // apple-touch-icon is a different token, not an icon.
    expect(facts.icon).toBe(false)
  })
})

// Builds the facts of a finished page and lets a test break one thing.
function facts(overrides = {}) {
  return {
    html: true,
    title: 'Title',
    description: 'Description',
    ogImage: 'https://site.example/og.png',
    canonical: 'https://site.example/',
    icon: true,
    imgMissingAlt: [],
    headings: [1, 2],
    viewports: ['width=device-width, initial-scale=1'],
    base: false,
    ids: [],
    fragmentLinks: [],
    origins: [],
    forms: [],
    anchors: [],
    placeholders: [],
    prechecked: [],
    imgNoSize: [],
    imgFirstLazy: null,
    fetchpriorityHigh: 0,
    fontPreloads: 0,
    blockingScripts: [],
    imageRefs: [],
    imgPlain: [],
    ...overrides,
  }
}

let n = 0
function page(overrides = {}, extra = {}) {
  n++
  return {
    buildTo: `public/p${n}.html`,
    facts: facts({
      title: `Title ${n}`,
      description: `Description ${n}`,
      ...overrides,
    }),
    canonicalElsewhere: false,
    siteUrl: null,
    ...extra,
  }
}

/** @type {string[]} */
const temps = []
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})

// A real build folder on disk, returned with forward slashes the way the
// engine hands `writeRoot(state)` over.
function buildFolder(files = { '404.html': '<html></html>' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiss-audit-'))
  temps.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const target = path.join(dir, ...rel.split('/'))
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  return dir.replace(/\\/g, '/')
}

function audit(options = {}) {
  return auditBuild({
    pages: [],
    buildDir: buildFolder(),
    siteUrl: null,
    ignore: [],
    ownsFolder: true,
    debugWritten: false,
    ...options,
  })
}

const only = (result, check) => result.findings.filter((f) => f.check === check)

describe('auditBuild — host-unset', () => {
  it('names the concerns with no host file chosen, once, for the whole site', () => {
    const result = audit({ hostUnset: ['redirects', 'cache headers'] })
    expect(only(result, 'host-unset')).toEqual([
      { check: 'host-unset', page: null, detail: 'cache headers, redirects' },
    ])
  })

  it('is silent when every concern was decided', () => {
    expect(only(audit({ hostUnset: [] }), 'host-unset')).toEqual([])
    expect(only(audit({}), 'host-unset')).toEqual([])
  })

  it('can be ignored', () => {
    const result = audit({
      hostUnset: ['cache headers'],
      ignore: ['host-unset'],
    })
    expect(only(result, 'host-unset')).toEqual([])
    expect(result.ignored).toEqual(['host-unset'])
  })
})

describe('auditBuild — id-slug-mismatch', () => {
  it('reports the detail page-registry decided, on any written page, HTML or not', () => {
    const detail =
      "id 'feed/x ' ends in the slug as given; the page was written as 'x'"
    const result = audit({
      pages: [
        { buildTo: 'public/feed/x.json', facts: null, idSlug: detail },
        { buildTo: 'public/feed/y.json', facts: null, idSlug: null },
      ],
    })
    expect(only(result, 'id-slug-mismatch')).toEqual([
      { check: 'id-slug-mismatch', page: 'public/feed/x.json', detail },
    ])
  })
})

describe('auditBuild — a finished site', () => {
  it('finds nothing on a finished site', () => {
    const result = audit({ pages: [page(), page()] })
    expect(result).toEqual({
      checked: 2,
      ignored: [],
      skipped: [],
      findings: [],
    })
  })

  it('counts only html pages as checked, and audits nothing else', () => {
    const feed = page({ html: false, title: null, headings: [] })
    const result = audit({ pages: [page(), feed] })
    expect(result.checked).toBe(1)
    expect(result.findings).toEqual([])
  })
})

describe('auditBuild — per-page checks', () => {
  it('title-missing fires on null and empty, not on a title', () => {
    const a = page({ title: null })
    const b = page({ title: '' })
    const result = audit({ pages: [a, b, page()] })
    expect(only(result, 'title-missing')).toEqual([
      { check: 'title-missing', page: a.buildTo, detail: null },
      { check: 'title-missing', page: b.buildTo, detail: null },
    ])
  })

  it('title-duplicate fires once per page that shares a title', () => {
    const a = page({ title: 'Same' })
    const b = page({ title: 'Same' })
    const result = audit({ pages: [a, b, page()] })
    expect(only(result, 'title-duplicate')).toEqual([
      { check: 'title-duplicate', page: a.buildTo, detail: 'Same' },
      { check: 'title-duplicate', page: b.buildTo, detail: 'Same' },
    ])
  })

  it('title-duplicate never pairs two empty titles', () => {
    const result = audit({ pages: [page({ title: '' }), page({ title: '' })] })
    expect(only(result, 'title-duplicate')).toEqual([])
  })

  it('description-missing and description-duplicate', () => {
    const a = page({ description: null })
    const b = page({ description: 'Dup' })
    const c = page({ description: 'Dup' })
    const result = audit({ pages: [a, b, c, page()] })
    expect(only(result, 'description-missing')).toEqual([
      { check: 'description-missing', page: a.buildTo, detail: null },
    ])
    expect(only(result, 'description-duplicate')).toEqual([
      { check: 'description-duplicate', page: b.buildTo, detail: 'Dup' },
      { check: 'description-duplicate', page: c.buildTo, detail: 'Dup' },
    ])
  })

  it('excludes a canonicalElsewhere page from the duplicate checks only', () => {
    const a = page({ title: 'Same', description: 'Dup' })
    const b = page(
      { title: 'Same', description: 'Dup', headings: [2] },
      { canonicalElsewhere: true },
    )
    const result = audit({ pages: [a, b] })
    expect(only(result, 'title-duplicate')).toEqual([])
    expect(only(result, 'description-duplicate')).toEqual([])
    // Every other check still runs on it.
    expect(only(result, 'h1-count')).toEqual([
      { check: 'h1-count', page: b.buildTo, detail: '0' },
    ])
  })

  it('og-image-missing and og-image-relative', () => {
    const a = page({ ogImage: null })
    const b = page({ ogImage: '' })
    const c = page({ ogImage: '/og.png' })
    const d = page({ ogImage: '//cdn.example/og.png' })
    const e = page({ ogImage: 'http://site.example/og.png' })
    const result = audit({ pages: [a, b, c, d, e] })
    expect(only(result, 'og-image-missing').map((f) => f.page)).toEqual([
      a.buildTo,
      b.buildTo,
    ])
    expect(only(result, 'og-image-relative')).toEqual([
      { check: 'og-image-relative', page: c.buildTo, detail: '/og.png' },
      {
        check: 'og-image-relative',
        page: d.buildTo,
        detail: '//cdn.example/og.png',
      },
    ])
  })

  it('canonical-missing fires only when the page has a siteUrl', () => {
    const withUrl = page(
      { canonical: null },
      { siteUrl: 'https://site.example' },
    )
    const without = page({ canonical: null })
    const result = audit({ pages: [withUrl, without] })
    expect(only(result, 'canonical-missing')).toEqual([
      { check: 'canonical-missing', page: withUrl.buildTo, detail: null },
    ])
  })

  it('img-alt-missing fires once per image, detail the src', () => {
    const a = page({ imgMissingAlt: ['/x.png', '/y.png'] })
    const result = audit({ pages: [a, page()] })
    expect(only(result, 'img-alt-missing')).toEqual([
      { check: 'img-alt-missing', page: a.buildTo, detail: '/x.png' },
      { check: 'img-alt-missing', page: a.buildTo, detail: '/y.png' },
    ])
  })

  it('h1-count fires on none and on two, detail the count', () => {
    const none = page({ headings: [2] })
    const two = page({ headings: [1, 2, 1] })
    const result = audit({ pages: [none, two, page()] })
    expect(only(result, 'h1-count')).toEqual([
      { check: 'h1-count', page: none.buildTo, detail: '0' },
      { check: 'h1-count', page: two.buildTo, detail: '2' },
    ])
  })

  it('heading-skip reports the first skip only, and not a first heading', () => {
    const skip = page({ headings: [1, 2, 4, 6] })
    const firstDeep = page({ headings: [3, 1, 2] })
    const backUp = page({ headings: [1, 2, 3, 4, 2, 3] })
    const result = audit({ pages: [skip, firstDeep, backUp] })
    expect(only(result, 'heading-skip')).toEqual([
      { check: 'heading-skip', page: skip.buildTo, detail: 'h2 -> h4' },
    ])
  })
})

describe('auditBuild — viewport-zoom-lock', () => {
  const locked = (...viewports) =>
    only(audit({ pages: [page({ viewports })] }), 'viewport-zoom-lock')

  it('fires on user-scalable=no or 0, detail the content as written', () => {
    expect(locked('width=device-width, user-scalable=no')).toMatchObject([
      { detail: 'width=device-width, user-scalable=no' },
    ])
    expect(locked('user-scalable=0')).toHaveLength(1)
    expect(locked('USER-SCALABLE = NO')).toHaveLength(1)
  })

  it('fires on maximum-scale below 2, the 200% WCAG 1.4.4 asks for', () => {
    expect(locked('width=device-width, maximum-scale=1')).toHaveLength(1)
    expect(locked('maximum-scale=1.5')).toHaveLength(1)
    expect(locked('maximum-scale=2')).toEqual([])
    expect(locked('maximum-scale=5')).toEqual([])
  })

  it('accepts commas, semicolons and whitespace as separators', () => {
    expect(locked('width=device-width;user-scalable=no')).toHaveLength(1)
    expect(locked('width=device-width user-scalable=no')).toHaveLength(1)
  })

  it('is silent on an ordinary viewport, on yes, and with no viewport at all', () => {
    expect(locked('width=device-width, initial-scale=1')).toEqual([])
    expect(locked('width=device-width, user-scalable=yes')).toEqual([])
    expect(locked('maximum-scale=abc')).toEqual([])
    expect(locked()).toEqual([])
  })

  it('fires when any one of several viewport metas locks zoom', () => {
    expect(
      locked('width=device-width', 'width=device-width, maximum-scale=1'),
    ).toMatchObject([{ detail: 'width=device-width, maximum-scale=1' }])
  })
})

describe('auditBuild — href-hash and fragment-missing', () => {
  // Pages written inside a real build folder, so a cross-page fragment can be
  // resolved to the page it names.
  function site(pages, options = {}) {
    const buildDir = buildFolder()
    return audit({
      buildDir,
      pages: Object.entries(pages).map(([rel, overrides]) => ({
        buildTo: `${buildDir}/${rel}`,
        facts: facts({ title: rel, description: rel, ...overrides }),
        canonicalElsewhere: false,
        siteUrl: null,
      })),
      ...options,
    })
  }
  const findings = (result, check) =>
    only(result, check).map(({ page, detail }) => [
      page.slice(page.lastIndexOf('/') + 1),
      detail,
    ])

  it('href-hash fires on a bare # and on nothing else', () => {
    const result = site({
      'index.html': { ids: ['main'], fragmentLinks: ['#', '#main'] },
    })
    expect(findings(result, 'href-hash')).toEqual([['index.html', '#']])
    expect(only(result, 'fragment-missing')).toEqual([])
  })

  it('fragment-missing fires on an in-page fragment with no matching id', () => {
    const result = site({
      'index.html': { ids: ['main'], fragmentLinks: ['#main', '#mian'] },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', '#mian'],
    ])
  })

  it('matches ids case-sensitively, raw first and then percent-decoded', () => {
    const result = site({
      'index.html': {
        ids: ['Team', 'café', '50%off'],
        fragmentLinks: ['#team', '#caf%C3%A9', '#50%off'],
      },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', '#team'],
    ])
  })

  it('exempts #top in any case, and a text fragment, but not what precedes one', () => {
    const result = site({
      'index.html': {
        ids: ['main'],
        fragmentLinks: [
          '#top',
          '#TOP',
          '#:~:text=hello',
          '#main:~:text=x',
          '#gone:~:text=x',
        ],
      },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', '#gone:~:text=x'],
    ])
  })

  // The link scan's served-URL rule (Codex round 6, 2026-11-03): under
  // `trailingSlash: false`, `blog/post/index.html` is served at `/blog/post`,
  // so `../about.html#team` on it is the home folder's about page.
  it('resolves a relative fragment link against the served URL under trailingSlash: false', () => {
    const pages = {
      'about.html': { ids: ['team'] },
      'blog/about.html': { ids: [] },
      'blog/post/index.html': { fragmentLinks: ['../about.html#team'] },
    }
    expect(
      findings(site(pages, { trailingSlash: false }), 'fragment-missing'),
    ).toEqual([])
    expect(findings(site(pages), 'fragment-missing')).toEqual([
      ['index.html', '../about.html#team'],
    ])
  })

  it('treats a query-only reference as this page', () => {
    const result = site({
      'index.html': {
        ids: ['main'],
        fragmentLinks: ['?q=1#main', '?q=1#nope'],
      },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', '?q=1#nope'],
    ])
  })

  it('resolves a cross-page fragment to the page it names', () => {
    const result = site({
      'index.html': {
        fragmentLinks: [
          '/about.html#team',
          '/about.html#board',
          'about.html#team',
          '/blog/#latest',
          '/blog#latest',
        ],
      },
      'about.html': { ids: ['team'] },
      'blog/index.html': { ids: [] },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      // Sorted by `localeCompare`, the audit's order, which puts `/` before `#`.
      ['index.html', '/about.html#board'],
      ['index.html', '/blog/#latest'],
      ['index.html', '/blog#latest'],
    ])
  })

  it('resolves extension-less links to the page, not to its folder, under either setting', () => {
    for (const extensionLess of [false, true]) {
      const result = site(
        {
          'index.html': {
            fragmentLinks: ['/about#team', '/about#gone', '/about/#gone'],
          },
          'about/index.html': { ids: ['team'] },
        },
        { extensionLess },
      )
      expect(findings(result, 'fragment-missing')).toEqual([
        ['index.html', '/about/#gone'],
        ['index.html', '/about#gone'],
      ])
    }
  })

  it('checks a same-origin absolute URL, under a siteUrl path prefix too', () => {
    const result = site(
      {
        'index.html': {
          fragmentLinks: [
            'https://site.example/docs/about.html#gone',
            'https://site.example/docs/about.html#team',
            'https://other.example/about.html#gone',
          ],
        },
        'about.html': { ids: ['team'] },
      },
      { siteUrl: 'https://site.example/docs/' },
    )
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', 'https://site.example/docs/about.html#gone'],
    ])
  })

  it('skips a fragment on anything the build has no ids for', () => {
    const result = site({
      'index.html': {
        fragmentLinks: [
          '/guide.pdf#page=2',
          '/elsewhere.html#x',
          '/../outside.html#x',
          'mailto:a@b.example#x',
        ],
      },
    })
    expect(only(result, 'fragment-missing')).toEqual([])
  })

  it('does not check a page that carries a <base href>', () => {
    const result = site({
      'index.html': { base: true, ids: [], fragmentLinks: ['#gone'] },
    })
    expect(only(result, 'fragment-missing')).toEqual([])
  })

  it('leaves hash-router and hashbang links alone: they are routes, not scroll targets', () => {
    const result = site({
      'index.html': {
        ids: [],
        fragmentLinks: ['#/settings', '#!/inbox', '#!', '#gone'],
      },
    })
    expect(findings(result, 'fragment-missing')).toEqual([
      ['index.html', '#gone'],
    ])
  })

  it('is ignored per check: href-hash and fragment-missing independently', () => {
    const pages = {
      'index.html': { ids: [], fragmentLinks: ['#', '#gone'] },
    }
    expect(
      site(pages, { ignore: ['href-hash'] }).findings.map((f) => f.check),
    ).toEqual(['fragment-missing'])
    expect(
      site(pages, { ignore: ['fragment-missing'] }).findings.map(
        (f) => f.check,
      ),
    ).toEqual(['href-hash'])
  })

  it('reads facts from before this check existed as having no links to check', () => {
    const result = site({
      'index.html': {
        ids: undefined,
        fragmentLinks: undefined,
        viewports: undefined,
      },
    })
    expect(result.findings).toEqual([])
  })
})

describe('auditBuild — site-level checks', () => {
  it('favicon-missing fires with no icon link and no favicon.ico', () => {
    const result = audit({ pages: [page({ icon: false })] })
    expect(only(result, 'favicon-missing')).toEqual([
      { check: 'favicon-missing', page: null, detail: null },
    ])
  })

  it('favicon-missing is satisfied by one page with an icon', () => {
    const result = audit({ pages: [page({ icon: false }), page()] })
    expect(only(result, 'favicon-missing')).toEqual([])
  })

  it('favicon-missing is satisfied by favicon.ico at the build root', () => {
    const buildDir = buildFolder({ '404.html': 'x', 'favicon.ico': 'x' })
    const result = audit({ pages: [page({ icon: false })], buildDir })
    expect(only(result, 'favicon-missing')).toEqual([])
  })

  it('not-found-missing fires without 404.html', () => {
    const result = audit({ pages: [page()], buildDir: buildFolder({}) })
    expect(only(result, 'not-found-missing')).toEqual([
      { check: 'not-found-missing', page: null, detail: null },
    ])
  })

  it('not-found-missing says so when the 404 view went to 404/index.html', () => {
    const buildDir = buildFolder({ '404/index.html': '<html></html>' })
    const result = audit({ pages: [page()], buildDir })
    expect(only(result, 'not-found-missing')).toEqual([
      {
        check: 'not-found-missing',
        page: null,
        detail: '404/index.html exists — hosts serve /404.html',
      },
    ])
  })

  it('checked === 0 suppresses favicon-missing and not-found-missing', () => {
    const feed = page({ html: false, icon: false })
    const result = audit({ pages: [feed], buildDir: buildFolder({}) })
    expect(result.checked).toBe(0)
    expect(result.findings).toEqual([])
  })

  it.each([
    'http://localhost:8080',
    'http://127.0.0.1:3000/',
    'http://0.0.0.0',
    'http://[::1]:8080',
    'https://shop.localhost',
    'https://mysite.local',
    'https://mysite.test',
    'https://mysite.invalid',
    'https://deploy-preview-42--mysite.netlify.app',
    'https://mysite-git-feature-me.vercel.app',
  ])('site-url-local fires on %s', (siteUrl) => {
    const result = audit({ pages: [page()], siteUrl })
    expect(only(result, 'site-url-local')).toEqual([
      { check: 'site-url-local', page: null, detail: siteUrl },
    ])
  })

  it.each([
    'https://site.example',
    'https://docs.example.com/guide/',
    'https://mysite.netlify.app',
    'https://mysite.vercel.app',
    'https://localhost.example.com',
    'https://site.contest',
  ])('site-url-local does not fire on %s', (siteUrl) => {
    const result = audit({ pages: [page()], siteUrl })
    expect(only(result, 'site-url-local')).toEqual([])
  })

  it('site-url-local does not fire with no siteUrl', () => {
    expect(only(audit({ pages: [page()] }), 'site-url-local')).toEqual([])
  })

  it('site-url-local reports a per-page override with that page', () => {
    const local = page({}, { siteUrl: 'http://localhost:4000' })
    const inherited = page({}, { siteUrl: 'https://site.example' })
    const result = audit({
      pages: [local, inherited],
      siteUrl: 'https://site.example',
    })
    expect(only(result, 'site-url-local')).toEqual([
      {
        check: 'site-url-local',
        page: local.buildTo,
        detail: 'http://localhost:4000',
      },
    ])
  })

  it('site-url-local reports the instance once, not once per page', () => {
    const result = audit({
      pages: [
        page({}, { siteUrl: 'http://localhost' }),
        page({}, { siteUrl: 'http://localhost' }),
      ],
      siteUrl: 'http://localhost',
    })
    expect(only(result, 'site-url-local')).toEqual([
      { check: 'site-url-local', page: null, detail: 'http://localhost' },
    ])
  })

  it('debug-dump fires from state, naming debug.json in the build folder', () => {
    const buildDir = buildFolder()
    const result = audit({ pages: [page()], buildDir, debugWritten: true })
    expect(only(result, 'debug-dump')).toEqual([
      { check: 'debug-dump', page: `${buildDir}/debug.json`, detail: null },
    ])
    expect(only(audit({ pages: [page()] }), 'debug-dump')).toEqual([])
  })

  it('stray-file finds the leftovers a host would serve', () => {
    const buildDir = buildFolder({
      '404.html': 'x',
      'css/site.css': 'x',
      'css/site.css.map': 'x',
      '.DS_Store': 'x',
      'deep/nested/Thumbs.db': 'x',
      '.env.production': 'x',
      'build.log': 'x',
      'index.html.bak': 'x',
      '.index.html.swp': 'x',
      'notes.txt~': 'x',
      'img/.hidden': 'x',
    })
    const result = audit({ pages: [page()], buildDir })
    expect(only(result, 'stray-file').map((f) => f.page)).toEqual(
      [
        '.DS_Store',
        '.env.production',
        '.index.html.swp',
        'build.log',
        'css/site.css.map',
        'deep/nested/Thumbs.db',
        'img/.hidden',
        'index.html.bak',
        'notes.txt~',
      ].map((rel) => `${buildDir}/${rel}`),
    )
    expect(only(result, 'stray-file').every((f) => f.detail === null)).toBe(
      true,
    )
  })

  it('stray-file exempts .well-known/, .nojekyll and .htaccess', () => {
    const buildDir = buildFolder({
      '404.html': 'x',
      '.well-known/.security': 'x',
      '.well-known/security.txt': 'x',
      '.nojekyll': '',
      '.htaccess': 'x',
      'sub/.htaccess': 'x',
    })
    const result = audit({ pages: [page()], buildDir })
    expect(only(result, 'stray-file')).toEqual([])
  })

  it('console-log counts occurrences in shipped scripts', () => {
    const buildDir = buildFolder({
      '404.html': 'x',
      'js/app.js': 'console.log(1);f();console.log(2)',
      'js/clean.js': 'console.error(1)',
    })
    const result = audit({ pages: [page()], buildDir })
    expect(only(result, 'console-log')).toEqual([
      { check: 'console-log', page: `${buildDir}/js/app.js`, detail: '2' },
    ])
  })

  it('console-log leaves minified, vendored and node_modules scripts alone', () => {
    const buildDir = buildFolder({
      '404.html': 'x',
      'js/lib.min.js': 'console.log(1)',
      // `assets.hash` renames it before the audit runs (Codex review, 2026-09-28).
      'js/lib.min.a1b2c3d4.js': 'console.log(1)',
      'js/vendor/lib.js': 'console.log(1)',
      'vendor/lib.js': 'console.log(1)',
      'node_modules/x/index.js': 'console.log(1)',
      'js/app.json': 'console.log(1)',
    })
    const result = audit({ pages: [page()], buildDir })
    expect(only(result, 'console-log')).toEqual([])
  })

  it('reports walk paths with forward slashes, never a backslash', () => {
    const buildDir = buildFolder({
      '404.html': 'x',
      'a/b/c/site.css.map': 'x',
      'a/b/app.js': 'console.log(1)',
    })
    const result = audit({ pages: [page()], buildDir })
    const walked = result.findings.filter((f) =>
      ['stray-file', 'console-log'].includes(f.check),
    )
    expect(walked.map((f) => f.page)).toEqual([
      `${buildDir}/a/b/c/site.css.map`,
      `${buildDir}/a/b/app.js`,
    ])
    for (const f of walked) expect(f.page).not.toContain('\\')
  })

  // `writeRoot(state)` is the author's `folders.build` (plus a staging suffix), in
  // whatever separators they wrote, and `reportedPath` strips the staging
  // prefix only when it matches that string exactly and is followed by `/`.
  // Rewriting the root's separators would break the match and leak the
  // staging folder's name into the report. Platform-independent: the folder
  // does not exist, and `debug-dump` is decided from state.
  it('keeps the build folder exactly as given, so the report can map it out of staging', () => {
    const real = 'C:\\site\\public'
    const staging = `${real}.kiss-staging-1`
    const result = audit({ buildDir: staging, debugWritten: true })
    const [finding] = only(result, 'debug-dump')
    expect(finding.page).toBe(`${staging}/debug.json`)
    expect(reportedPath(finding.page, real, staging)).toBe(`${real}/debug.json`)
  })
})

describe('auditBuild — ownership, ignore and order', () => {
  it('ownsFolder: false skips the five walk checks and says so', () => {
    const buildDir = buildFolder({
      'x.map': 'x',
      'app.js': 'console.log(1)',
    })
    const result = audit({
      pages: [page({ icon: false })],
      buildDir,
      ownsFolder: false,
    })
    expect(result.skipped).toEqual([
      'not-found-missing',
      'stray-file',
      'console-log',
      'image-oversized',
      'image-location-metadata',
    ])
    // The rest still run: the favicon check reads one fixed path, not the walk.
    expect(result.findings).toEqual([
      { check: 'favicon-missing', page: null, detail: null },
    ])
  })

  it('ignore removes a check and is reported back sorted', () => {
    const result = audit({
      pages: [page({ title: null, description: null })],
      buildDir: buildFolder({}),
      ignore: ['title-missing', 'not-found-missing'],
    })
    expect(result.ignored).toEqual(['not-found-missing', 'title-missing'])
    expect(result.findings.map((f) => f.check)).toEqual(['description-missing'])
  })

  it('an ignored walk check is listed as ignored, not skipped', () => {
    const result = audit({
      pages: [page()],
      ownsFolder: false,
      ignore: ['stray-file'],
    })
    expect(result.ignored).toEqual(['stray-file'])
    expect(result.skipped).toEqual([
      'not-found-missing',
      'console-log',
      'image-oversized',
      'image-location-metadata',
    ])
  })

  it('sorts by check in CHECKS order, then page, then detail', () => {
    const b = {
      ...page({ title: null, headings: [] }),
      buildTo: 'public/b.html',
    }
    const a = {
      ...page({ title: null, imgMissingAlt: ['/z.png', '/a.png'] }),
      buildTo: 'public/a.html',
    }
    const result = audit({
      pages: [b, a],
      siteUrl: 'http://localhost',
      debugWritten: true,
      buildDir: buildFolder({}),
    })
    expect(result.findings.map((f) => [f.check, f.page, f.detail])).toEqual([
      ['title-missing', 'public/a.html', null],
      ['title-missing', 'public/b.html', null],
      ['img-alt-missing', 'public/a.html', '/a.png'],
      ['img-alt-missing', 'public/a.html', '/z.png'],
      ['h1-count', 'public/b.html', '0'],
      ['not-found-missing', null, null],
      ['site-url-local', null, 'http://localhost'],
      ['debug-dump', expect.stringMatching(/\/debug\.json$/), null],
    ])
  })

  it('treats a missing build folder as an empty one', () => {
    const buildDir = `${buildFolder({})}/not-there`
    const result = audit({ pages: [page()], buildDir })
    expect(result.findings.map((f) => f.check)).toEqual(['not-found-missing'])
  })
})

// The privacy facts end to end: real markup through `extractPageFacts`, then
// `auditBuild` over the pages of a real build folder, ids included, so a link
// to the privacy page resolves exactly as it would in a build.
const doc = (body, head = '') =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`

function privacySite(pages, options = {}) {
  const buildDir = buildFolder()
  return audit({
    buildDir,
    pages: Object.entries(pages).map(([rel, html]) => ({
      buildTo: `${buildDir}/${rel}`,
      facts: extractPageFacts(html, `${buildDir}/${rel}`),
      canonicalElsewhere: false,
      siteUrl: null,
      id: rel.replace(/(?:\/index)?\.html$/, '') || 'index',
    })),
    ...options,
  })
}
const named = (result, check) =>
  only(result, check).map(({ page, detail }) => [
    page === null ? null : page.slice(page.lastIndexOf('/') + 1),
    detail,
  ])

describe('extractPageFacts — the privacy facts', () => {
  it('reads each form with its fields, and nothing outside one', () => {
    const facts = extractPageFacts(
      doc(
        '<input type="email" name="stray">' +
          '<form action="/thanks" data-netlify="true" netlify-honeypot="bot">' +
          '<input name="name"><input type="Email" name="email" autocomplete="email">' +
          '<select name="topic"></select><textarea name="message"></textarea>' +
          '<button>Send</button></form>',
      ),
      'contact.html',
    )
    expect(facts.forms).toEqual([
      {
        action: '/thanks',
        honeypot: 'bot',
        fields: [
          { type: 'text', name: 'name', autocomplete: null },
          { type: 'email', name: 'email', autocomplete: 'email' },
          { type: 'select', name: 'topic', autocomplete: null },
          { type: 'textarea', name: 'message', autocomplete: null },
        ],
      },
    ])
  })

  it('reads a form quote-aware, past a > inside a value', () => {
    const facts = extractPageFacts(
      doc('<form x-show="step > 1" action="/go"><input type="tel"></form>'),
      'a.html',
    )
    expect(facts.forms).toEqual([
      {
        action: '/go',
        honeypot: null,
        fields: [{ type: 'tel', name: null, autocomplete: null }],
      },
    ])
  })

  it('collects followable anchors, not fragments or other schemes', () => {
    const facts = extractPageFacts(
      doc(
        '<a href="/privacy">P</a><a href="#top">T</a><a href="mailto:a@b.c">M</a>' +
          '<a href="tel:+44">T</a><a href="https://other.example/x">X</a>' +
          '<a href="/privacy">again</a>',
      ),
      'a.html',
    )
    expect(facts.anchors).toEqual(['/privacy', 'https://other.example/x'])
  })

  it('reads origins with their kinds, never from <a>, canonical or alternate', () => {
    const facts = extractPageFacts(
      doc(
        '<iframe src="https://www.youtube-nocookie.com/embed/x"></iframe>' +
          '<script src="https://plausible.io/js/script.js"></script>' +
          '<img src="//cdn.example.net/a.png" srcset="https://img.example.org/a.png 2x">' +
          '<video src="https://media.example.org/v.mp4" poster="https://img.example.org/p.jpg"></video>' +
          '<form action="https://formspree.io/f/x"></form>' +
          '<a href="https://linked.example.org/">not fetched</a>' +
          '<img src="/local.png">',
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
          '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">' +
          '<link rel="preload" as="font" href="https://fonts.gstatic.com/s/inter.woff2">' +
          '<link rel="dns-prefetch" href="https://dns.example.org">' +
          '<link rel="canonical" href="https://elsewhere.example.org/">' +
          '<link rel="alternate" href="https://feeds.example.org/feed.xml">',
      ),
      'a.html',
    )
    expect(facts.origins).toEqual([
      { origin: 'https://cdn.example.net', kind: 'img' },
      { origin: 'https://dns.example.org', kind: 'dns-prefetch' },
      { origin: 'https://fonts.googleapis.com', kind: 'stylesheet' },
      { origin: 'https://fonts.gstatic.com', kind: 'preconnect' },
      { origin: 'https://fonts.gstatic.com', kind: 'preload:font' },
      { origin: 'https://formspree.io', kind: 'form-action' },
      { origin: 'https://img.example.org', kind: 'img' },
      { origin: 'https://media.example.org', kind: 'media' },
      { origin: 'https://plausible.io', kind: 'script' },
      {
        origin: 'https://www.youtube-nocookie.com',
        kind: 'iframe',
        tracker: true,
      },
    ])
  })

  it('reads no origin from a script body, a template or a comment', () => {
    const facts = extractPageFacts(
      doc(
        '<script>const f = \'<iframe src="https://in-script.example">\'</script>' +
          '<template><iframe src="https://in-template.example"></iframe></template>' +
          '<!-- <script src="https://in-comment.example/x.js"></script> -->',
      ),
      'a.html',
    )
    expect(facts.origins).toEqual([])
  })

  it('reads every <mark> and every bracketed [to confirm, once each', () => {
    const facts = extractPageFacts(
      doc(
        '<p>Registered office: <mark>[to confirm: address]</mark></p>' +
          '<p>Data kept for [To confirm: how long].</p>' +
          '<p><mark class="hl">Opening   hours &amp; days</mark></p>',
      ),
      'a.html',
    )
    expect(facts.placeholders).toEqual([
      '[to confirm: address]',
      'Opening hours & days',
      '[To confirm: how long]',
    ])
  })

  it('reads no placeholder from prose, a script string or a comment', () => {
    // The bare phrase is prose: the fleet's sources say it twelve times.
    const facts = extractPageFacts(
      doc(
        '<p>We will email you to confirm your booking.</p>' +
          '<script>const s = "<mark>[to confirm]</mark>"</script>' +
          '<style>mark{color:red}</style>' +
          '<!-- <mark>[to confirm]</mark> -->',
      ),
      'a.html',
    )
    expect(facts.placeholders).toEqual([])
  })

  it('reads no bracketed placeholder from code that documents it', () => {
    // kiss's own guide page for this check fired on itself (2026-11-02):
    // `<code>[to confirm</code>` is the marker quoted, not a fact left blank.
    const facts = extractPageFacts(
      doc(
        '<p>The check fires on <code>[to confirm</code> in the copy.</p>' +
          '<pre><code>&lt;mark&gt;[to confirm: the address]&lt;/mark&gt;</code></pre>' +
          '<p>Our address: [to confirm: street]</p>',
      ),
      'a.html',
    )
    expect(facts.placeholders).toEqual(['[to confirm: street]'])
  })

  it('reads a checked box with its label, by for/id, by wrapping, and by aria', () => {
    const facts = extractPageFacts(
      doc(
        '<input type="checkbox" id="offers" checked><label for="offers">Send me offers</label>' +
          '<label><input type="checkbox" name="n" checked="checked"> Our newsletter</label>' +
          '<span id="lbl">Partner deals</span>' +
          '<input type="checkbox" checked aria-labelledby="lbl">' +
          '<input type="checkbox" checked aria-label="Keep me signed in">' +
          '<input type="checkbox" id="plain"><label for="plain">Unticked offers</label>' +
          '<input type="checkbox" checked>',
      ),
      'a.html',
    )
    expect(facts.prechecked).toEqual([
      'Send me offers',
      'Our newsletter',
      'Partner deals',
      'Keep me signed in',
      '',
    ])
  })

  it('reads checked as an attribute, never data-checked, aria-checked or a value', () => {
    const facts = extractPageFacts(
      doc(
        '<input type="checkbox" data-checked aria-label="Offers A">' +
          '<input type="checkbox" aria-checked="true" aria-label="Offers B">' +
          '<input type="checkbox" title="is checked" aria-label="Offers C">' +
          '<input type="radio" checked aria-label="Offers D">',
      ),
      'a.html',
    )
    expect(facts.prechecked).toEqual([])
  })
})

describe('auditBuild — privacy-link-missing', () => {
  const FORM = '<form action="/thanks"><input type="email" name="email"></form>'
  const PRIVACY = doc('<h1>Privacy</h1>')

  it('does not fire on a site with no form', () => {
    const result = privacySite({ 'index.html': doc('<p>Hello</p>') })
    expect(only(result, 'privacy-link-missing')).toEqual([])
  })

  it('fires on a form with no link to the privacy page, and not with one', () => {
    const result = privacySite({
      'contact.html': doc(FORM),
      'enquire.html': doc(`${FORM}<a href="privacy">Privacy</a>`),
      'privacy.html': PRIVACY,
    })
    expect(named(result, 'privacy-link-missing')).toEqual([
      ['contact.html', 'email'],
    ])
  })

  it('fires the same for a Netlify form and one posting elsewhere', () => {
    const result = privacySite({
      'a.html': doc(
        '<form data-netlify="true" name="contact"><input type="email" name="email"></form>',
      ),
      'b.html': doc(
        '<form action="https://formspree.io/f/x"><input type="email" name="email"></form>',
      ),
      'privacy.html': PRIVACY,
    })
    expect(named(result, 'privacy-link-missing')).toEqual([
      ['a.html', 'email'],
      ['b.html', 'email'],
    ])
  })

  it('counts a field by name or autocomplete when its type is text', () => {
    const result = privacySite({
      'a.html': doc('<form><input type="text" name="email"></form>'),
      'b.html': doc('<form><input name="phone"></form>'),
      'c.html': doc(
        '<form><input name="contact" autocomplete="home tel"></form>',
      ),
      'd.html': doc('<form><input name="message"></form>'),
      'privacy.html': PRIVACY,
    })
    expect(named(result, 'privacy-link-missing')).toEqual([
      ['a.html', 'email'],
      ['b.html', 'phone'],
      ['c.html', 'contact'],
    ])
  })

  it('does not count a hidden field or a honeypot', () => {
    const result = privacySite({
      'hidden.html': doc(
        '<form><input type="hidden" name="email" value="x"><input name="message"></form>',
      ),
      'bot.html': doc(
        '<form><input name="bot-field" type="email"><input name="message"></form>',
      ),
      'named.html': doc(
        '<form netlify-honeypot="email2"><input name="email2" type="email"><input name="m"></form>',
      ),
      'privacy.html': PRIVACY,
    })
    expect(only(result, 'privacy-link-missing')).toEqual([])
  })

  it('says nothing about a page with a <base href>, whose links it cannot resolve', () => {
    // Codex review (2026-11-02): with <base href="/">, a nested page's
    // href="privacy.html" opens the root privacy page in a browser, and was
    // reported missing; an external base could make a link wrongly pass.
    // The fragment check skips such a page for the same reason.
    const site = privacySite({
      'courses/contact.html': doc(
        `<base href="/">${FORM}<a href="privacy.html">Privacy</a>`,
      ),
      'privacy.html': PRIVACY,
    })
    expect(only(site, 'privacy-link-missing')).toEqual([])
  })

  it('finds the privacy page by id, then by path, and resolves the link to it', () => {
    // By id: the page's id, wherever it was written.
    const byId = privacySite({
      'contact.html': doc(`${FORM}<a href="/legal/notice.html">Notice</a>`),
      'legal/notice.html': PRIVACY,
    })
    // Without the id, a page at legal/notice.html is not the privacy page.
    expect(named(byId, 'privacy-link-missing')).toEqual([
      [null, expect.stringMatching(/^no privacy page/)],
      ['contact.html', 'email'],
    ])
    const buildDir = buildFolder()
    const withId = audit({
      buildDir,
      pages: [
        {
          buildTo: `${buildDir}/contact.html`,
          facts: extractPageFacts(
            doc(`${FORM}<a href="/legal/notice.html">Notice</a>`),
            'contact.html',
          ),
          id: 'contact',
        },
        {
          buildTo: `${buildDir}/legal/notice.html`,
          facts: extractPageFacts(PRIVACY, 'notice.html'),
          id: 'privacy',
        },
      ],
    })
    expect(only(withId, 'privacy-link-missing')).toEqual([])
    // By path: privacy/index.html, linked extension-less with a slash.
    const byPath = privacySite({
      'contact.html': doc(`${FORM}<a href="/privacy/">Privacy</a>`),
      'privacy/index.html': PRIVACY,
    })
    expect(only(byPath, 'privacy-link-missing')).toEqual([])
  })

  it('never counts link text, or an external privacy page', () => {
    const result = privacySite({
      'a.html': doc(`${FORM}<a href="/about.html">Privacy policy</a>`),
      'b.html': doc(
        `${FORM}<a href="https://other.example/privacy">Privacy</a>`,
      ),
      'about.html': doc('<h1>About</h1>'),
      'privacy.html': PRIVACY,
    })
    expect(named(result, 'privacy-link-missing')).toEqual([
      ['a.html', 'email'],
      ['b.html', 'email'],
    ])
  })

  it('counts an absolute link on the site’s own origin', () => {
    const result = privacySite(
      {
        'a.html': doc(
          `${FORM}<a href="https://site.example/privacy.html">P</a>`,
        ),
        'privacy.html': PRIVACY,
      },
      { siteUrl: 'https://site.example' },
    )
    expect(only(result, 'privacy-link-missing')).toEqual([])
  })

  it('says once, site-wide, that there is no privacy page at all', () => {
    const result = privacySite({ 'contact.html': doc(FORM) })
    expect(named(result, 'privacy-link-missing')).toEqual([
      [null, expect.stringMatching(/^no privacy page/)],
      ['contact.html', 'email'],
    ])
  })

  it('a footer newsletter form fires on every page, in one readable line', () => {
    const footer =
      '<footer><form><input type="email" name="email"></form></footer>'
    const pages = {}
    for (const name of ['index', 'about', 'blog', 'contact', 'news'])
      pages[`${name}.html`] = doc(`<h1>${name}</h1>${footer}`)
    pages['privacy.html'] = doc(`<h1>Privacy</h1>${footer}`)
    const result = privacySite(pages)
    // The privacy page itself needs no link to itself.
    expect(only(result, 'privacy-link-missing')).toHaveLength(5)
    const lines = auditLines({
      ...result,
      findings: only(result, 'privacy-link-missing').map((f) => ({
        ...f,
        page: f.page && `./public/${f.page.slice(f.page.lastIndexOf('/') + 1)}`,
      })),
    })
    expect(lines).toEqual([
      'audit privacy-link-missing: 5 pages (./public/about.html, ./public/blog.html, ./public/contact.html, …)',
    ])
  })

  it('takes config.audit.privacyPage over the convention, and reports an id no page has', () => {
    const pages = {
      'contact.html': doc(`${FORM}<a href="/data.html">Data</a>`),
      'data.html': PRIVACY,
      'privacy.html': PRIVACY,
    }
    expect(
      only(privacySite(pages, { privacyPage: 'data' }), 'privacy-link-missing'),
    ).toEqual([])
    expect(
      named(
        privacySite(pages, { privacyPage: 'nope' }),
        'privacy-link-missing',
      ),
    ).toEqual([
      [null, 'audit.privacyPage "nope" names no page this build wrote'],
      ['contact.html', 'email'],
    ])
  })

  it('is ignorable like every check', () => {
    const result = privacySite(
      { 'contact.html': doc(FORM) },
      { ignore: ['privacy-link-missing'] },
    )
    expect(only(result, 'privacy-link-missing')).toEqual([])
  })
})

describe('auditBuild — placeholder-left and checkbox-prechecked', () => {
  it('placeholder-left fires once per placeholder, with its text', () => {
    const result = privacySite({
      'privacy.html': doc(
        '<p>Controller: <mark>[to confirm: name]</mark>. Kept [to confirm: period].</p>',
      ),
      'index.html': doc('<p>We email you to confirm.</p>'),
    })
    expect(named(result, 'placeholder-left')).toEqual([
      ['privacy.html', '[to confirm: name]'],
      ['privacy.html', '[to confirm: period]'],
    ])
  })

  it('checkbox-prechecked fires on marketing words, whole words only', () => {
    const result = privacySite({
      'a.html': doc(
        '<label><input type="checkbox" checked> Send me offers and news</label>' +
          '<label><input type="checkbox" checked> Share with third-party partners</label>' +
          '<label><input type="checkbox" checked> Remember me</label>' +
          '<label><input type="checkbox" checked> Auto-renews yearly</label>' +
          '<label><input type="checkbox" checked> Service updates</label>' +
          '<label><input type="checkbox"> Newsletter</label>',
      ),
    })
    expect(named(result, 'checkbox-prechecked')).toEqual([
      ['a.html', 'Send me offers and news'],
      ['a.html', 'Share with third-party partners'],
    ])
  })

  it('exports the word list it matches', () => {
    expect(MARKETING_WORDS).toContain('newsletter')
    expect(MARKETING_WORDS).toContain('third parties')
    expect(MARKETING_WORDS).not.toContain('updates')
    expect(Object.isFrozen(MARKETING_WORDS)).toBe(true)
  })

  it('reads facts from before these checks existed as having none', () => {
    const result = audit({
      pages: [
        page({
          forms: undefined,
          anchors: undefined,
          placeholders: undefined,
          prechecked: undefined,
          origins: undefined,
        }),
      ],
    })
    expect(result.findings).toEqual([])
  })
})

describe('thirdPartyOrigins', () => {
  const at = (html, rel = 'index.html') => ({
    buildTo: `public/${rel}`,
    facts: extractPageFacts(doc(html), rel),
  })

  it('lists the origins that are not the site’s own, per page, with kinds', () => {
    const result = thirdPartyOrigins({
      siteUrl: 'https://site.example',
      pages: [
        at(
          '<link rel="stylesheet" href="https://site.example/css/fonts.css">' +
            '<link rel="preload" as="font" href="https://site.example/f.woff2">' +
            '<link rel="preconnect" href="https://fonts.gstatic.com">' +
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2">' +
            '<img src="/local.png">',
        ),
        at('<p>Nothing fetched</p>', 'about.html'),
        at(
          '<iframe src="https://www.youtube-nocookie.com/embed/x"></iframe>' +
            '<form action="https://formspree.io/f/x"></form>',
          'contact.html',
        ),
      ],
    })
    expect(result).toEqual({
      siteUrl: 'https://site.example',
      pages: [
        {
          page: 'public/contact.html',
          origins: [
            { origin: 'https://formspree.io', kinds: ['form-action'] },
            { origin: 'https://www.youtube-nocookie.com', kinds: ['iframe'] },
          ],
        },
        {
          page: 'public/index.html',
          origins: [
            { origin: 'https://fonts.googleapis.com', kinds: ['stylesheet'] },
            { origin: 'https://fonts.gstatic.com', kinds: ['preconnect'] },
          ],
        },
      ],
      origins: [
        'https://fonts.googleapis.com',
        'https://fonts.gstatic.com',
        'https://formspree.io',
        'https://www.youtube-nocookie.com',
      ],
    })
  })

  it('merges kinds per origin on a page', () => {
    const result = thirdPartyOrigins({
      siteUrl: 'https://site.example',
      pages: [
        at(
          '<link rel="preconnect" href="https://fonts.gstatic.com">' +
            '<link rel="preload" as="font" href="https://fonts.gstatic.com/a.woff2">',
        ),
      ],
    })
    expect(result?.pages[0].origins).toEqual([
      {
        origin: 'https://fonts.gstatic.com',
        kinds: ['preconnect', 'preload:font'],
      },
    ])
  })

  it('treats www and the apex as one host, both ways, and a // URL as https', () => {
    const page = at(
      '<script src="https://www.site.example/a.js"></script>' +
        '<script src="//site.example/b.js"></script>' +
        '<script src="http://site.example:8080/c.js"></script>' +
        '<script src="https://cdn.site.example/d.js"></script>',
    )
    for (const siteUrl of ['https://site.example', 'https://www.site.example/'])
      expect(thirdPartyOrigins({ siteUrl, pages: [page] })?.origins).toEqual([
        // A subdomain is another host.
        'https://cdn.site.example',
      ])
  })

  it('lists every absolute origin, and says so, when siteUrl is unset or local', () => {
    const page = at(
      '<script src="https://site.example/a.js"></script>' +
        '<script src="https://plausible.io/js/script.js"></script>' +
        '<img src="/local.png">',
    )
    for (const siteUrl of [null, '', 'http://localhost:3000', 'not a url']) {
      const result = thirdPartyOrigins({ siteUrl, pages: [page] })
      expect(result?.siteUrl).toBeNull()
      expect(result?.origins).toEqual([
        'https://plausible.io',
        'https://site.example',
      ])
    }
  })

  it('is null when no page wrote HTML facts, and empty when none fetch elsewhere', () => {
    expect(thirdPartyOrigins({ pages: [] })).toBeNull()
    expect(
      thirdPartyOrigins({
        pages: [{ buildTo: 'public/x.json', facts: { html: false } }],
      }),
    ).toBeNull()
    expect(
      thirdPartyOrigins({
        siteUrl: 'https://site.example',
        pages: [at('<img src="/a.png">')],
      }),
    ).toEqual({ siteUrl: 'https://site.example', pages: [], origins: [] })
  })

  it('reads facts from before origins existed as fetching nothing', () => {
    expect(
      thirdPartyOrigins({
        siteUrl: 'https://site.example',
        pages: [
          { buildTo: 'public/a.html', facts: facts({ origins: undefined }) },
        ],
      }),
    ).toEqual({ siteUrl: 'https://site.example', pages: [], origins: [] })
  })
})

// The speed checks (`planning/plans/2026-11-04-kiss-performance.md`,
// "Audit checks"). Each fact is read from a whole document, the way
// `KissPage` hands the written bytes over.
const perf = (head, body) =>
  extractPageFacts(
    `<!doctype html><html><head>${head}</head><body>${body}</body></html>`,
    'a.html',
  )

describe('the speed checks are appended to CHECKS, in order', () => {
  it('has the five, then host-unset, ahead of the image checks', () => {
    expect(CHECKS.slice(-10, -4)).toEqual([
      'img-dimensions-missing',
      'img-first-lazy',
      'fetchpriority-excess',
      'font-preload-excess',
      'script-blocking',
      'host-unset',
    ])
  })
})

describe('speed facts — imgNoSize', () => {
  it('lists an image lacking width or height, by src', () => {
    expect(
      perf(
        '',
        '<img src="/both.png" width="10" height="5">' +
          '<img src="/w.png" width="10"><img src="/h.png" HEIGHT=5>' +
          '<img src="/none.png"><img alt="no src">',
      ).imgNoSize,
    ).toEqual(['/w.png', '/h.png', '/none.png', ''])
  })

  it('takes an inline aspect-ratio as reserving the space, unless it is auto', () => {
    expect(
      perf(
        '',
        '<img src="/r.png" style="width:100%;aspect-ratio:16/9">' +
          '<img src="/spaced.png" style="aspect-ratio : 4 / 3">' +
          '<img src="/auto-ratio.png" style="aspect-ratio:auto 4/3">' +
          '<img src="/auto.png" style="aspect-ratio: auto">',
      ).imgNoSize,
    ).toEqual(['/auto.png'])
  })

  it('never judges an image in a <template> or a script string', () => {
    // kiss's own consent banner logo waits in a template with no size.
    expect(
      perf(
        '',
        '<template><img class="kiss-consent__logo" src="/logo.png" alt=""></template>' +
          '<script>el.innerHTML = \'<img src="/in-script.png">\'</script>' +
          '<!-- <img src="/commented.png"> -->',
      ).imgNoSize,
    ).toEqual([])
  })

  it('judges an <img> in a <picture> or a <noscript> on its own attributes', () => {
    expect(
      perf(
        '',
        '<picture><source srcset="/a.avif" width="10" height="5">' +
          '<img src="/a.jpg" alt=""></picture>' +
          '<noscript><img src="/pixel.gif"></noscript>',
      ).imgNoSize,
    ).toEqual(['/a.jpg', '/pixel.gif'])
  })

  it('never reads width or height inside another attribute’s value', () => {
    expect(
      perf(
        '',
        '<img src="/a.png" alt="width=10 height=5" data-x=\'a > b\'>' +
          '<img data-width="10" data-height="5" src="/b.png">',
      ).imgNoSize,
    ).toEqual(['/a.png', '/b.png'])
  })
})

describe('speed facts — imgFirstLazy', () => {
  it('names an image that is both lazy and high priority, wherever it is', () => {
    expect(
      perf(
        '',
        '<main><h2>x</h2><img src="/a.png"></main>' +
          '<footer><img src="/both.png" loading="lazy" fetchpriority="HIGH"></footer>',
      ).imgFirstLazy,
    ).toBe('/both.png')
  })

  it('names the first image in <main> before its first <h2>, when it is lazy', () => {
    expect(
      perf(
        '<img src="/head.png" loading="lazy">',
        '<header><img src="/logo.png" loading="lazy"></header>' +
          '<main><h1>T</h1><p>x</p><img src="/hero.png" loading="LAZY">' +
          '<img src="/second.png"><h2>More</h2></main>',
      ).imgFirstLazy,
    ).toBe('/hero.png')
  })

  it('is null when the first image in <main> is eager, or comes after its first <h2>', () => {
    expect(
      perf(
        '',
        '<main><img src="/hero.png"><img src="/b.png" loading="lazy"></main>',
      ).imgFirstLazy,
    ).toBeNull()
    expect(
      perf(
        '',
        '<main><h1>T</h1><h2>x</h2><img src="/a.png" loading="lazy"></main>',
      ).imgFirstLazy,
    ).toBeNull()
  })

  it('is null with no <main>, and never reads <main-nav> or a template as one', () => {
    expect(
      perf('', '<img src="/a.png" loading="lazy">').imgFirstLazy,
    ).toBeNull()
    expect(
      perf(
        '',
        '<main-nav><img src="/a.png" loading="lazy"></main-nav>' +
          '<main><template><img src="/t.png" loading="lazy"></template>' +
          '<img src="/eager.png"></main>',
      ).imgFirstLazy,
    ).toBeNull()
  })
})

describe('speed facts — fetchpriorityHigh and fontPreloads', () => {
  it('counts every element with fetchpriority=high', () => {
    expect(
      perf(
        '<link rel="preload" href="/a.css" as="style" fetchpriority="high">' +
          '<script src="/a.js" defer fetchpriority="high"></script>',
        '<img src="/a.png" fetchpriority="High"><img src="/b.png" fetchpriority="low">' +
          '<img src="/c.png" alt="fetchpriority=high">' +
          '<template><img src="/t.png" fetchpriority="high"></template>',
      ).fetchpriorityHigh,
    ).toBe(3)
  })

  it('counts <link rel=preload as=font> only', () => {
    expect(
      perf(
        '<link rel="preload" href="/a.woff2" as="font" crossorigin>' +
          '<link REL="Preload" AS="Font" href="/b.woff2">' +
          '<link rel="preload" href="/c.css" as="style">' +
          '<link rel="prefetch" href="/d.woff2" as="font">' +
          '<link rel="stylesheet" href="/e.css">',
        '<template><link rel="preload" as="font" href="/t.woff2"></template>',
      ).fontPreloads,
    ).toBe(2)
  })
})

describe('speed facts — blockingScripts', () => {
  it('lists a classic <script src> in the head with no defer or async', () => {
    expect(
      perf(
        '<script src="/block.js"></script>' +
          '<script type="text/javascript" src="/typed.js"></script>' +
          '<script src="/d.js" defer></script><script src="/a.js" async></script>' +
          '<script type="module" src="/m.js"></script>' +
          '<script>inline()</script>',
        '<script src="/body.js"></script>',
      ).blockingScripts,
    ).toEqual(['/block.js', '/typed.js'])
  })

  it('never lists a script a browser does not run', () => {
    // kiss's gated scripts are text/plain until consent revives them.
    expect(
      perf(
        '<script type="text/plain" data-kiss-service="gtm" data-src="https://x.example/g.js" src="/gated.js"></script>' +
          '<script type="application/ld+json" src="/ld.json"></script>' +
          '<script type="speculationrules" src="/rules.json"></script>' +
          '<script type="importmap" src="/map.json"></script>',
        '',
      ).blockingScripts,
    ).toEqual([])
  })

  it('never reads defer or async inside another attribute’s value', () => {
    expect(
      perf('<script src="/a.js" data-note="defer async"></script>', '')
        .blockingScripts,
    ).toEqual(['/a.js'])
  })

  it('ends the head at </head> or <body, and judges no page with neither', () => {
    expect(
      extractPageFacts(
        '<html><script src="/early.js"></script><body><script src="/late.js"></script></body></html>',
        'a.html',
      ).blockingScripts,
    ).toEqual(['/early.js'])
    expect(
      extractPageFacts(
        '<html><script src="/where.js"></script></html>',
        'a.html',
      ).blockingScripts,
    ).toEqual([])
  })

  it('never lists a script in a template or a comment', () => {
    expect(
      perf(
        '<template><script src="/t.js"></script></template>' +
          '<!-- <script src="/c.js"></script> -->',
        '',
      ).blockingScripts,
    ).toEqual([])
  })
})

describe('auditBuild — the speed checks', () => {
  it('img-dimensions-missing fires once per image, detail the src', () => {
    const a = page({ imgNoSize: ['/x.png', '/y.png'] })
    expect(
      only(audit({ pages: [a, page()] }), 'img-dimensions-missing'),
    ).toEqual([
      { check: 'img-dimensions-missing', page: a.buildTo, detail: '/x.png' },
      { check: 'img-dimensions-missing', page: a.buildTo, detail: '/y.png' },
    ])
  })

  it('img-first-lazy fires with the src', () => {
    const a = page({ imgFirstLazy: '/hero.png' })
    expect(only(audit({ pages: [a, page()] }), 'img-first-lazy')).toEqual([
      { check: 'img-first-lazy', page: a.buildTo, detail: '/hero.png' },
    ])
  })

  it('fetchpriority-excess and font-preload-excess fire above two, detail the count', () => {
    const two = page({ fetchpriorityHigh: 2, fontPreloads: 2 })
    const three = page({ fetchpriorityHigh: 3, fontPreloads: 5 })
    const result = audit({ pages: [two, three] })
    expect(only(result, 'fetchpriority-excess')).toEqual([
      { check: 'fetchpriority-excess', page: three.buildTo, detail: '3' },
    ])
    expect(only(result, 'font-preload-excess')).toEqual([
      { check: 'font-preload-excess', page: three.buildTo, detail: '5' },
    ])
  })

  it('script-blocking fires once per script, detail the src', () => {
    const a = page({ blockingScripts: ['/a.js', '/b.js'] })
    expect(only(audit({ pages: [a, page()] }), 'script-blocking')).toEqual([
      { check: 'script-blocking', page: a.buildTo, detail: '/a.js' },
      { check: 'script-blocking', page: a.buildTo, detail: '/b.js' },
    ])
  })

  it('reads facts without the speed fields as having nothing to report', () => {
    const old = page({
      imgNoSize: undefined,
      imgFirstLazy: undefined,
      fetchpriorityHigh: undefined,
      fontPreloads: undefined,
      blockingScripts: undefined,
    })
    expect(audit({ pages: [old] }).findings).toEqual([])
  })

  it('finds none of them on a page built the way kiss writes one', () => {
    const facts = extractPageFacts(
      '<!doctype html><html><head><title>T</title>' +
        '<script data-kiss-consent-head>(function(){})()</script>' +
        '<link rel="stylesheet" href="/s.css"></head><body><main><h1>T</h1>' +
        '<img src="/hero.png" width="800" height="400" alt="" fetchpriority="high">' +
        '<h2>More</h2><img src="/b.png" width="1" height="1" alt="" loading="lazy"></main>' +
        '<template><img class="kiss-consent__logo" src="/logo.png" alt=""></template>' +
        '<script type="text/plain" data-kiss-service="gtm" data-src="https://www.googletagmanager.com/gtm.js"></script>' +
        '</body></html>',
      'a.html',
    )
    expect(facts).toMatchObject({
      imgNoSize: [],
      imgFirstLazy: null,
      fetchpriorityHigh: 1,
      fontPreloads: 0,
      blockingScripts: [],
    })
  })
})
