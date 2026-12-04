// The security headers a static site can send with no upkeep: set once, never
// touched again by a day-to-day edit. Opt-in (`config.securityHeaders: true`),
// because a header changes what a browser allows on a site that already works.
//
// The baseline is deliberately light (planning/plans/2026-11-05-headers.md):
// no Content-Security-Policy, no framing header, no Cross-Origin-Opener-Policy.
// Each of those protects more and costs more — a CSP blocks every widget an
// owner adds later until the policy changes, framing breaks Moodle showing a
// learning package, and COOP can break pop-up payment and sign-in windows — so
// the kiss-security skill leaves them to a site that has a reason. The values
// are OWASP's HTTP Headers Cheat Sheet's, except HSTS, which leaves out
// `includeSubDomains` and `preload`: both are slow to undo, and only safe once
// every subdomain serves HTTPS (planning/specs/2026-10-30-privacy-and-security-research.md, findings
// 1, 2 and 4 of the second pass). `X-XSS-Protection` is never sent.
//
// The headers go wherever the host's cache headers go — the same `_headers`,
// in a block of their own, or a Firebase fragment of their own — and the
// site's own headers win: a header the site's `_headers` already sets, for
// any path, is not written again. Turned off, it warns about what an earlier
// build left (`staleHeaders`), and never deletes it.
//
// Pure functions: which file each host gets is `lib/host-adapters.js`', and
// the writing is `lib/host-writers.js`' (the contract plan's move 3,
// 2026-12-04).

/** The baseline, in the order it is written. */
export const SECURITY_HEADERS = Object.freeze({
  'Strict-Transport-Security': 'max-age=63072000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
})

/** The marker lines around kiss's security block in `_headers`. */
export const SECURITY_BLOCK = Object.freeze({
  start: '# kiss-ssg: security headers (generated, do not edit)',
  end: '# kiss-ssg: end of security headers',
})

/**
 * The header names a `_headers` file sets, for any path, lower-cased. Any
 * path, not only `/*`: a header the site sets on `/private/*` would otherwise
 * be joined by kiss's `/*` value, which the host combines with it and a
 * browser may read last (Codex review, 2026-11-06). kiss's own blocks are left
 * out: they are rewritten on every build.
 *
 * @param {string|null} file the `_headers` text
 * @returns {Set<string>}
 */
export function siteHeaderNames(file) {
  const names = new Set()
  if (!file) return names
  let rule = null
  let inKissBlock = false
  for (const raw of file.split(/\r?\n/)) {
    const line = raw.trimEnd()
    if (line.startsWith('# kiss-ssg:')) {
      inKissBlock = !line.includes('end of')
      continue
    }
    if (inKissBlock || line.trim() === '' || line.trim().startsWith('#'))
      continue
    if (!/^\s/.test(line)) {
      rule = line.trim()
      continue
    }
    const match = /^\s+([^:]+):/.exec(line)
    if (rule && match) names.add(match[1].trim().toLowerCase())
  }
  return names
}

/**
 * The baseline less every header the site's `_headers` already sets.
 *
 * @param {Set<string>} siteNames from `siteHeaderNames`
 * @returns {{ headers: Record<string, string>, skipped: string[] }}
 */
export function securityHeaders(siteNames) {
  /** @type {Record<string, string>} */
  const headers = {}
  const skipped = []
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (siteNames.has(name.toLowerCase())) skipped.push(name)
    else headers[name] = value
  }
  return { headers, skipped }
}

/**
 * kiss's security block for a `_headers` file: one `/*` rule.
 *
 * @param {Record<string, string>} headers
 * @returns {string}
 */
export function renderSecurityBlock(headers) {
  const lines = [SECURITY_BLOCK.start, '/*']
  for (const [key, value] of Object.entries(headers))
    lines.push(`  ${key}: ${value}`)
  lines.push(SECURITY_BLOCK.end)
  return `${lines.join('\n')}\n`
}

/**
 * The Firebase fragment, to merge into `firebase.json`'s `headers` array.
 * Firebase overwrites HSTS on its own `*.web.app` subdomains; only a custom
 * domain serves this value.
 *
 * @param {Record<string, string>} headers
 * @returns {string}
 */
export function renderFirebaseSecurityHeaders(headers) {
  const list = Object.entries(headers).map(([key, value]) => ({ key, value }))
  return `${JSON.stringify({ headers: [{ source: '**', headers: list }] }, null, 2)}\n`
}
