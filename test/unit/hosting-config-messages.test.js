import { describe, it, expect } from 'vitest'
import { resolveConfig } from '../../lib/config.js'

// Every sentence the four hosting keys (`host`, `redirects`, `cacheHeaders`,
// `securityHeaders`) refuse a value with, word for word; which key wins when
// two are bad at once; and the formats `host` implies. Moving the keys into
// the hosting extension (the contract plan's move 3, 2026-12-04) must leave
// each one exactly as it is. Recorded from the code before the move.
const thrown = (config) => {
  try {
    resolveConfig(config)
  } catch (err) {
    return err.message
  }
  return null
}

const HOST =
  "config.host must be one of 'netlify', 'cloudflare', 'firebase', 'vercel', 'github-pages', or an array of those"
const REDIRECTS =
  "config.redirects.format must be one of 'netlify', 'firebase', 'vercel', 'htaccess', 'none', a writer function, or an array of those"
const CACHE =
  "config.cacheHeaders.format must be one of 'netlify', 'cloudflare', 'firebase', 'none', a writer function, or an array of those"
const CLEAN_BUILD =
  "config.cleanBuild must be true, false or 'atomic' (received 1)"

const CASES = [
  [{ host: 'netlfy' }, `${HOST} (received "netlfy")`],
  [{ host: 3 }, `${HOST} (received 3)`],
  [{ host: ['netlify', 'nope'] }, `${HOST} (received "nope")`],
  // A redirects format, not a host.
  [{ host: 'htaccess' }, `${HOST} (received "htaccess")`],
  [{ redirects: { format: 'firbase' } }, `${REDIRECTS} (received "firbase")`],
  [{ redirects: { format: ['netlify', 7] } }, `${REDIRECTS} (received 7)`],
  // A host and a cache-header format, not a redirects format.
  [
    { redirects: { format: 'cloudflare' } },
    `${REDIRECTS} (received "cloudflare")`,
  ],
  [{ cacheHeaders: { format: 'vercel' } }, `${CACHE} (received "vercel")`],
  [
    { cacheHeaders: { format: ['netlify', 'htaccess'] } },
    `${CACHE} (received "htaccess")`,
  ],
  [
    { securityHeaders: 'yes' },
    'config.securityHeaders must be true or false (received "yes")',
  ],
  [
    { securityHeaders: 1 },
    'config.securityHeaders must be true or false (received 1)',
  ],
]

describe('the hosting keys refuse a value', () => {
  it.each(CASES)('%j, word for word', (config, message) => {
    expect(thrown(config)).toBe(message)
  })
})

// `host` throws where the config literal is built; the format and security
// asserts throw later, after `cleanBuild`. The second critique's minor: the
// order holds only if the moved resolvers run where the asserts run today.
describe('with two bad keys, the same one is named', () => {
  it.each([
    [{ host: 'x', cleanBuild: 1 }, `${HOST} (received "x")`],
    [{ redirects: { format: 'x' }, cleanBuild: 1 }, CLEAN_BUILD],
    [{ securityHeaders: 'z', cleanBuild: 1 }, CLEAN_BUILD],
    [{ host: 'x', redirects: { format: 'y' } }, `${HOST} (received "x")`],
    [
      { redirects: { format: 'x' }, cacheHeaders: { format: 'y' } },
      `${REDIRECTS} (received "x")`,
    ],
    [
      { cacheHeaders: { format: 'y' }, securityHeaders: 'z' },
      `${CACHE} (received "y")`,
    ],
  ])('%j', (config, message) => {
    expect(thrown(config)).toBe(message)
  })
})

const hosting = (config) => {
  const resolved = resolveConfig(config)
  return {
    host: resolved.host,
    redirects: resolved.redirects.format,
    cacheHeaders: resolved.cacheHeaders.format,
    securityHeaders: resolved.securityHeaders,
  }
}

describe('host implies the formats a site left unset', () => {
  it.each([
    [{}, { host: null, redirects: null, cacheHeaders: null }],
    [{ host: null }, { host: null, redirects: null, cacheHeaders: null }],
    [
      { host: 'netlify' },
      { host: ['netlify'], redirects: ['netlify'], cacheHeaders: ['netlify'] },
    ],
    [
      { host: 'cloudflare' },
      {
        host: ['cloudflare'],
        redirects: ['netlify'],
        cacheHeaders: ['cloudflare'],
      },
    ],
    [
      { host: 'firebase' },
      {
        host: ['firebase'],
        redirects: ['firebase'],
        cacheHeaders: ['firebase'],
      },
    ],
    [
      { host: 'vercel' },
      { host: ['vercel'], redirects: ['vercel'], cacheHeaders: [] },
    ],
    [
      { host: 'github-pages' },
      { host: ['github-pages'], redirects: ['none'], cacheHeaders: ['none'] },
    ],
    // A repeated host is kept once; formats follow the hosts' order.
    [
      { host: ['netlify', 'firebase', 'netlify'] },
      {
        host: ['netlify', 'firebase'],
        redirects: ['netlify', 'firebase'],
        cacheHeaders: ['netlify', 'firebase'],
      },
    ],
    [
      { host: ['vercel', 'cloudflare'] },
      {
        host: ['vercel', 'cloudflare'],
        redirects: ['vercel', 'netlify'],
        cacheHeaders: ['cloudflare'],
      },
    ],
    // A format the site set wins, as it was written.
    [
      { host: 'netlify', redirects: { format: 'none' } },
      { host: ['netlify'], redirects: 'none', cacheHeaders: ['netlify'] },
    ],
    [
      { host: 'firebase', cacheHeaders: { format: 'netlify' } },
      { host: ['firebase'], redirects: ['firebase'], cacheHeaders: 'netlify' },
    ],
    [
      { redirects: { format: 'htaccess' } },
      { host: null, redirects: 'htaccess', cacheHeaders: null },
    ],
  ])('%j', (config, expected) => {
    expect(hosting(config)).toEqual({ ...expected, securityHeaders: false })
  })
})
