/**
 * The consent manager's contribution to the audit: the ids it runs, each
 * already in `CHECKS` in its public place, and the check that runs them.
 *
 * @type {{ ids: readonly CheckId[], run: typeof checkConsent }}
 */
export const consentAuditChecks: {
    ids: readonly CheckId[];
    run: typeof checkConsent;
};
export type AuditPage = import("./audit.js").AuditPage;
export type CheckId = import("./audit.js").CheckId;
/**
 * What a contributed check is handed besides the pages and `report`.
 */
export type AuditCheckContext = {
    /**
     * the instance's `config.siteUrl`
     */
    siteUrl: string | null;
    /**
     * `config.consent`, resolved
     */
    consent: import("./consent.js").KissConsent | null;
    /**
     * whether an origin is someone else's, judged as `thirdPartyOrigins` judges it
     */
    thirdPartyTest: (siteUrl: string | null) => (origin: string) => boolean;
};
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
declare function checkConsent(audited: AuditPage[], { siteUrl, consent, thirdPartyTest }: AuditCheckContext, report: (check: CheckId, page?: string | null, detail?: string | null) => void): void;
export {};
