import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import {
  CHECKS,
  auditBuild,
  extractPageFacts,
  thirdPartyOrigins,
} from '../../lib/audit.js'
import { resolveConsent } from '../../lib/consent.js'
import { consentAuditChecks } from '../../lib/consent-audit.js'

// The consent checks are contributed by the consent extension (move 2), so
// every call here hands them to auditBuild, as the audit step does.
const contributions = [consentAuditChecks]

// The consent manager's audit (contract §6): the facts each page carries, the
// gated origins in `thirdParty`, and the seven checks.

const SITE = 'https://site.example'
const doc = (head, body = '') =>
  `<!doctype html><html><head><meta charset="utf-8">${head}<title>T</title></head><body>${body}</body></html>`
const HEAD =
  '<script data-kiss-consent-head>(function(){var x="gtm.js"})()</script>'
const BANNER =
  '<template data-kiss-consent-banner data-kiss-consent-hash="0123456789ab"><div>Cookies</div></template>'
const SETTINGS =
  '<button type="button" data-kiss-consent-action="settings">Cookie settings</button>'
const GATED_GTM =
  '<script type="text/plain" data-kiss-service="gtm" data-kiss-consent="marketing">window.dataLayer=[]</script>' +
  '<script type="text/plain" data-kiss-service="gtm" data-kiss-consent="marketing" data-src="https://www.googletagmanager.com/gtm.js?id=G"></script>'
const EMBED =
  '<div class="kiss-embed" data-kiss-embed="youtube" data-kiss-consent="marketing"><div data-kiss-consent-ui><button data-kiss-consent-action="load">Load</button></div>' +
  '<template data-kiss-embed-frame><iframe src="https://www.youtube-nocookie.com/embed/a" title="A"></iframe></template></div>'

/** @type {string[]} */
const temps = []
afterEach(() => {
  for (const dir of temps.splice(0))
    fs.rmSync(dir, { recursive: true, force: true })
})
function buildDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kiss-audit-consent-'))
  temps.push(dir)
  fs.writeFileSync(path.join(dir, '404.html'), '<html></html>')
  fs.writeFileSync(path.join(dir, 'favicon.ico'), 'i')
  return dir.replace(/\\/g, '/')
}

let n = 0
const at = (html) => {
  n++
  const rel = `p${n}.html`
  return {
    buildTo: `public/${rel}`,
    facts: extractPageFacts(html, rel),
    canonicalElsewhere: false,
    siteUrl: SITE,
  }
}
const consentOf = (input) => resolveConsent(input)
const run = (pages, consent = null) =>
  auditBuild({
    pages,
    buildDir: buildDir(),
    siteUrl: SITE,
    consent,
    contributions,
  })
const only = (result, check) =>
  result.findings
    .filter((f) => f.check === check)
    .map((f) => [f.page, f.detail])

const CONSENT = consentOf({
  services: {
    gtm: { id: 'G' },
    youtube: {},
    jquery: { category: 'necessary', origins: ['https://code.jquery.com'] },
  },
})

describe('the consent checks are appended to CHECKS, in order', () => {
  it('are the eight, in order', () => {
    const first = CHECKS.indexOf('consent-missing')
    expect(CHECKS.slice(first, first + 8)).toEqual([
      'consent-missing',
      'consent-ungated',
      'consent-ads-cmp',
      'consent-objection-third-party',
      'consent-settings-missing',
      'consent-google-advanced',
      'consent-records-missing',
      'consent-history-missing',
    ])
  })
})

