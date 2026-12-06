# consent-manager.js

## Responsibility

The consent manager and click-to-load embeds as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-03 consent section). One extension for both, because the roadmap's Phase 5 ships them as one package (`@kiss-ssg/consent`), `config.embeds` is derived from the resolved consent, and `{{embed}}` uses consent's failure rule, membership test, words and `serviceParams`. `lib/consent.js`, `lib/consent-client.js`, `lib/consent-gate.js`, `lib/consent-ui.js`, `lib/consent-record.js` and `lib/embed.js` do the work; this file says where in a build each piece runs.

Not here, and core's: the keys' places and defaults (`consent: null`, `embeds: null`, `lib/config.js`); the report's `consent` mapping and summary line (`lib/build-report.js`) and its `check` diff (`lib/check.js`); the audit's consent checks and the `audit.consent` page fact they and this file read (`lib/audit.js`, which still imports `lib/consent.js`: audit checks move after this phase's moves); and where the steps run (`SETTLE_ORDER`) and the helpers register (`HELPER_ORDER`, `lib/extensions.js`).

## Public interface

- `consent`, an `Extension` (`AIKB/extensions.md`):
  - `config`: two keys. `consent` → `resolveConsent(supplied)`; `embeds` → `resolveEmbeds(supplied, tools.resolved.consent)`, against the consent resolved just before it, so `consent: false` is no second home for the words. `lib/config.js` keeps both keys at their places: `consent` in the literal, `embeds` after the `cleanBuild` check.
  - `helpers`: returns `consentHead`, `consentBanner`, `consentScript`, `embed`, `consentSettings`, `consentTable` and `consentRecord` (`AIKB/handlebars-helpers.md` for what each renders). The registry registers them in `HELPER_ORDER`.
  - `pageChecks`: the consent wiring (`consentWiringProblems`, `lib/consent-gate.js`) as `consent: <problems joined by '; '>` or `null`. `lib/kiss-page.js` appends ` (<view>)`, fails the page, or warns in dev.
  - `steps`: `bannerRegistry` (`consent-banners.json`, only with an `endpoint`) and `consentClient` (`kiss-consent.<hash>.js` whenever `config.consent` is set, dev included, minified outside dev with `context.loadMinifier`). Both `finalise`, both claimed in the output registry, a failed write failing the build as `<consent-banners>` / `<consent-client>`.
  - `state`: `build: () => ({ registry: null, client: null, clientName: null })` at `state.build.extensions.consent`; `instance: () => ({ bannerTexts: new Map() })` at `state.extensions.consent`.
  - `report`: `{ key: 'consent', collect }`, re-derived at every assembly from the config and the written pages' `audit.consent` facts (`consentReport`), `null` without `config.consent`.
  - `immutableFiles`: `[{ path: clientName, pattern: CLIENT_FILE_PATTERN }]` once the client step has named the file this build, `[]` before. The hosting extension's cache-header step reads it through `StepContext.immutableFiles`, so it reads no consent state.
- Typedefs `ConsentBuildState` and `ConsentInstanceState`, referenced from `lib/build-state.js`.

## Depends on

`fs-extra`; `./consent.js`, `./consent-client.js`, `./consent-gate.js`, `./embed.js`, `./consent-ui.js`, `./consent-record.js`, `./consent-audit.js` (`consentAuditChecks`, its `auditChecks` slot, since move 2) and `./utils.js` (`servedPathFor`), all leaves. The steps get `writeRoot` and `loadMinifier` in `StepContext`, the report `stackForRecord` in `ReportContext`. From core, through the helpers' context (`HelperContext`, `lib/extensions.js`), never as imports: `config`, `logger`, `askedBy`, `lookupPage`, the asset manifest (`assets`), this extension's instance state, and `provided.imageMarkup`, which the images extension provides (`lib/responsive-images.js`).

## Depended on by

`lib/extensions.js`, its one importer. The hosting extension's cache-header step (`lib/hosting.js`) reads its declared client through the `immutableFiles` slot, and no other module reads its state. `test/unit/consent-manager.test.js` holds its slots; `test/integration/consent.test.js`, `test/unit/embed.test.js` and `test/unit/handlebars-helpers.test.js` drive the helpers; `test/integration/extension-pins.test.js` pins their key order.

## Non-obvious behavior

- **An embed's poster is drawn by `{{image}}`'s code without importing it.** The images extension provides `imageMarkup`, and the registry builds it once and hands it to every extension's helpers as `context.provided.imageMarkup`, so `{{image}}` and a poster record into one image index. The poster keeps its own message label (`embed "x" poster=`), and a site that overrides `{{image}}` does not change it, because the poster never calls the registered helper.
- **`NOT_OURS` and `splitSuffix` are copies of the patterns `{{asset}}` uses** (`lib/handlebars-helpers.js`), not imports: `lib/utils.js` is in the public type closure (`test/unit/types.test.js`) and may not gain exports. `logoUrlFor` returns an external logo as given and passes an emitted one through `consentUrl`, which adds `siteUrl`'s path prefix; a lookup that returned one string could not tell the two apart (the contract critique's M2, pinned in `test/integration/consent.test.js`).
- **`bannerTexts` only grows, outside the build's reset.** Every render of a banner records its words by hash; the banner registry writes only the hashes the written pages carry, so a text from an earlier render is never written.
- **The client step names the file before it writes, synchronously.** `clientName` is set before the step's first `await`, whenever `config.consent` is set, and the hosting extension's cache-header step, later in `SETTLE_ORDER`, reads it through `immutableFiles` to name the file immutable. Cache headers skip dev and a failed build, so the name they read is the one core computed itself before 2.21.2 in every case they act (pinned in `test/integration/consent.test.js`).
- **The wiring check does not read `config.consent`.** It runs on every HTML page, so a hand-written gated script with no consent head fails too (pinned in `test/integration/extension-pins.test.js`).
- **A helper bare-called without build state** (a unit test of the helpers) gets a fresh instance state from the registry, as `freshExtensionInstanceState()` builds it.
