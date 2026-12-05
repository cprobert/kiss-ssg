# extensions.js

## Responsibility

The registry of built-in extensions (`planning/plans/2026-12-02-extension-contract.md` §3). It is the one module that imports an extension file, and the one place the settle order is written down. Core reaches an extension only through the functions here, one per slot, and each reads `BUILT_IN_EXTENSIONS` when it is called. The contract is **internal**: no site registers an extension, and none of it is in `GUIDE.md`, `llms.txt`, `README.md` or the public types.

## The contract

What an extension is, as built. `planning/plans/2026-12-02-extension-contract.md` holds the reasoning and the history of each move; this section is what holds now. An extension is a plain object, the `Extension` typedef, every slot optional:

| Slot             | Shape                                                                                   | Who calls it, and when                                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | a unique string                                                                         | the key of its state in both homes                                                                                              |
| `config`         | `{ key, resolve(supplied, tools) }`, or a list of them; `key` dotted for a nested key   | `lib/config.js`, through `resolveExtensionConfig`, inside `new Kiss()`; core keeps the key's place and its default              |
| `pageOptions`    | `{ [option]: (value) => problem \| null }`                                              | `lib/page-registry.js`'s `preparePage`, after the model and the controller, once per page                                       |
| `pageFacts`      | `{ name, wants(page), extract(read) }[]`                                                | `lib/kiss-page.js`'s `describeOutput`, one pass over each written page                                                          |
| `pageChecks`     | `(output) => problem \| null` list                                                      | `lib/kiss-page.js`, on a rendered HTML page's bytes before anything is added; the page fails, or warns in dev                   |
| `provides`       | `{ [name]: (hbs, context) => capability }`                                              | `registerExtensionHelpers`, once per helper environment, before any helper; handed to every extension as `context.provided`     |
| `helpers`        | `(hbs, context) => { [name]: helper }`                                                  | `registerExtensionHelpers`, registered in `HELPER_ORDER`                                                                        |
| `steps`          | `{ name, stage: 'finalise' \| 'verify', run(state, context) }[]`                        | `lib/build-finish.js`, at the settle, in `SETTLE_ORDER`                                                                         |
| `state`          | `{ build?(), instance?() }`                                                             | `lib/build-state.js`: `state.build.extensions[name]` (reset each build), `state.extensions[name]` (kept)                        |
| `report`         | `{ key, collect(state, context) }`, or a list of them                                   | `lib/build-finish.js`'s `reportInputs`, at every assembly of the report; collect only; one owner per key                        |
| `auditChecks`    | `{ ids, run(audited, context, report) }`, each id already in `CHECKS`                   | the audit step, through `auditContributions()`, after the audit's own checks; findings sorted into their `CHECKS` place         |
| `outputFacts`    | `(html, outputPath) => facts`; exactly one extension fills it                           | `lib/kiss-page.js`'s `describeOutput`, through `outputFacts()`, for every written output, HTML or not; parked on `page.audit`   |
| `immutableFiles` | `(state) => [{ path, pattern }]`: files it wrote this build a host may cache for a year | the hosting extension's cache-header step, through `immutableFiles()` in its `StepContext`; the consent client is the one today |

The rules every extension keeps:

- **It imports only leaf modules.** What it needs from core arrives as an argument: `ConfigTools`, `HelperContext`, `StepContext`, `ReportContext`. `lib/extensions.js` is the one module that imports an extension file.
- **Order is written down once.** `SETTLE_ORDER` for steps and `HELPER_ORDER` for helpers, both in `lib/extensions.js`; the order of `BUILT_IN_EXTENSIONS` decides only the other per-slot loops.
- **A config value is checked by its own resolver, not the registry.** The keys whose resolver only checks (`packages`, `assets.purge`, `assets.images`, `audit`) run a kiss-written Standard Schema through `lib/validation.js`'s `validateSync` as their first step and throw its one sentence unchanged, so every caller of the resolver gets the check. `consent` and `embeds` keep their resolvers: they derive and merge, not only check.
- **A file it writes is claimed** through the output registry, `claim(file, owner)`, with an owner that says what wrote it: `'images'` and `'consent client'` from the extension's own step, `'<packages>'` from `lib/packages.js`'s writer, and the owner `lib/css-purge.js` is handed when it re-claims a purged stylesheet.
- **The report slot is collect only.** Core keeps the key's place, its failure rule and its summary lines (`lib/build-report.js`).
- **The contract is internal.** No site registers an extension; none of it is in `GUIDE.md`, `llms.txt`, `README.md` or the public types.