describe('consent facts', () => {
  it('reads the head, the banner hash, the settings control and gated markup', () => {
    const facts = extractPageFacts(
      doc(HEAD, BANNER + SETTINGS + GATED_GTM),
      'a.html',
    )
    expect(facts.consent).toEqual({
      head: true,
      banner: '0123456789ab',
      settings: true,
      gated: true,
      record: false,
      signatures: [],
    })
  })

  it('reads nothing on a page with no consent markup', () => {
    expect(extractPageFacts(doc(''), 'a.html').consent).toEqual({
      head: false,
      banner: null,
      settings: false,
      gated: false,
      record: false,
      signatures: [],
    })
  })

  it('records the origin a gated script and an embed frame load from, with their service', () => {
    const facts = extractPageFacts(
      doc(HEAD, BANNER + GATED_GTM + EMBED),
      'a.html',
    )
    expect(facts.origins).toEqual([
      {
        origin: 'https://www.googletagmanager.com',
        kind: 'script',
        service: 'gtm',
        tracker: true,
      },
      {
        origin: 'https://www.youtube-nocookie.com',
        kind: 'iframe',
        service: 'youtube',
        tracker: true,
      },
    ])
  })

  it('reads a script with data-kiss-service as live when its type runs, not as gated', () => {
    // hand-written, so not text/plain: a browser runs it at once
    const facts = extractPageFacts(
      doc(
        HEAD,
        BANNER +
          '<script data-kiss-service="video" src="https://tracker.example/a.js"></script>' +
          '<script data-kiss-service="video">var u="gtm.js"</script>',
      ),
      'a.html',
    )
    expect(facts.origins).toEqual([
      { origin: 'https://tracker.example', kind: 'script' },
    ])
    expect(facts.consent.gated).toBe(false)
    expect(facts.consent.signatures).toEqual(['gtm.js'])
  })

  it('records Google loader and ad signatures in ungated inline scripts only', () => {
    const facts = extractPageFacts(
      doc(
        HEAD,
        '<script>(adsbygoogle=window.adsbygoogle||[]).push({})</script>' +
          '<script>var u="https://www.googletagmanager.com/gtm.js?id="+i</script>' +
          '<script type="text/plain" data-kiss-service="gtm">googletag.cmd.push(1)</script>' +
          '<script type="application/ld+json">{"x":"gtag/js"}</script>' +
          '<ins class="adsbygoogle" data-ad-client="ca-pub-1"></ins>',
      ),
      'a.html',
    )
    expect(facts.consent.signatures).toEqual([
      'adsbygoogle',
      'data-ad-client',
      'gtm.js',
    ])
  })

  it('reads no signature from a script a browser never runs: in a comment or a template', () => {
    const facts = extractPageFacts(
      doc(
        HEAD,
        '<!-- <script>var u="gtm.js"</script> -->' +
          '<template><script>(adsbygoogle=window.adsbygoogle||[]).push({})</script></template>' +
          '<script>var v="gtag/js"</script>',
      ),
      'a.html',
    )
    expect(facts.consent.signatures).toEqual(['gtag/js'])
  })

  it('reads an inline script of any type a browser runs, not only the common ones', () => {
    const facts = extractPageFacts(
      doc(
        HEAD,
        '<script type="application/x-javascript">var u="gtm.js"</script>' +
          '<script language="javascript">var v="gtag/js"</script>',
      ),
      'a.html',
    )
    expect(facts.consent.signatures).toEqual(['gtag/js', 'gtm.js'])
  })
})

describe('thirdParty with gated origins', () => {
  it('lists the services an origin is gated behind, and leaves other entries as they were', () => {
    const result = thirdPartyOrigins({
      siteUrl: SITE,
      pages: [
        at(
          doc(
            HEAD,
            BANNER +
              GATED_GTM +
              EMBED +
              '<img src="https://img.example/a.png" alt="">',
          ),
        ),
      ],
    })
    expect(result?.pages[0].origins).toEqual([
      { origin: 'https://img.example', kinds: ['img'] },
      {
        origin: 'https://www.googletagmanager.com',
        kinds: ['script'],
        services: ['gtm'],
      },
      {
        origin: 'https://www.youtube-nocookie.com',
        kinds: ['iframe'],
        services: ['youtube'],
      },
    ])
  })

  it('keeps gtm and gtag on one origin apart', () => {
    const page = at(
      doc(
        HEAD,
        BANNER +
          GATED_GTM +
          '<script type="text/plain" data-kiss-service="gtag" data-src="https://www.googletagmanager.com/gtag/js?id=G-1"></script>',
      ),
    )
    expect(page.facts.origins.filter((o) => o.kind === 'script')).toEqual([
      {
        origin: 'https://www.googletagmanager.com',
        kind: 'script',
        service: 'gtag',
        tracker: true,
      },
      {
        origin: 'https://www.googletagmanager.com',
        kind: 'script',
        service: 'gtm',
        tracker: true,
      },
    ])
  })
})

