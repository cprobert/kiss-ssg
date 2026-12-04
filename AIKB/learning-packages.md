# learning-packages.js

## Responsibility

Learning packages as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`): the behaviour packages owns, said in one object. `lib/packages.js`, `lib/package-manifest.js`, `lib/zip.js` and `lib/scorm-bridge.js` do the work; this file says where in a build each piece runs.

Not here: what naming a `package` does to a page elsewhere (`{{link}}` in `lib/handlebars-helpers.js`, the consent helpers in `lib/consent-manager.js`, the link scan and the audit through `lib/build-finish.js`; each reads the core page option itself), the report's `packages` mapping and summary lines and `check`'s diff (`lib/build-report.js`, `lib/check.js`; the extension supplies only the raw section, through `report.collect`), `DEFAULT_PACKAGES` and the key's place (`lib/config.js`), and where the step runs (`SETTLE_ORDER`, `lib/extensions.js`).

## Public interface

- `learningPackages`, an `Extension` (`AIKB/extensions.md`):
  - `config`: `{ key: 'packages', resolve: resolvePackages }`. `resolvePackages(packages, { defaults, withoutUndefined })` → the settings or `false`. It merges `config.packages` over `DEFAULT_PACKAGES` (which stays in `lib/config.js`) and throws for anything but settings, `true` or nothing, an unknown `format`, a non-string `dir`, a non-function `title`, an `only` that is not a list of strings, or a non-boolean `schemas`. The check is the private `packagesSchema(defaults, withoutUndefined)`, a kiss-written Standard Schema made with core's defaults and run through `lib/validation.js`'s `validateSync`; its one sentence is thrown unchanged. `PACKAGE_FORMATS` (`imscp`, `scorm12`) lives here.
  - `pageOptions.package`: `checkPackageId(value)` → `null`, or `package must be a slug (lower-case letters, digits and hyphens), got '<value>'` when the value is set and is not a `PACKAGE_ID` string. Core appends the view.
  - `pageFacts`: `references`, wanted when the page is not in dev and `options.package` is a string; extracted with `packages.js`'s `extractReferences` from the read string. It lands at `page.facts.references`.
  - `helpers`: returns `scormBridge` (`AIKB/handlebars-helpers.md`, `AIKB/scorm-bridge.md`), which the registry registers first in `HELPER_ORDER`.
  - `steps`: `packages`, a `finalise` step, `writeLearningPackages(state, context)`.
  - `state`: `build: () => ({ run: null, result: null })` at `state.build.extensions.packages`; `instance: () => ({ devNoticed: false })` at `state.extensions.packages`.
  - `report`: `{ key: 'packages', collect }`, the step's `result`, mapped by `lib/build-report.js` on a failed build too.
- Typedefs `PackagesBuildState` and `PackagesInstanceState`, referenced from `lib/build-state.js`.

## Depends on

`node:path`; `./packages.js` (`PACKAGE_ID`, `extractReferences`, `writePackages`), `./scorm-bridge.js` (`scormBridgeScript`) and `./validation.js` (`schemaOf`, `throwFirst`, `validateSync`), all leaves. Core's `stackForRecord`, `writeRoot` and `packageSize` arrive in the step's `context`, never as imports.

## Depended on by

`lib/extensions.js`, its one importer. `test/integration/packages.test.js` and `test/integration/package-membership.test.js` drive it through a build; `test/unit/learning-packages.test.js` holds its slots.

## Non-obvious behavior

- **The step skips, with nothing to report,** when `config.packages` is `false`, when no page names a package, and when the build has already failed. A failed page is reported once, not again as a package that could not be made. A dev build skips with one notice per instance (`devNoticed`, kept across builds): a scoped re-render re-runs no writer, so a watch session's packages would be stale. A package that cannot be made fails the build as `<packages>`, and nothing is written.
- **Its latch is per build.** `run` lives in `state.build.extensions.packages`, which `resetBuild` rebuilds, so a non-dev `.watch()` replay writes its packages again, and the nested pattern's two `complete()` calls write them once.
- **Membership is a core page fact, read four ways.** `options.package` belongs to the page. `{{link}}` and consent's `packaged` also read `config.packages`; the link scan, the audit and this extension's `wants` read the option alone. `test/integration/package-membership.test.js` pins the difference.
- **It runs after `integrity`** and before `links`, in `SETTLE_ORDER` (`lib/extensions.js`), for `_redirects`' reasons: the zips are files this build publishes, so they go into the staging folder before the swap, read from where the pages were written.
