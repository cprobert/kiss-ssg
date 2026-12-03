# consent-manager.js

## Responsibility

The consent manager and click-to-load embeds as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-03 consent section). One extension for both, because the roadmap's Phase 5 ships them as one package (`@kiss-ssg/consent`), `config.embeds` is derived from the resolved consent, and `{{embed}}` uses consent's failure rule, membership test, words and `serviceParams`. `lib/consent.js`, `lib/consent-client.js`, `lib/consent-gate.js`, `lib/consent-ui.js`, `lib/consent-record.js` and `lib/embed.js` do the work; this file says where in a build each piece runs.

Not here yet, and core's until the next slice of the same move: resolving `config.consent` and `config.embeds` (`lib/config.js`), the wiring check on each rendered page (`lib/kiss-page.js`), the `bannerRegistry` and `consentClient` settle steps and the report's `consent` section (`lib/build-finish.js`).

## Public interface

- `consent`, an `Extension` (`AIKB/extensions.md`):
  - `helpers`: returns `consentHead`, `consentBanner`, `consentScript`, `embed`, `consentSettings`, `consentTable` and `consentRecord` (`AIKB/handlebars-helpers.md` for what each renders). The registry registers them in `HELPER_ORDER`.
  - `state`: `instance: () => ({ bannerTexts: new Map() })` at `state.extensions.consent`.
- Typedef `ConsentInstanceState`, referenced from `lib/build-state.js`.

## Depends on

`./consent.js`, `./consent-client.js`, `./consent-gate.js`, `./embed.js`, `./consent-ui.js`, `./consent-record.js` and `./utils.js` (`servedPathFor`), all leaves. From core, through the helpers' context (`HelperContext`, `lib/extensions.js`), never as imports: `config`, `logger`, `askedBy`, `lookupPage`, the asset manifest (`assets`), this extension's instance state, and `provided.imageMarkup`, which the images extension provides (`lib/responsive-images.js`).

## Depended on by

`lib/extensions.js`, its one importer. `lib/build-finish.js`'s banner-registry step reads `state.extensions.consent.bannerTexts`. `test/integration/consent.test.js`, `test/unit/embed.test.js` and `test/unit/handlebars-helpers.test.js` drive the helpers; `test/integration/extension-pins.test.js` pins their key order.

## Non-obvious behavior

- **An embed's poster is drawn by `{{image}}`'s code without importing it.** The images extension provides `imageMarkup`, and the registry builds it once and hands it to every extension's helpers as `context.provided.imageMarkup`, so `{{image}}` and a poster record into one image index. The poster keeps its own message label (`embed "x" poster=`), and a site that overrides `{{image}}` does not change it, because the poster never calls the registered helper.
- **`NOT_OURS` and `splitSuffix` are copies of the patterns `{{asset}}` uses** (`lib/handlebars-helpers.js`), not imports: `lib/utils.js` is in the public type closure (`test/unit/types.test.js`) and may not gain exports. `logoUrlFor` returns an external logo as given and passes an emitted one through `consentUrl`, which adds `siteUrl`'s path prefix; a lookup that returned one string could not tell the two apart (the contract critique's M2, pinned in `test/integration/consent.test.js`).
- **`bannerTexts` only grows, outside the build's reset.** Every render of a banner records its words by hash; the banner registry writes only the hashes the written pages carry, so a text from an earlier render is never written.
- **A helper bare-called without build state** (a unit test of the helpers) gets a fresh instance state from the registry, as `freshExtensionInstanceState()` builds it.
