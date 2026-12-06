import { describe, it, expect } from 'vitest'
import {
  renderFirebaseRedirects,
  renderHtaccessRedirects,
  renderRedirects,
  renderRedirectsJson,
  renderVercelRedirects,
} from '../../lib/redirects.js'

describe('renderRedirects', () => {
  const rules = [
    { from: '/z', to: '/zed' },
    { from: '/a', to: '/ay' },
    { from: '/m/', to: '/em/' },
  ]

  it('writes one 301 line per rule, sorted, newline-terminated', () => {
    expect(renderRedirects(rules)).toBe(
      '/a /ay 301\n/m/ /em/ 301\n/z /zed 301\n',
    )
  })

  it('is byte-stable whatever order the rules arrive in', () => {
    const shuffled = [rules[2], rules[0], rules[1]]
    expect(renderRedirects(shuffled)).toBe(renderRedirects(rules))
  })

  it('writes nothing at all for no rules', () => {
    expect(renderRedirects([])).toBe('')
  })
})

// `aliases` records a fact about the site — "this page used to answer /old" —
// and that fact is portable. `_redirects` is one vendor's encoding of it.
// Firebase reads a `redirects` array in firebase.json and ignores `_redirects`
// entirely; Vercel reads vercel.json. A site on either used to get a file its
// host never reads, while the report said the redirects were written.
describe('the redirect formats', () => {
  const rules = [
    { from: '/team', to: '/about' },
    { from: '/old', to: '/courses/' },
  ]

  it('renders the host-neutral IR, sorted, with an explicit status', () => {
    expect(JSON.parse(renderRedirectsJson(rules))).toEqual({
      version: 1,
      rules: [
        { from: '/old', to: '/courses/', status: 301 },
        { from: '/team', to: '/about', status: 301 },
      ],
    })
    // Sorted here as well as in `collectAliases`: two identical builds must
    // write identical bytes or a committed file churns in git.
    expect(renderRedirectsJson(rules)).toBe(
      renderRedirectsJson([...rules].reverse()),
    )
    expect(renderRedirectsJson(rules).endsWith('\n')).toBe(true)
  })

  it('renders a Firebase fragment, not a firebase.json', () => {
    // The fragment is the `redirects` array alone. A site's firebase.json
    // holds hosting targets, headers and rewrites — one real site keeps 227
    // redirects in it by hand — and a build step that rewrote that file is a
    // build step that can lose a site's deploy config.
    const payload = JSON.parse(renderFirebaseRedirects(rules))
    expect(Object.keys(payload)).toEqual(['redirects'])
    expect(payload.redirects).toEqual([
      { source: '/old', destination: '/courses/', type: 301 },
      { source: '/team', destination: '/about', type: 301 },
    ])
  })

  it('renders an Apache fragment of Redirect directives, not a .htaccess', () => {
    expect(renderHtaccessRedirects(rules)).toBe(
      ['Redirect 301 /old /courses/', 'Redirect 301 /team /about'].join('\n') +
        '\n',
    )
  })

  it('uses Redirect, not RewriteRule, so a dot in an alias is literal', () => {
    // `RewriteRule`'s left-hand side is a regex: `/news/2024/a.b.html` would
    // match `/news/2024/axbxhtml` too. mod_alias `Redirect` takes a literal
    // path prefix, which is what an alias is.
    expect(renderHtaccessRedirects([{ from: '/a.b.html', to: '/c' }])).toBe(
      'Redirect 301 /a.b.html /c\n',
    )
    expect(renderHtaccessRedirects([])).toBe('')
  })

  it('renders a Vercel fragment, with its permanent flag', () => {
    const payload = JSON.parse(renderVercelRedirects(rules))
    expect(Object.keys(payload)).toEqual(['redirects'])
    expect(payload.redirects).toEqual([
      { source: '/old', destination: '/courses/', permanent: true },
      { source: '/team', destination: '/about', permanent: true },
    ])
  })

  it('escapes a colon in a Vercel source, which path-to-regexp reads as a parameter anywhere', () => {
    // `/wiki/Category:News` is a plain path to Netlify, Firebase and Apache, but
    // Vercel's matcher reads `:News` as a parameter, so the rule would also
    // catch `/wiki/Category:Sports`. `\:` is its literal colon.
    const payload = JSON.parse(
      renderVercelRedirects([{ from: '/wiki/Category:News', to: '/news/' }]),
    )
    expect(payload.redirects[0].source).toBe('/wiki/Category\\:News')
    expect(
      renderRedirects([{ from: '/wiki/Category:News', to: '/news/' }]),
    ).toContain('/wiki/Category:News /news/')
  })
})
