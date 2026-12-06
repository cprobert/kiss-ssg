import { describe, expect, it } from 'vitest'
import {
  SECURITY_HEADERS,
  SECURITY_BLOCK,
  siteHeaderNames,
  securityHeaders,
  renderSecurityBlock,
  renderFirebaseSecurityHeaders,
} from '../../lib/security-headers.js'
import {
  mergeHeadersFile,
  renderHeadersBlock,
  BLOCK_START,
} from '../../lib/cache-headers.js'

describe('the baseline', () => {
  it('is the light, set-and-forget set, with no X-XSS-Protection and no preload', () => {
    expect(Object.keys(SECURITY_HEADERS)).toEqual([
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ])
    // includeSubDomains and preload only once every subdomain serves HTTPS
    // (research, second pass, finding 2): the site adds them, kiss does not.
    expect(SECURITY_HEADERS['Strict-Transport-Security']).toBe(
      'max-age=63072000',
    )
    const names = Object.keys(SECURITY_HEADERS).map((n) => n.toLowerCase())
    for (const costly of [
      'x-xss-protection',
      'content-security-policy',
      'x-frame-options',
      'cross-origin-opener-policy',
    ])
      expect(names).not.toContain(costly)
  })
})

describe('the site’s own headers win', () => {
  const site = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  referrer-policy: no-referrer',
    '/admin/*',
    '  Permissions-Policy: camera=()',
    BLOCK_START,
    '/*',
    '  Strict-Transport-Security: max-age=1',
    '# kiss-ssg: end of cache headers',
    '',
  ].join('\n')

  // Codex review, 2026-11-06: a header the site sets on a narrower path
  // (`/admin/*`) counts too, or kiss's `/*` value would join and override it.
  it('reads every path the site sets, case-insensitively, outside kiss’s blocks', () => {
    expect([...siteHeaderNames(site)].sort()).toEqual([
      'permissions-policy',
      'referrer-policy',
      'x-content-type-options',
    ])
  })

  it('leaves a header the site sets to the site, and names it', () => {
    const { headers, skipped } = securityHeaders(siteHeaderNames(site))
    expect(skipped).toEqual([
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ])
    expect(Object.keys(headers)).toEqual(['Strict-Transport-Security'])
  })
})

describe('encodings', () => {
  it('a `_headers` block is one `/*` rule between its own markers', () => {
    expect(renderSecurityBlock({ 'X-Content-Type-Options': 'nosniff' })).toBe(
      `${SECURITY_BLOCK.start}\n/*\n  X-Content-Type-Options: nosniff\n${SECURITY_BLOCK.end}\n`,
    )
  })

  it('the security block sits beside the cache block, and replaces only itself', () => {
    const cache = renderHeadersBlock([
      { path: '/a.12345678.css', headers: { 'Cache-Control': 'x' } },
    ])
    const once = mergeHeadersFile(
      cache,
      renderSecurityBlock({ A: '1' }),
      SECURITY_BLOCK,
    )
    const twice = mergeHeadersFile(
      once,
      renderSecurityBlock({ A: '2' }),
      SECURITY_BLOCK,
    )
    expect(twice).toContain(BLOCK_START)
    expect(twice).toContain('  A: 2')
    expect(twice).not.toContain('  A: 1')
    expect(twice.split(SECURITY_BLOCK.start).length).toBe(2)
  })

  it('the Firebase fragment is one `**` source of key/value pairs', () => {
    expect(JSON.parse(renderFirebaseSecurityHeaders({ A: '1' }))).toEqual({
      headers: [{ source: '**', headers: [{ key: 'A', value: '1' }] }],
    })
  })
})