describe('consent-missing', () => {
  it('reports a tracker loaded on a site with no consent manager', () => {
    const result = run([
      at(
        doc(
          '<script async src="https://www.googletagmanager.com/gtm.js?id=G"></script>',
        ),
      ),
      at(
        doc(
          '',
          '<iframe src="https://player.vimeo.com/video/1" title="v"></iframe>',
        ),
      ),
      at(
        doc(
          '',
          '<script>var s="https://www.googletagmanager.com/gtm.js"</script>',
        ),
      ),
      at(doc('', '<script src="https://cdn.jsdelivr.net/npm/x"></script>')),
    ])
    expect(only(result, 'consent-missing')).toEqual([
      [`public/p${n - 3}.html`, 'https://www.googletagmanager.com'],
      [`public/p${n - 2}.html`, 'https://player.vimeo.com'],
      [`public/p${n - 1}.html`, 'gtm.js'],
    ])
  })

  it('does not run when the site has a consent manager', () => {
    const result = run([at(doc(HEAD, BANNER + SETTINGS + GATED_GTM))], CONSENT)
    expect(only(result, 'consent-missing')).toEqual([])
  })

  // A tracker entry that names a path (`www.google.com` under `/maps`) is
  // matched against the frame's whole URL, not its origin: an origin has no
  // path, so it never matched, and a raw Google Maps frame went unreported
  // (a1k9training's /contact/, 2026-11-05).
  it('reports a raw Google Maps frame, matched on the path its entry names', () => {
    const result = run([
      at(
        doc(
          '',
          '<iframe src="https://www.google.com/maps/embed?pb=!1m18" title="m"></iframe>',
        ),
      ),
      at(
        doc(
          '',
          '<iframe src="https://www.google.com/maps?q=Llys+Nini&amp;output=embed" title="m"></iframe>',
        ),
      ),
      at(
        doc(
          '',
          '<iframe src="https://www.google.com/recaptcha/api2/anchor?k=x" title="r"></iframe>',
        ),
      ),
      at(
        doc(
          '',
          '<div class="kiss-embed" data-kiss-embed="google-maps"><button data-kiss-consent-action="load">Load</button>' +
            '<template data-kiss-embed-frame><iframe src="https://www.google.com/maps/embed?pb=!1m18" title="m"></iframe></template></div>',
        ),
      ),
    ])
    expect(only(result, 'consent-missing')).toEqual([
      [`public/p${n - 3}.html`, 'https://www.google.com'],
      [`public/p${n - 2}.html`, 'https://www.google.com'],
    ])
  })
})

describe('consent-ungated', () => {
  it('reports a third-party script or iframe no service gates, including a noscript GTM frame', () => {
    const result = run(
      [
        at(
          doc(
            HEAD + '<script src="https://widget.chat.example/sdk.js"></script>',
            BANNER +
              SETTINGS +
              GATED_GTM +
              EMBED +
              '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=G"></iframe></noscript>' +
              '<script src="https://code.jquery.com/jquery.min.js"></script>' +
              '<script src="/js/own.js"></script><script src="https://site.example/js/x.js"></script>' +
              '<img src="https://img.example/a.png" alt="">',
          ),
        ),
      ],
      CONSENT,
    )
    expect(only(result, 'consent-ungated')).toEqual([
      [`public/p${n}.html`, 'https://widget.chat.example'],
      [`public/p${n}.html`, 'https://www.googletagmanager.com'],
    ])
  })

  it('does not run without a consent manager', () => {
    const result = run([
      at(doc('<script src="https://widget.chat.example/sdk.js"></script>')),
    ])
    expect(only(result, 'consent-ungated')).toEqual([])
  })
})

describe('consent-ads-cmp', () => {
  it('reports AdSense and Ad Manager loaders and slots, consent manager or not', () => {
    const pages = [
      at(
        doc(
          '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1"></script>',
        ),
      ),
      at(
        doc(
          '<script src="https://securepubads.g.doubleclick.net/tag/js/gpt.js"></script>',
        ),
      ),
      at(doc('', '<ins class="adsbygoogle" data-ad-client="ca-pub-1"></ins>')),
    ]
    const first = n - 2
    expect(only(run(pages), 'consent-ads-cmp')).toEqual([
      [`public/p${first}.html`, 'https://pagead2.googlesyndication.com'],
      [`public/p${first + 1}.html`, 'https://securepubads.g.doubleclick.net'],
      [`public/p${first + 2}.html`, 'data-ad-client'],
    ])
    expect(only(run(pages, CONSENT), 'consent-ads-cmp')).toHaveLength(3)
  })
})

