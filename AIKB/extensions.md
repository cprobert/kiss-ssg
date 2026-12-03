# extensions.js

## Responsibility

The registry of built-in extensions (`planning/plans/2026-12-02-extension-contract.md` §3). It is the one module that imports an extension file, and the one place the settle order is written down. Core reaches an extension only through the functions here, one per slot, and each reads `BUILT_IN_EXTENSIONS` when it is called. The contract is **internal**: no site registers an extension, and none of it is in `GUIDE.md`, `llms.txt`, `README.md` or the public types.

## Public interface

- `BUILT_IN_EXTENSIONS`: the frozen list, `[purge, images, learningPackages]` (`lib/purge.js`, `lib/responsive-images.js`, `lib/learning-packages.js`). Settle order is `SETTLE_ORDER`'s, so this list's order decides only the order of the per-slot loops.
- An extension's config slot names the key by its path, dotted for a nested key (`'assets.purge'`); `resolveExtensionConfig` matches it as a string, and core still owns where the key sits and its default.
- `SETTLE_ORDER`: every settle step's name, core's and each extension's, in the order `complete()` walks them. `lib/build-finish.js` builds `SETTLE_STEPS` from it.
- `resolveExtensionConfig(key, supplied, { defaults, withoutUndefined })`: the extension that owns `config.<key>` resolves it. Throws `no extension resolves config.<key>` for a key none owns.
- `pageOptionProblem(options)` → `string|null`: the first problem any extension's `pageOptions` validator finds, without the view. `lib/page-registry.js` appends ` (<view>)`, logs it and fails the page.
- `wantedPageFacts({ dev, options })` → `PageFact[]`: the facts this page needs read from its written bytes. `lib/kiss-page.js`'s `describeOutput` extracts them into `page.facts`.
- `registerExtensionHelpers(hbs, { config, logger })`: every extension's helpers, called by `registerHandlebarsHelpers` at `scormBridge`'s position.
- `extensionSteps()` → every extension's settle steps.
- `freshExtensionBuildState()` / `freshExtensionInstanceState()` → `{ [name]: state }`: the two state homes, for `state.build.extensions` (reset with the build) and `state.extensions` (kept for the instance).
- Typedefs: `Extension`, `ExtensionStep`, `PageFact`, `StepContext`.

## Depends on

`./purge.js`, `./responsive-images.js` and `./learning-packages.js`, the three extensions. Nothing else: the extension files are leaves, so this module is safe to import first from `config.js`, `build-state.js`, `build-finish.js`, `kiss-page.js`, `page-registry.js` and `handlebars-helpers.js`.

## Depended on by

`lib/config.js` (`resolveExtensionConfig`), `lib/page-registry.js` (`pageOptionProblem`), `lib/kiss-page.js` (`wantedPageFacts`), `lib/handlebars-helpers.js` (`registerExtensionHelpers`), `lib/build-finish.js` (`SETTLE_ORDER`, `extensionSteps`), `lib/build-state.js` (the two state builders). `test/unit/extensions.test.js`.

## Non-obvious behavior

- **Nothing is validated at module load.** `test/unit/extensions.test.js` holds the registry to its rules: extension names are unique, `SETTLE_STEPS`' names equal `SETTLE_ORDER`, and every extension step is in `SETTLE_ORDER`. `build-finish.js` leaves out an order name nothing claims rather than throwing at load.
- **An extension file imports only leaf modules** (the contract's §2). Anything it needs from core is handed in: `StepContext` (`stackForRecord`, `writeRoot`, `packageSize`) by `build-finish.js`, `defaults` and `withoutUndefined` by `config.js`. A core import would close a cycle through this module, and `BUILT_IN_EXTENSIONS` or `SETTLE_STEPS` would be read before it exists. `test/integration/esm.test.js` imports each of `learning-packages.js`, `purge.js`, `responsive-images.js`, `extensions.js`, `config.js`, `build-finish.js` and `kiss.js` first in a fresh process to catch that.
- **The registry skips nothing for a disabled extension.** Each slot's function decides for itself from what it reads, as the code did before the move: packages' `references` fact is still extracted for a member page when `config.packages` is `false`.
- **Files stay flat in `lib/`.** `test/aikb.test.js` and `scripts/budgets.mjs` read only the top level of `lib/`, so a `lib/extensions/` folder would escape the AIKB rule and the `coreLines` budget.
- **The report section is a reserved slot**, specified when consent moves (roadmap Phase 4, step 3). Until then `lib/build-report.js` and `lib/check.js` keep packages' report and diff code (`lib/build-report.js` keeps images' report too), and `reportInputs` reads `state.build.extensions.packages.result` and `state.build.extensions.images.result`.
