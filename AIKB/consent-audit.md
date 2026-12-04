# consent-audit.js

## Responsibility

The consent manager's eight launch-readiness checks, contributed to the audit through the extension contract's `auditChecks` slot (`planning/plans/2026-12-02-extension-contract.md`, move 2, 2026-12-04). They moved here unchanged from `lib/audit.js`'s `checkConsent`, so the audit imports no consent module; the consent extension (`lib/consent-manager.js`) declares them.

## Public interface

- `consentAuditChecks`: an `AuditContribution` (`lib/audit.js`), frozen:
  - `ids`: `consent-missing`, `consent-ungated`, `consent-ads-cmp`, `consent-objection-third-party`, `consent-settings-missing`, `consent-google-advanced`, `consent-records-missing`, `consent-history-missing`, in their `CHECKS` order;
  - `run(audited, { siteUrl, consent, thirdPartyTest }, report)`: the checks, over the audited HTML pages, through the audit's own `report`.
- Typedef `AuditCheckContext`: what `run` is handed besides the pages and `report`.

## Depends on

`./web-scripts.js` (`ADS_CMP_SIGNATURES`, `matchesHost`), a leaf. `thirdPartyTest` arrives in the context from `lib/audit.js`, which keeps it because `site-url-local` and `thirdPartyOrigins` rest on the same site-URL rule. JSDoc type references only to `./audit.js` and `./consent.js`.

## Depended on by

`lib/consent-manager.js` (its `auditChecks` slot), reached by the audit through `lib/extensions.js`'s `auditContributions()`. `test/unit/consent-audit.test.js` (the ids against `CHECKS`, one owner per id); `test/unit/audit-consent.test.js` passes it to `auditBuild` and tests every check.

## Non-obvious behavior

- **It runs whatever `config.consent` holds.** `consent-missing` and `consent-ads-cmp` are about a site with no consent manager, so a `null` consent still runs the per-page checks; only the site-wide ones stop.
- **When it runs does not decide where its findings sit.** `auditBuild` sorts every finding by its `CHECKS` index, then page, then detail, a total order, so a contribution run after the audit's own checks reports exactly as `checkConsent` did inline (pinned by `test/integration/audit-pin.test.js`).
- **It reads the audit's facts, not facts of its own**: `facts.origins` (with `tracker`) and `facts.consent`, both extracted by `lib/audit.js`'s one per-page read. That coupling is carried to Phase 5 as a known exception (the roadmap's 2026-12-04 amendment).