Reserved to Phase 5, not specified: **commands** (`kiss-ssg <name>`), **agent lines** (a site's `llms.txt` and skills) and **dependencies** (`sharp` leaving core). Until then the commands reach their features' modules directly: `lib/css-audit.js` imports `lib/css-purge.js`, and `lib/images-sweep.js` imports `lib/image-encode.js` and `lib/image-header.js`. `lib/check.js` imports no feature module; it keeps the packages and consent diffs as code of its own.

### Core's reaches outside the registry

What the Phase 4 exit test reads: every runtime import of a feature module by a module that is neither the registry nor the feature's own files (a grep of `lib/` and `bin/` imports, 2026-12-04, after move 2). JSDoc type references do not count. Each is tagged with what closes it.

| Reach                                                                                                                   | What it is                                                            | Closed by                                                        |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `lib/config.js`, `lib/build-finish.js`, `lib/kiss.js` → `lib/redirects.js`                                              | resolving `redirects`, writing the files, the public renderer exports | move 3, host adapters (the public renderer exports stay)         |
| `lib/config.js`, `lib/build-finish.js`, `lib/kiss.js` → `lib/cache-headers.js`                                          | the same, for cache headers                                           | move 3                                                           |
| `lib/build-finish.js` → `lib/security-headers.js`                                                                       | writing the security headers                                          | move 3                                                           |
| `lib/build-state.js` → `lib/images.js`                                                                                  | the image index in core state                                         | carried to Phase 5 (exception 1)                                 |
| `lib/check.js`'s packages and consent diffs, and core's packages report bits                                            | code in core, not an import                                           | carried to Phase 5 (exception 2)                                 |
| `lib/kiss-page.js`'s `page.audit`, read by `lib/consent-manager.js`                                                     | the audit's one per-page read, which extracts consent's markup        | carried to Phase 5 (exception 3)                                 |
| `lib/css-audit.js` → `lib/css-purge.js`; `lib/run-state.js` → `lib/images-sweep.js`; `bin/kiss-ssg.js` → `lib/speed.js` | the `css`, `images` and `speed` commands                              | the commands slot, reserved to Phase 5                           |
| `lib/audit.js`, `lib/image-encode.js`, `lib/images-sweep.js` → `lib/image-header.js`                                    | the image header reader, shared by the audit and the images feature   | a shared leaf, like `lib/web-scripts.js` and `lib/validation.js` |

Closed by move 2: `lib/config.js`, `lib/kiss-page.js` and `lib/build-finish.js` → `lib/audit.js` (now `lib/launch-audit.js`'s alone), and `lib/audit.js` → `lib/consent.js` (now through the shared leaf `lib/web-scripts.js`).

## Public interface

- `BUILT_IN_EXTENSIONS`: the frozen list, `[purge, images, hosting, learningPackages, consent, audit]` (`lib/purge.js`, `lib/responsive-images.js`, `lib/hosting.js`, `lib/learning-packages.js`, `lib/consent-manager.js`, `lib/launch-audit.js`).
- `outputFacts(html, outputPath)`: the one per-page read, from the one extension that fills the `outputFacts` slot (the audit's `extractPageFacts`); `lib/kiss-page.js` parks it on `page.audit` for every written output. Throws `no extension fills outputFacts` when none does. Settle order is `SETTLE_ORDER`'s and helper order is `HELPER_ORDER`'s, so this list's order decides only the order of the other per-slot loops.
- An extension's config slot names the key by its path, dotted for a nested key (`'assets.purge'`); `resolveExtensionConfig` matches it as a string, and core still owns where the key sits and its default. The slot may be an array of keys: the consent extension resolves `consent` and `embeds`, the second from the first through `tools.resolved`, the config resolved so far, and the hosting extension resolves `host`, `redirects`, `cacheHeaders` and `securityHeaders`, the two blocks reading the resolved `host` the same way.
- `SETTLE_ORDER`: every settle step's name, core's and each extension's, in the order `complete()` walks them. `lib/build-finish.js` builds `SETTLE_STEPS` from it.
- `resolveExtensionConfig(key, supplied, { defaults?, withoutUndefined?, resolved? })`: the extension that owns `config.<key>` resolves it. Throws `no extension resolves config.<key>` for a key none owns.
- `pageCheckProblem(output)` → `string|null`: the first problem any extension's `pageChecks` finds with a rendered HTML page's bytes, before anything is added to them. `lib/kiss-page.js` appends ` (<view>)` and fails the page, or warns in dev. The consent wiring is the one check.
- `pageOptionProblem(options)` → `string|null`: the first problem any extension's `pageOptions` validator finds, without the view. `lib/page-registry.js` appends ` (<view>)`, logs it and fails the page.
- `wantedPageFacts({ dev, options })` → `PageFact[]`: the facts this page needs read from its written bytes. `lib/kiss-page.js`'s `describeOutput` extracts them into `page.facts`.
- `HELPER_ORDER`: every extension helper's name, in registration order: `scormBridge, consentHead, consentBanner, consentScript, image, embed, consentSettings, consentTable, consentRecord`, the order core registered them in after `env`. `kiss.handlebars.helpers` is public and its key order follows registration (pinned in `test/integration/extension-pins.test.js`). One key the list cannot move: handlebars-layouts registers an `embed` before kiss's helpers, and kiss's `{{embed}}` overrides it, so that key keeps layouts' place.
- `registerExtensionHelpers(hbs, context)`: builds every extension's `provides` once, then registers every extension's helpers in `HELPER_ORDER`. `registerHandlebarsHelpers` calls it after `env`. `context` is a `HelperContext`: `{ config, logger, askedBy, lookupPage, assets, images?, extensions? }`. Each extension's `helpers(hbs, context)` returns its helpers by name and receives the context plus `state` (its own instance state, from `extensions`, or a fresh one for a caller with no build state) and `provided` (every capability any extension provides). Images provides `imageMarkup`, which `{{image}}` and `{{embed}}`'s poster both call.
- `collectReportSection(key, state, { stackForRecord })` → the raw value of the report key an extension fills (its `report: { key, collect }` slot). `lib/build-finish.js`'s `reportInputs` calls it at that key's place. Throws `no extension fills report.<key>` for a key none fills.
- `extensionSteps()` → every extension's settle steps.
- `auditContributions()` → every extension's `auditChecks`, in `BUILT_IN_EXTENSIONS` order, which the audit extension's step (`lib/launch-audit.js`) passes to `auditBuild` as `contributions`, with `extensions` (this build's extension state) in each one's context: hosting's `host-unset` and the consent extension's eight. Findings are sorted by `CHECKS`, so the order of the contributions is not visible.
- `freshExtensionBuildState()` / `freshExtensionInstanceState()` → `{ [name]: state }`: the two state homes, for `state.build.extensions` (reset with the build) and `state.extensions` (kept for the instance).
- `immutableFiles(state)` → every extension's declared `{ path, pattern }` files for this build, in `BUILT_IN_EXTENSIONS` order: handed to steps as `StepContext.immutableFiles`, so the hosting extension's cache-header step names the consent client without reading consent's state.
- Typedefs: `Extension`, `ConfigKey`, `ConfigTools`, `ExtensionStep`, `PageFact`, `StepContext`, `ImmutableFile`, `ReportSection`, `ReportContext`, `ImageDeps`, `HelperContext`, `ExtensionHelperContext`.

## Depends on

`./purge.js`, `./responsive-images.js`, `./hosting.js`, `./learning-packages.js`, `./consent-manager.js` and `./launch-audit.js`, the six extensions. Nothing else: the extension files are leaves, so this module is safe to import first from `config.js`, `build-state.js`, `build-finish.js`, `kiss-page.js`, `page-registry.js` and `handlebars-helpers.js`.

## Depended on by

`lib/config.js` (`resolveExtensionConfig`), `lib/page-registry.js` (`pageOptionProblem`), `lib/kiss-page.js` (`wantedPageFacts`, `pageCheckProblem`), `lib/handlebars-helpers.js` (`registerExtensionHelpers`), `lib/build-finish.js` (`SETTLE_ORDER`, `extensionSteps`, `collectReportSection`), `lib/build-state.js` (the two state builders). `test/unit/extensions.test.js`.

## Non-obvious behavior

- **Nothing is validated at module load.** `test/unit/extensions.test.js` holds the registry to its rules: extension names are unique, `SETTLE_STEPS`' names equal `SETTLE_ORDER`, and every extension step is in `SETTLE_ORDER`. `build-finish.js` leaves out an order name nothing claims rather than throwing at load.
- **An extension file imports only leaf modules** (the contract's §2). Anything it needs from core is handed in: `StepContext` (`stackForRecord`, `writeRoot`, `writeConfig` for hosting's redirects step, `immutableFiles` for its cache-header step, `packageSize`, `loadMinifier`, and for the audit `idSlugMismatch`, `toReportedPath`, `auditLines`, `auditContributions`) and `ReportContext` (`stackForRecord`) by `build-finish.js`, `defaults`, `withoutUndefined` and `resolved` by `config.js`, and `HelperContext` by `handlebars-helpers.js`. A core import would close a cycle through this module, and `BUILT_IN_EXTENSIONS` or `SETTLE_STEPS` would be read before it exists. `test/integration/esm.test.js` imports each of `validation.js`, `learning-packages.js`, `purge.js`, `responsive-images.js`, `consent-manager.js`, `launch-audit.js`, `extensions.js`, `handlebars-helpers.js`, `config.js`, `build-finish.js` and `kiss.js` first in a fresh process to catch that.
- **The registry skips nothing for a disabled extension.** Each slot's function decides for itself from what it reads, as the code did before the move: packages' `references` fact is still extracted for a member page when `config.packages` is `false`.
- **Files stay flat in `lib/`.** `test/aikb.test.js` and `scripts/budgets.mjs` read only the top level of `lib/`, so a `lib/extensions/` folder would escape the AIKB rule and the `coreLines` budget.
- **The report slot is `collect` only** (the contract's 2026-12-03 consent section, §4.7). An extension supplies its section's raw value; core keeps the key's position (`reportInputs`), and `lib/build-report.js` keeps the mapping out of staging, each section's failure rule, the summary lines and `packageSize`. `build-report.js` must not import this module: `bin/kiss-ssg.js` imports `formatReport` at its top, so a registry import there would load every extension into every command. `lib/check.js` keeps the packages and consent diffs (commands are reserved).
