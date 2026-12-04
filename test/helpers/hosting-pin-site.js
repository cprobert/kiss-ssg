// The hosting pin's sites and scenarios: one build per host adapter, plus a
// list of two hosts, 'none', a custom writer for each concern, the unset
// warning, security headers on three hosts and without a host, and consent's
// client under Firebase. Shared by `test/integration/hosting-pin.test.js` and
// the probe that recorded its expected files, reports and log lines, so both
// build the same sites (the contract plan's move 3, 2026-12-04).
import fs from 'node:fs'
import path from 'node:path'
import { silentLogger } from '../../lib/logger.js'
import { CONSENT_CONFIG, CONSENT_FILES } from './consent-site.js'

// A hashed stylesheet and an image, so the cache-header writers have rules;
// a site's own `_headers`, so the merge is exercised; and an aliased page, so
// the redirect writers have rules.
const CSP = '/*\n  Content-Security-Policy: default-src self\n'
export const HOSTING_PIN_FILES = {
  'src/pages/index.hbs':
    '<link rel="stylesheet" href="/{{asset "css/site.css"}}"><h1>Home</h1>',
  'src/pages/about.hbs': '<h1>About</h1>',
  'src/assets/css/site.scss': 'body { color: red }',
  'src/assets/_headers': CSP,
}

const BASE = { siteUrl: 'https://site.example', assets: { hash: true } }

// A writer function per concern: what a site with a host kiss does not know
// writes. Both are named so the recorded report says the same thing twice.
const redirectWriter = (rules) => ({
  file: 'custom-redirects.txt',
  contents: rules.map((rule) => `${rule.from} -> ${rule.to}`).join('\n'),
})
const cacheWriter = (rules) => ({
  file: 'custom-cache.json',
  contents: JSON.stringify(rules),
})

/**
 * `files` adds to or replaces the site's files; `before` is a first build into
 * the same folder, whose log is not recorded, so the second can find what it
 * left.
 *
 * @typedef {{ config: object, consent?: boolean, files?: Record<string, string>, before?: object }} HostingScenario
 */

/** @type {Record<string, HostingScenario>} */
export const HOSTING_SCENARIOS = {
  netlify: { config: { host: 'netlify' } },
  cloudflare: { config: { host: 'cloudflare' } },
  firebase: { config: { host: 'firebase' } },
  vercel: { config: { host: 'vercel' } },
  'github-pages': { config: { host: 'github-pages' } },
  htaccess: { config: { redirects: { format: 'htaccess' } } },
  'netlify+firebase': { config: { host: ['netlify', 'firebase'] } },
  none: {
    config: { redirects: { format: 'none' }, cacheHeaders: { format: 'none' } },
  },
  writers: {
    config: {
      redirects: { format: [redirectWriter, 'netlify'] },
      cacheHeaders: { format: cacheWriter },
    },
  },
  unset: { config: {} },
  'security netlify': { config: { host: 'netlify', securityHeaders: true } },
  'security firebase': { config: { host: 'firebase', securityHeaders: true } },
  'security vercel': { config: { host: 'vercel', securityHeaders: true } },
  'security without host': {
    config: { cacheHeaders: { format: 'netlify' }, securityHeaders: true },
  },
  'consent firebase': {
    config: { host: 'firebase', consent: CONSENT_CONFIG },
    consent: true,
  },
  // An unhashed image whose name looks hashed: Firebase's pattern would cache
  // it for a year, and the build says so.
  'firebase lookalike': {
    config: { host: 'firebase' },
    files: { 'src/assets/img/photo.0123abcd.png': 'png' },
  },
  // A header the site's own `_headers` already sets is left to the site.
  'security the site sets': {
    config: { host: 'netlify', securityHeaders: true },
    files: { 'src/assets/_headers': '/*\n  X-Content-Type-Options: nosniff\n' },
  },
  // The three security-header paths the per-host adapters re-express: a
  // second `_headers` host, a host that cannot set headers (silent, not
  // uncovered), and two hosts that share `_headers` (written once).
  'security cloudflare': {
    config: { host: 'cloudflare', securityHeaders: true },
  },
  'security github-pages': {
    config: { host: 'github-pages', securityHeaders: true },
  },
  'security netlify+cloudflare': {
    config: { host: ['netlify', 'cloudflare'], securityHeaders: true },
  },
  // Firebase's files, then a Netlify build into the same folder under
  // `cleanBuild: false`: the stale-file warnings.
  stale: {
    before: { host: 'firebase', securityHeaders: true },
    config: { host: 'netlify', securityHeaders: true, cleanBuild: false },
  },
}

