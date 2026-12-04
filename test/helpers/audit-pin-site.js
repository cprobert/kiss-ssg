// The audit pin's site: the consent fixture, plus a page that loads a tracker
// ungated and links a third-party origin, so the consent checks, the
// non-consent checks and the `thirdParty` section all have something to say.
// Shared by `test/integration/audit-pin.test.js` and the probe that recorded
// its expected reports, so both build the same site.
import { CONSENT_CONFIG, CONSENT_FILES, consentPage } from './consent-site.js'

export const AUDIT_PIN_FILES = {
  ...CONSENT_FILES,
  'src/pages/blog.hbs': consentPage(
    [
      '<h1>Blog</h1>',
      '<script src="https://www.googletagmanager.com/gtag/js?id=G-TEST" async></script>',
      '<img src="https://images.example.org/cat.jpg">',
      '<a href="#nowhere">Jump</a>',
    ].join(''),
    'Blog',
  ),
}

export const AUDIT_PIN_CONFIG = {
  siteUrl: 'https://site.example',
  consent: CONSENT_CONFIG,
}

/**
 * The three report sections the pin compares, from a built Kiss, with the
 * build folder written as `<build>` so the pin holds wherever it runs.
 *
 * @param {{ report(): any }} kiss
 * @param {string} build the site's build folder
 */
export const pinnedSections = (kiss, build) => {
  const report = kiss.report()
  const text = JSON.stringify({
    audit: report.audit,
    thirdParty: report.thirdParty,
    consent: report.consent,
  })
  return JSON.parse(text.split(build.replace(/\\/g, '/')).join('<build>'))
}