describe('the site-wide consent checks', () => {
  it('consent-objection-third-party: an objection category loading from someone else', () => {
    const consent = consentOf({
      categories: { statistics: { mode: 'objection' } },
      services: {
        stats: { category: 'statistics', src: 'https://stats.example/s.js' },
        own: { category: 'statistics', src: '/js/own.js' },
        mine: { category: 'statistics', src: 'https://site.example/js/m.js' },
      },
    })
    expect(
      only(
        run([at(doc(HEAD, BANNER + SETTINGS))], consent),
        'consent-objection-third-party',
      ),
    ).toEqual([[null, 'stats https://stats.example']])
  })

  it('consent-settings-missing: a page with the head and no settings control', () => {
    const result = run(
      [at(doc(HEAD, BANNER)), at(doc(HEAD, BANNER + SETTINGS))],
      CONSENT,
    )
    expect(only(result, 'consent-settings-missing')).toEqual([
      [`public/p${n - 1}.html`, null],
    ])
  })

  // The clean room's finding made checkable: the dialog's link lands on
  // `#kiss-consent-history`, and nothing checked a link inside a <template>,
  // so a ui.history page with no {{consentRecord}} passed in silence
  // (measured 2026-11-03).
  it('consent-history-missing: the page ui.history names has no {{consentRecord}}', () => {
    const RECORD =
      '<section class="kiss-consent-record" id="kiss-consent-history" data-kiss-consent-record><h2>Your cookie choices</h2></section>'
    const without = { ...at(doc(HEAD, BANNER + SETTINGS)), id: 'about' }
    const withRecord = {
      ...at(doc(HEAD, BANNER + SETTINGS + RECORD)),
      id: 'privacy',
    }
    const audit = (history) =>
      auditBuild({
        pages: [without, withRecord],
        buildDir: buildDir(),
        siteUrl: SITE,
        consent: consentOf({ services: { gtm: { id: 'G' } }, ui: { history } }),
        contributions,
      })
    expect(only(audit('about'), 'consent-history-missing')).toEqual([
      [without.buildTo, null],
    ])
    expect(only(audit('privacy'), 'consent-history-missing')).toEqual([])
    expect(only(audit(null), 'consent-history-missing')).toEqual([])
    expect(withRecord.facts.consent.record).toBe(true)
    expect(without.facts.consent.record).toBe(false)
  })

  it('consent-settings-missing: not when every service is necessary, since there is nothing to ask', () => {
    // {{consentSettings}} renders nothing then, so no page could satisfy it
    const necessaryOnly = consentOf({
      services: {
        jquery: { category: 'necessary', origins: ['https://code.jquery.com'] },
      },
    })
    expect(
      only(run([at(doc(HEAD, ''))], necessaryOnly), 'consent-settings-missing'),
    ).toEqual([])
  })

  it('consent-google-advanced: advanced Consent Mode', () => {
    const consent = consentOf({
      services: { gtm: { id: 'G' } },
      google: { mode: 'advanced' },
    })
    expect(
      only(
        run([at(doc(HEAD, BANNER + SETTINGS))], consent),
        'consent-google-advanced',
      ),
    ).toEqual([[null, null]])
    expect(
      only(
        run([at(doc(HEAD, BANNER + SETTINGS))], CONSENT),
        'consent-google-advanced',
      ),
    ).toEqual([])
  })

  it('consent-records-missing: a Google marketing tag with no endpoint', () => {
    expect(
      only(
        run([at(doc(HEAD, BANNER + SETTINGS))], CONSENT),
        'consent-records-missing',
      ),
    ).toEqual([[null, 'gtm']])
    const logged = consentOf({
      services: { gtm: { id: 'G' } },
      endpoint: '/log',
    })
    expect(
      only(
        run([at(doc(HEAD, BANNER + SETTINGS))], logged),
        'consent-records-missing',
      ),
    ).toEqual([])
  })

  it('is silenced by audit.ignore like any check', () => {
    const result = auditBuild({
      pages: [at(doc(HEAD, BANNER))],
      buildDir: buildDir(),
      siteUrl: SITE,
      consent: CONSENT,
      ignore: ['consent-settings-missing', 'consent-records-missing'],
      contributions,
    })
    expect(
      result.findings.filter((f) => f.check.startsWith('consent-')),
    ).toEqual([])
  })
})
