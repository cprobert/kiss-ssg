import { describe, it, expect } from 'vitest'
import {
  resolveCacheHeaderFormats,
  resolveRedirectFormats,
} from '../../lib/host-adapters.js'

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