/**
 * The scenario's files: the hosting site, plus the consent site's pages for
 * the consent scenario.
 *
 * @param {HostingScenario} scenario
 */
export const scenarioFiles = (scenario) => ({
  ...(scenario.consent
    ? {
        ...CONSENT_FILES,
        ...HOSTING_PIN_FILES,
        'src/pages/index.hbs': CONSENT_FILES['src/pages/index.hbs'],
      }
    : HOSTING_PIN_FILES),
  ...scenario.files,
})

/**
 * Builds one scenario with a given Kiss and site, and returns what a site sees
 * of hosting: every host file, byte for byte; the `redirects` and
 * `cacheHeaders` report sections; and every log line above debug.
 *
 * @param {*} Kiss
 * @param {{ folders: object, build: string, root: string }} site
 * @param {HostingScenario} scenario
 */
export async function buildScenario(Kiss, site, scenario) {
  const build = async (config, logger) => {
    const kiss = new Kiss({ folders: site.folders, ...BASE, ...config, logger })
    kiss.page({ view: 'index.hbs' })
    kiss.page({ view: 'about.hbs', aliases: ['/about-us/', '/team'] })
    if (scenario.consent) {
      kiss.page({ view: 'cookies.hbs' })
      kiss.page({ view: 'privacy.hbs' })
    }
    kiss.generate()
    await kiss.complete()
    const report = kiss.report()
    await kiss.close()
    return report
  }
  if (scenario.before) await build(scenario.before, silentLogger)
  const log = []
  const logger = Object.fromEntries(
    Object.keys(silentLogger).map((level) => [
      level,
      level === 'debug'
        ? () => {}
        : (...args) => log.push(`${level}: ${args.join(' ')}`),
    ]),
  )
  const report = await build(scenario.config, logger)
  return normalise(
    {
      files: hostFiles(site.build),
      redirects: report.redirects,
      cacheHeaders: report.cacheHeaders,
      log: log.filter((line) => HOSTING_LINE.test(line)),
    },
    site,
  )
}

// The log lines hosting writes or causes: the files it reports, its warnings
// and notices, and the audit's `host-unset`. Lines about pages, assets and the
// other audit checks are left out, so the pin moves only when hosting does.
const HOSTING_LINE =
  /redirect|cache|header|host|alias|security|firebase|vercel/i

// Every file in the build folder that is not a page, a stylesheet, a script,
// an image or the page's Markdown copy: what the host writers wrote.
const PAGE_OR_ASSET = /\.(html|md|css|js|png|xml)$/

/** @param {string} build */
function hostFiles(build) {
  const out = {}
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (!PAGE_OR_ASSET.test(entry.name))
        out[path.relative(build, full).replace(/\\/g, '/')] = fs.readFileSync(
          full,
          'utf8',
        )
    }
  }
  walk(build)
  return Object.fromEntries(
    Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)),
  )
}

// The eight public renderers, each run over one fixed input: the encodings a
// custom writer builds on (`Kiss.renderRedirects` and the named exports).
export const RENDERERS = [
  'renderRedirects',
  'renderRedirectsJson',
  'renderFirebaseRedirects',
  'renderVercelRedirects',
  'renderHtaccessRedirects',
  'renderCacheHeadersJson',
  'renderHeadersBlock',
  'renderFirebaseCacheHeaders',
]
const REDIRECT_RULES = [
  { from: '/team', to: '/about' },
  { from: '/about-us/', to: '/about' },
  { from: '/old/post', to: '/blog/post' },
]
const CACHE_RULES = [
  {
    path: '/css/site.0123abcd.css',
    headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
  },
]

