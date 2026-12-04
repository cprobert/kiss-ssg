/**
 * What kiss knows about third-party scripts on the web, shared by the consent
 * manager and the launch-readiness audit, which neither owns: how a browser
 * runs a `<script>`, which hosts store or track, what marks a page as serving
 * Google's publisher ads, and whether a URL is on a list of hosts. Moved out
 * of `lib/consent.js` (the contract plan's move 2, 2026-12-04) so the audit
 * imports no consent module; `lib/consent.js` re-exports all four, so its
 * callers are unchanged.
 *
 * A leaf: it imports nothing.
 */

/**
 * Hosts whose scripts or frames store or track, for the `consent-missing`
 * finding on a site with no consent manager. A `*.` host matches any
 * subdomain; a `path` must prefix the URL's path.
 *
 * @type {readonly { host: string, path?: string }[]}
 */
export const TRACKER_ORIGINS = Object.freeze([
  { host: 'www.googletagmanager.com' },
  { host: 'www.google-analytics.com' },
  { host: 'region1.google-analytics.com' },
  { host: '*.doubleclick.net' },
  { host: 'connect.facebook.net' },
  { host: 'www.clarity.ms' },
  { host: 'bat.bing.com' },
  { host: 'static.hotjar.com' },
  { host: 'snap.licdn.com' },
  { host: 'www.redditstatic.com' },
  { host: 'www.youtube.com' },
  { host: 'www.youtube-nocookie.com' },
  { host: 'player.vimeo.com' },
  { host: 'w.soundcloud.com' },
  { host: 'www.google.com', path: '/maps' },
  { host: 'maps.google.com' },
  { host: 'widget.superchat.de' },
])

/**
 * What marks a page as serving Google's publisher ads, which need a
 * Google-certified CMP (research §3): a loader host, an inline call, or an
 * ad slot.
 */
export const ADS_CMP_SIGNATURES = Object.freeze({
  hosts: Object.freeze([
    { host: 'pagead2.googlesyndication.com', path: '/pagead/js' },
    { host: 'securepubads.g.doubleclick.net' },
  ]),
  inline: Object.freeze(['adsbygoogle', 'googletag.cmd']),
  attribute: 'data-ad-client',
})

/** The JavaScript MIME type essences a browser runs as a classic script. */
const JS_TYPES = new Set([
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
])

/**
 * How a browser runs a `<script>` with these `type` and `language` attribute
 * values (`undefined`/`null` for an absent one): as a classic script, as a
 * module, or not at all (a data block such as `application/ld+json`, a gated
 * `text/plain`). The one answer for the gate, the wiring check and the audit,
 * so none of them lets through a type the others would catch.
 *
 * The HTML spec's rule, as Chromium 156 applies it (measured 2026-11-03,
 * `AIKB/upstream.md`): an empty type, or no type and no or an empty
 * `language`, is classic; otherwise the type (or `text/` + the language) is
 * stripped of ASCII whitespace and matched without case against the
 * JavaScript MIME types. `module` is matched without case but not stripped.
 *
 * @param {string|null|undefined} type
 * @param {string|null|undefined} [language]
 * @returns {'classic'|'module'|null}
 */
export function scriptKind(type, language) {
  let string
  if (type === undefined || type === null) {
    if (language === undefined || language === null || language === '')
      return 'classic'
    string = `text/${language}`
  } else if (type === '') return 'classic'
  else string = type
  if (string.toLowerCase() === 'module') return 'module'
  const stripped = string.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
  return JS_TYPES.has(stripped.toLowerCase()) ? 'classic' : null
}

/**
 * Whether a URL is on one of `list`'s hosts (and under its path, when it has one).
 *
 * @param {string} url an absolute URL or a bare origin
 * @param {readonly { host: string, path?: string }[]} list
 * @returns {boolean}
 */
export function matchesHost(url, list) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  return list.some((entry) => {
    const hostOk = entry.host.startsWith('*.')
      ? host.endsWith(entry.host.slice(1))
      : host === entry.host
    return hostOk && (!entry.path || parsed.pathname.startsWith(entry.path))
  })
}
