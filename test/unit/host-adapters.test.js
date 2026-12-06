import { describe, it, expect } from 'vitest'
import {
  ADAPTERS,
  CACHE_HEADER_FORMATS,
  CACHE_HEADER_FORMAT_NAMES,
  HOSTS,
  HOST_FORMATS,
  HOST_NO_CACHE_HEADERS,
  REDIRECT_FORMATS,
  SECURITY_HEADER_FORMATS,
  SECURITY_HEADER_NOTICES,
  resolveCacheHeaderFormats,
  resolveRedirectFormats,
} from '../../lib/host-adapters.js'
import {
  renderFirebaseRedirects,
  renderHtaccessRedirects,
  renderRedirects,
  renderVercelRedirects,
} from '../../lib/redirects.js'

// Every table the config, the writers and the audit read, as it was when the
// tables were literals (the contract plan's move 3, slice 3a). Reshaping them
// into one adapter per host must reproduce each value, key order included,
// because a table's key order is the order a config message names them in.
describe('the host tables', () => {
  it('are what the literal tables were', () => {
    expect(HOST_FORMATS).toEqual({
      netlify: { file: '_redirects', render: renderRedirects },
      firebase: {
        file: 'redirects.firebase.json',
        render: renderFirebaseRedirects,
      },
      vercel: { file: 'redirects.vercel.json', render: renderVercelRedirects },
      htaccess: {
        file: 'redirects.htaccess',
        render: renderHtaccessRedirects,
      },
    })
    expect(Object.keys(HOST_FORMATS)).toEqual([
      'netlify',
      'firebase',
      'vercel',
      'htaccess',
    ])
    expect(CACHE_HEADER_FORMATS).toEqual({
      netlify: { file: '_headers', kind: 'headers-file' },
      cloudflare: { file: '_headers', kind: 'headers-file' },
      firebase: { file: 'cache-headers.firebase.json', kind: 'firebase' },
    })
    expect(Object.keys(CACHE_HEADER_FORMATS)).toEqual([
      'netlify',
      'cloudflare',
      'firebase',
    ])
    expect(SECURITY_HEADER_FORMATS).toEqual({
      netlify: { file: '_headers', kind: 'headers-file' },
      cloudflare: { file: '_headers', kind: 'headers-file' },
      firebase: { file: 'security-headers.firebase.json', kind: 'firebase' },
    })
    // The sentence lib/build-finish.js logged literally before the notice
    // became the adapter's (move 3, slice 5c).
    expect(SECURITY_HEADER_NOTICES).toEqual({
      firebase:
        'security headers: merge security-headers.firebase.json into firebase.json. Firebase replaces HSTS on *.web.app; only a custom domain serves it',
    })
    expect(HOSTS).toEqual({
      netlify: { redirects: 'netlify', cacheHeaders: 'netlify' },
      cloudflare: { redirects: 'netlify', cacheHeaders: 'cloudflare' },
      firebase: { redirects: 'firebase', cacheHeaders: 'firebase' },
      vercel: { redirects: 'vercel', cacheHeaders: null },
      'github-pages': { redirects: 'none', cacheHeaders: 'none' },
    })
    expect(Object.keys(HOSTS)).toEqual([
      'netlify',
      'cloudflare',
      'firebase',
      'vercel',
      'github-pages',
    ])
    expect([...HOST_NO_CACHE_HEADERS]).toEqual(['vercel'])
    expect(REDIRECT_FORMATS).toEqual([
      'netlify',
      'firebase',
      'vercel',
      'htaccess',
      'none',
    ])
    expect(CACHE_HEADER_FORMAT_NAMES).toEqual([
      'netlify',
      'cloudflare',
      'firebase',
      'none',
    ])
  })

  // Nothing checks an adapter when the module loads, so these are its checks:
  // a host that leaves a concern out would put `undefined` in `HOSTS`, and a
  // format of its own with no file would write a file named `undefined`.
  it('come from adapters that each say everything a table needs', () => {
    const KINDS = ['headers-file', 'firebase']
    for (const [name, adapter] of Object.entries(ADAPTERS)) {
      if (adapter.host)
        for (const concern of ['redirects', 'cacheHeaders', 'securityHeaders'])
          expect(adapter[concern], `${name}.${concern}`).not.toBeUndefined()
      for (const concern of ['redirects', 'cacheHeaders']) {
        const cell = adapter[concern]
        if (typeof cell !== 'object' || cell === null) continue
        const where = `${name}.${concern}`
        // A file of its own exactly when the format is its own name; a
        // reused format names an adapter that has one.
        expect('file' in cell, where).toBe(cell.format === name)
        if ('file' in cell) {
          expect(cell.file, where).toMatch(/^[^/\\]+$/)
          if (concern === 'redirects')
            expect(typeof cell.render, where).toBe('function')
          else expect(KINDS, where).toContain(cell.kind)
        } else
          expect('file' in ADAPTERS[cell.format][concern], where).toBe(true)
      }
      const security = adapter.securityHeaders
      if (typeof security === 'object' && security !== null) {
        expect(security.file, name).toMatch(/^[^/\\]+$/)
        expect(KINDS, name).toContain(security.kind)
        if ('notice' in security)
          expect(security.notice, name).toMatch(/^security headers: /)
      }
    }
  })

  it('are frozen', () => {
    for (const table of [
      HOST_FORMATS,
      CACHE_HEADER_FORMATS,
      SECURITY_HEADER_FORMATS,
      SECURITY_HEADER_NOTICES,
      HOSTS,
      REDIRECT_FORMATS,
      CACHE_HEADER_FORMAT_NAMES,
    ])
      expect(Object.isFrozen(table)).toBe(true)
  })
})

describe('resolveRedirectFormats', () => {
  it('treats an unset format as no host encoding at all', () => {
    // The IR is the baseline. kiss does not guess where a site is deployed,
    // so the default emits `redirects.json` and nothing else.
    expect(resolveRedirectFormats(undefined)).toEqual([])
    expect(resolveRedirectFormats(null)).toEqual([])
  })

  it("treats 'none' as a readable spelling of the empty list", () => {
    expect(resolveRedirectFormats('none')).toEqual([])
    expect(resolveRedirectFormats(['netlify', 'none'])).toEqual(['netlify'])
  })

  it('takes a bare string or a list, the way aliases does', () => {
    expect(resolveRedirectFormats('netlify')).toEqual(['netlify'])
    expect(resolveRedirectFormats(['netlify', 'firebase'])).toEqual([
      'netlify',
      'firebase',
    ])
  })

  it('keeps the order given and collapses duplicates', () => {
    // Two entries naming one format would render the same file twice and the
    // second write would be the one on disk.
    expect(resolveRedirectFormats(['firebase', 'netlify', 'firebase'])).toEqual(
      ['firebase', 'netlify'],
    )
  })

  it('carries writer functions through, deduped by reference', () => {
    const a = () => []
    const b = () => []
    expect(resolveRedirectFormats([a, a, b])).toEqual([a, b])
    expect(resolveRedirectFormats(a)).toEqual([a])
  })
})

describe('resolveCacheHeaderFormats', () => {
  it("drops 'none' and writes _headers once for netlify and cloudflare together", () => {
    expect(resolveCacheHeaderFormats(null)).toEqual([])
    expect(resolveCacheHeaderFormats('none')).toEqual([])
    expect(resolveCacheHeaderFormats(['netlify', 'cloudflare'])).toEqual([
      'netlify',
    ])
    expect(resolveCacheHeaderFormats(['firebase', 'netlify'])).toEqual([
      'firebase',
      'netlify',
    ])
  })
})