/**
 * Each renderer's output over the fixed input; Firebase's cache headers with
 * consent's client and without.
 *
 * @param {Record<string, Function>} renderers by name
 */
export const rendered = (renderers) => ({
  renderRedirects: renderers.renderRedirects(REDIRECT_RULES),
  renderRedirectsJson: renderers.renderRedirectsJson(REDIRECT_RULES),
  renderFirebaseRedirects: renderers.renderFirebaseRedirects(REDIRECT_RULES),
  renderVercelRedirects: renderers.renderVercelRedirects(REDIRECT_RULES),
  renderHtaccessRedirects: renderers.renderHtaccessRedirects(REDIRECT_RULES),
  renderCacheHeadersJson: renderers.renderCacheHeadersJson(CACHE_RULES),
  renderHeadersBlock: renderers.renderHeadersBlock(CACHE_RULES),
  'renderFirebaseCacheHeaders consent': renderers.renderFirebaseCacheHeaders({
    consent: true,
  }),
  'renderFirebaseCacheHeaders no consent': renderers.renderFirebaseCacheHeaders(
    { consent: false },
  ),
})

// The types a site can name about hosting, by the declaration file that holds
// each today. Move 3 keeps every one's emitted text, and its home
// (the operator's choices B1 and the second critique's blocker, 2026-12-04).
export const SITE_FACING_TYPES = {
  'config.d.ts': [
    'KissRedirects',
    'KissCacheHeaders',
    'CacheHeaderFormat',
    'CacheHeaderWriter',
    'KissHost',
    'RedirectFormat',
    'RedirectWriter',
  ],
  'redirects.d.ts': [
    'RedirectRule',
    'renderRedirects',
    'renderRedirectsJson',
    'renderFirebaseRedirects',
    'renderVercelRedirects',
    'renderHtaccessRedirects',
  ],
  'cache-headers.d.ts': [
    'CacheHeaderRule',
    'renderCacheHeadersJson',
    'renderHeadersBlock',
    'renderFirebaseCacheHeaders',
  ],
  'build-report.d.ts': ['BuildRedirects', 'BuildCacheHeaders'],
}

/**
 * One declaration's text from a `.d.ts`: from its `export type <name>` or
 * `export function <name>` line up to the next top-level JSDoc, export or
 * import. `null` when the file does not declare it.
 *
 * @param {string} text the declaration file
 * @param {string} name
 * @returns {string|null}
 */
export function declarationText(text, name) {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((line) =>
    new RegExp(`^export (type|function) ${name}\\b`).test(line),
  )
  if (start === -1) return null
  let end = start + 1
  while (
    end < lines.length &&
    !/^(\/\*\*|export |import |declare )/.test(lines[end])
  )
    end++
  return lines.slice(start, end).join('\n').trimEnd()
}

/**
 * Every site-facing hosting type's text, read from a `types/` folder.
 *
 * @param {string} typesDir
 */
export const siteFacingTypes = (typesDir) =>
  Object.fromEntries(
    Object.entries(SITE_FACING_TYPES).flatMap(([file, names]) => {
      const text = fs.readFileSync(path.join(typesDir, file), 'utf8')
      return names.map((name) => [
        `${file} ${name}`,
        declarationText(text, name),
      ])
    }),
  )

// The build folder and the site root written as `<build>` and `<root>`, so the
// pin holds wherever it runs. The consent client's content hash is written as
// `<hash>`: its text is consent's, which hosting does not touch, and it hashed
// differently under Vitest than under plain Node when recorded. The Firebase
// rule's pattern (`kiss-consent\\.[0-9a-f]{10}`) is not a name, so it stays.
function normalise(value, site) {
  const text = JSON.stringify(value)
    .split(site.build.replace(/\\/g, '/'))
    .join('<build>')
    .split(site.root.replace(/\\/g, '/'))
    .join('<root>')
    .replace(/kiss-consent\.[0-9a-f]{10}\.js/g, 'kiss-consent.<hash>.js')
  return JSON.parse(text)
}
