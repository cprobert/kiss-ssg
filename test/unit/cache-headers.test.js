import { describe, it, expect } from 'vitest'
import {
  BLOCK_END,
  BLOCK_START,
  IMMUTABLE,
  cacheHeaderRules,
  firebaseLookalikes,
  mergeHeadersFile,
  renderCacheHeadersJson,
  renderFirebaseCacheHeaders,
  renderHeadersBlock,
} from '../../lib/cache-headers.js'

describe('the _headers block', () => {
  const rules = cacheHeaderRules(['/css/site.a1b2c3d4.css'])

  it('is one path per hashed file, its header indented below it, between the markers', () => {
    expect(renderHeadersBlock(rules)).toBe(
      `${BLOCK_START}\n/css/site.a1b2c3d4.css\n  Cache-Control: ${IMMUTABLE}\n${BLOCK_END}\n`,
    )
  })

  it('is the whole file when the site keeps none', () => {
    expect(mergeHeadersFile(null, renderHeadersBlock(rules))).toBe(
      renderHeadersBlock(rules),
    )
  })

  it("keeps every line of the site's own file and appends after it", () => {
    const site = '/*\n  Content-Security-Policy: default-src self\n'
    const merged = mergeHeadersFile(site, renderHeadersBlock(rules))
    expect(merged.startsWith(site)).toBe(true)
    expect(merged.endsWith(renderHeadersBlock(rules))).toBe(true)
  })

  it('replaces a block an earlier build left, rather than repeating it', () => {
    const site = '/*\n  X-Frame-Options: DENY\n'
    const once = mergeHeadersFile(site, renderHeadersBlock(rules))
    const newer = renderHeadersBlock(
      cacheHeaderRules(['/css/site.ffffffff.css']),
    )
    const twice = mergeHeadersFile(once, newer)
    expect(twice.split(BLOCK_START)).toHaveLength(2)
    expect(twice).toContain('/css/site.ffffffff.css')
    expect(twice).not.toContain('/css/site.a1b2c3d4.css')
    expect(twice.startsWith(site)).toBe(true)
  })
})

describe('the Firebase fragment', () => {
  it('is patterns, never paths, with the consent client only when there is one', () => {
    const without = JSON.parse(renderFirebaseCacheHeaders({ consent: false }))
    const withConsent = JSON.parse(
      renderFirebaseCacheHeaders({ consent: true }),
    )
    expect(without.headers).toHaveLength(1)
    expect(withConsent.headers).toHaveLength(2)
    for (const rule of withConsent.headers) {
      expect(rule.regex).toBeTypeOf('string')
      expect(rule.source).toBeUndefined()
      expect(rule.headers).toEqual([{ key: 'Cache-Control', value: IMMUTABLE }])
    }
  })

  it("matches kiss's hash shape and not a near miss", () => {
    const pattern = new RegExp(
      JSON.parse(renderFirebaseCacheHeaders({ consent: false })).headers[0]
        .regex,
    )
    expect(pattern.test('/css/site.a1b2c3d4.css')).toBe(true)
    expect(pattern.test('/site.a1b2c3d4.js')).toBe(true)
    expect(pattern.test('/css/site.css')).toBe(false)
    expect(pattern.test('/css/site.a1b2c3d.css')).toBe(false)
    // `{{image}}`'s variants are hashed by the same shape, in four formats.
    expect(pattern.test('/img/hero-960.a1b2c3d4.avif')).toBe(true)
    expect(pattern.test('/img/hero-960.a1b2c3d4.webp')).toBe(true)
    expect(pattern.test('/img/hero-960.a1b2c3d4.jpg')).toBe(true)
    expect(pattern.test('/img/hero-960.a1b2c3d4.png')).toBe(true)
    expect(pattern.test('/img/photo.a1b2c3d4.gif')).toBe(false)
    expect(pattern.test('/img/hero-960.avif')).toBe(false)
  })

  it('names an unhashed file the pattern would also match', () => {
    expect(
      firebaseLookalikes(
        ['/css/site.a1b2c3d4.css', '/vendor/lib.deadbeef.js', '/index.html'],
        ['/css/site.a1b2c3d4.css'],
      ),
    ).toEqual(['/vendor/lib.deadbeef.js'])
  })
})

describe('renderCacheHeadersJson', () => {
  it('is byte-stable and newline-terminated', () => {
    const rules = cacheHeaderRules(['/a.0000000a.css'])
    expect(renderCacheHeadersJson(rules)).toBe(renderCacheHeadersJson(rules))
    expect(renderCacheHeadersJson(rules).endsWith('\n')).toBe(true)
  })
})
