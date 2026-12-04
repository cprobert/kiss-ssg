/**
 * The consent manager's eight audit checks, contributed to the launch-readiness
 * audit through the extension contract's `auditChecks` slot (the contract
 * plan's move 2, 2026-12-04). They moved here unchanged from `lib/audit.js`'s
 * `checkConsent`, so the audit imports no consent module; the consent
 * extension (`lib/consent-manager.js`) declares them.
 *
 * A leaf beside the consent modules: it imports only `lib/web-scripts.js`.
 */
import { ADS_CMP_SIGNATURES, matchesHost } from './web-scripts.js'

/** @typedef {import('./audit.js').AuditPage} AuditPage */
/** @typedef {import('./audit.js').CheckId} CheckId */

/**
 * What a contributed check is handed besides the pages and `report`.
 *
 * @typedef {Object} AuditCheckContext
 * @property {string|null} siteUrl the instance's `config.siteUrl`
 * @property {import('./consent.js').KissConsent|null} consent `config.consent`, resolved
 * @property {(siteUrl: string|null) => (origin: string) => boolean} thirdPartyTest
 * whether an origin is someone else's, judged as `thirdPartyOrigins` judges it
 */

/**
 * The consent manager's checks (contract §6). Per page: a tracker on a site
 * with no consent manager, a third-party script or frame no service gates,
 * an AdSense or Ad Manager marker, a consent head with no settings control.
 * Site-wide: an objection category that loads from a third party, advanced
 * Consent Mode, and a Google marketing tag with no consent log. They run
 * whatever `config.consent` holds: `consent-missing` and `consent-ads-cmp`
 * are about a site with none.
 *
 * @param {AuditPage[]} audited
 * @param {AuditCheckContext} context
 * @param {(check: CheckId, page?: string|null, detail?: string|null) => void} report
 */
function checkConsent(audited, { siteUrl, consent, thirdPartyTest }, report) {
  const thirdParty = thirdPartyTest(siteUrl)
  const adHosts = ADS_CMP_SIGNATURES.hosts.map(({ host }) => ({ host }))
  // Origins a `necessary` service declares: a CDN library the site needs to
  // work is not something a visitor is asked about.
  const necessary = new Set(
    Object.values(consent?.services ?? {})
      .filter((s) => s.category === 'necessary')
      .flatMap((s) => s.origins),
  )
  for (const { buildTo, facts } of audited) {
    const origins = facts.origins ?? []
    const markers = facts.consent?.signatures ?? []
    const fetches = origins.filter(
      (o) => (o.kind === 'script' || o.kind === 'iframe') && !o.service,
    )
    /** @type {Set<string>} */
    const ads = new Set()
    for (const o of origins)
      if (o.kind === 'script' && matchesHost(o.origin, adHosts))
        ads.add(o.origin)
    for (const marker of markers)
      if (
        ADS_CMP_SIGNATURES.inline.includes(marker) ||
        marker === ADS_CMP_SIGNATURES.attribute
      )
        ads.add(marker)
    for (const detail of ads) report('consent-ads-cmp', buildTo, detail)

    if (consent === null) {
      /** @type {Set<string>} */
      const trackers = new Set()
      for (const o of fetches) if (o.tracker) trackers.add(o.origin)
      for (const marker of markers)
        if (marker === 'gtm.js' || marker === 'gtag/js') trackers.add(marker)
      for (const detail of trackers) report('consent-missing', buildTo, detail)
      continue
    }
    /** @type {Set<string>} */
    const ungated = new Set()
    for (const o of fetches)
      if (
        thirdParty(o.origin) &&
        !necessary.has(o.origin) &&
        !ads.has(o.origin)
      )
        ungated.add(o.origin)
    for (const detail of ungated) report('consent-ungated', buildTo, detail)
    // With every service necessary there is nothing to ask, and
    // {{consentSettings}} renders nothing: no page could satisfy the check.
    if (
      consent.inUse.length > 0 &&
      facts.consent?.head &&
      !facts.consent.settings
    )
      report('consent-settings-missing', buildTo)
  }
  if (consent === null) return
  for (const service of Object.values(consent.services)) {
    if (service.category === 'necessary') continue
    if (consent.categories[service.category].mode === 'objection')
      for (const origin of service.origins)
        if (thirdParty(origin))
          report(
            'consent-objection-third-party',
            null,
            `${service.name} ${origin}`,
          )
    if (
      service.google &&
      service.category === 'marketing' &&
      consent.endpoint === null
    )
      report('consent-records-missing', null, service.name)
  }
  if (consent.google.mode === 'advanced') report('consent-google-advanced')
  // The page `ui.history` names, by its id, must carry `{{consentRecord}}`:
  // the dialog's link lands on its `#kiss-consent-history`, and the fragment
  // check never reads a link inside a <template>, so a history page with no
  // history in it passed in silence (measured 2026-11-03). A `ui.history` id
  // no page claims already fails the build.
  if (consent.ui.history !== null) {
    const history = audited.find((page) => page.id === consent.ui.history)
    if (history && !history.facts.consent?.record)
      report('consent-history-missing', history.buildTo)
  }
}

/**
 * The consent manager's contribution to the audit: the ids it runs, each
 * already in `CHECKS` in its public place, and the check that runs them.
 *
 * @type {{ ids: readonly CheckId[], run: typeof checkConsent }}
 */
export const consentAuditChecks = Object.freeze({
  ids: Object.freeze(
    /** @type {CheckId[]} */ ([
      'consent-missing',
      'consent-ungated',
      'consent-ads-cmp',
      'consent-objection-third-party',
      'consent-settings-missing',
      'consent-google-advanced',
      'consent-records-missing',
      'consent-history-missing',
    ]),
  ),
  run: checkConsent,
})
