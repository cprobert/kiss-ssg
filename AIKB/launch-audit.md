# launch-audit.js

## Responsibility

The launch-readiness audit as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`, move 2, 2026-12-04): how `config.audit` is resolved, the one per-page read every written output gets, the settle step that decides the findings, and the `audit` and `thirdParty` report sections. `lib/audit.js` does the work; this file says where in a build it runs. It is the one runtime importer of `lib/audit.js`.

Not here, and core's: the key's place and its default (`DEFAULT_AUDIT`, `lib/config.js`); where the step runs (`SETTLE_ORDER`, directly after the link scan); the latch, `state.build.results.audit`, which `lib/rebuild.js` resets before it re-runs the step by name; the report's path mapping, failure rule and summary lines (`lib/build-report.js`).

## Public interface

- `audit`, an `Extension` (`AIKB/extensions.md`):
  - `config`: `{ key: 'audit', resolve }`. `resolve` runs a kiss-written schema through `lib/validation.js`'s `validateSync` and throws its one sentence unchanged, then fills the block: `true` or absent is `{ check: true, ignore: [], privacyPage: null }`, `false` is `{ check: false, ignore: [], privacyPage: null }`, an object merges one level deep over `DEFAULT_AUDIT`. The four sentences are pinned word for word (`test/unit/extension-config-messages.test.js`).
  - `outputFacts`: `extractPageFacts`, the one per-page read, for every written output, HTML or not; `lib/kiss-page.js`'s `describeOutput` parks it on `page.audit` through `lib/extensions.js`'s `outputFacts()`.
  - `steps`: `audit`, a `verify` step. Quiet while a watch rebuild is in flight; `rerunStep(state, 'audit', { quiet: false })` from `lib/rebuild.js` logs.
  - `report`: two sections, `audit` (the settle's result, `state.build.results.audit`) and `thirdParty` (`thirdPartyOrigins` over the parked facts, on every assembly).

## Depends on

`./audit.js` (`CHECKS`, `auditBuild`, `extractPageFacts`, `thirdPartyOrigins`) and `./validation.js` (`schemaOf`, `throwFirst`, `validateSync`), both leaves. What the step needs of core arrives in `StepContext`: `stackForRecord`, `writeRoot`, `idSlugMismatch`, `toReportedPath`, `auditLines` and `auditContributions`; the `thirdParty` collect gets `stackForRecord` in its `ReportContext`.

## Depended on by

`lib/extensions.js`, its one importer. `test/integration/audit-pin.test.js` pins what a site sees of it (the three report sections and the `Audit:` line); `test/unit/extensions.test.js` holds the `outputFacts` slot to one filler and the report keys to one owner each; `test/unit/build-finish.test.js` runs the step by name.

## Non-obvious behavior

- **The per-page read is unchanged, only its supplier moved.** It runs for every output, HTML or not, on the string as rendered, so a page written as JSON still runs `id-slug-mismatch` (pinned). The HTML-only `pageFacts` slot was not used for it, because it would have dropped those pages (the critique's B2).
- **The consent extension still reads these facts** (`page.audit.consent`, `page.audit.html`), and the read still extracts consent's markup. Neither is an import; the coupling is carried to Phase 5 (the roadmap's 2026-12-04 amendment).
- **A failed build is not audited**, and a dev build is not either: `state.build.results.audit` stays `null`, as under `config.audit.check: false`. `thirdParty` and the consent record are still collected with the audit off (pinned).
- **The `Audit:` line and the per-check lines word the findings as `check --summary` does**, through the report's own `auditLines` handed in the context.
