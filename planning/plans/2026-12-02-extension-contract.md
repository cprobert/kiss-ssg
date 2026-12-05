# The extension contract (Phase 4)

Status: **draft, revised after its critique, 2026-12-02**. Opened on
`refactor/learning-packages-extension` (session file
`planning/sessions/2026-12-02-learning-packages-extension.md`). The roadmap's Phase 4 says the
contract is written down only after three features have moved. This document is the working draft
those three moves build against. Each move amends it in place with a dated section (§9), and the
roadmap's write-up after consent finalises it.

The contract is **internal** until then (the operator, 2026-12-02): only built-in features use it,
and none of it appears in `GUIDE.md`, `llms.txt`, `README.md` or the public types (§5).

## 1. What core keeps for now, and what an extension owns

(Revised 2026-12-02, the advisor's decision, the operator deferring: §9.)

- **The report section is a reserved slot, specified when consent moves.** The roadmap's Phase 4
  lists "its section of the build report" among what an extension declares, and its order puts
  the report section with consent (step 3), not packages (step 1, which "proves steps and
  outputs"). Until then, packages' report key, the `BuildPackage` typedef, the mapping, the summary
  lines, `packageSize` and the `check` diff stay where they are (§4.7). This is **not** a rule that
  core owns the report. Who owns it is the open question consent's move answers, beside the public
  `BuildReport` type (`types/kiss.d.ts` imports `./build-report.js` ten times, measured
  2026-12-02).
- **Config key order and defaults stay in core for 2.21.** The order is observable, and
  `DEFAULT_CONFIG` reads `DEFAULT_PACKAGES` at load (§4.1). Where defaults live at the Phase 5
  split is open.

- **An extension owns the behaviour.** This covers:
  - validating its config and page options;
  - the facts it extracts from each written page;
  - its template helpers;
  - its settle steps and what they write;
  - its state.
- **Membership is a core page fact.** `options.package` is a page option core knows. The packages
  extension validates it and acts on it, and links, audit and consent read it from the page. No
  extension ever asks another extension anything.

## 2. What an extension is

A plain object, exported from one flat `lib/<name>.js` file:

```js
/** @type {import('./extensions.js').Extension} */
export const learningPackages = {
  name: 'packages',
  config: { key: 'packages', resolve: resolvePackages },
  pageOptions: { package: checkPackageId },
  pageFacts: [{ name: 'references', wants, extract }],
  helpers: (hbs, context) => {
    /* registers scormBridge */
  },
  steps: [{ name: 'packages', stage: 'finalise', run }],
  state: {
    build: () => ({ run: null, result: null }),
    instance: () => ({ devNoticed: false }),
  },
}
```

Every slot is optional. A slot the first three features do not exercise is **reserved** (§7), not
specified.

**An extension file imports only leaf modules**, never a core module that imports the registry. A
leaf module imports nothing that leads back to the registry. For packages these are `packages.js`,
`package-manifest.js`, `zip.js`, `scorm-bridge.js`, `links.js` and `utils.js`; their import lines
were read on 2026-12-02. Anything else it needs from core (`stackForRecord`, `writeRoot`,
`withoutUndefined`, the config defaults) is handed to it as an argument. This is what keeps
`config.js` → `extensions.js` → `learning-packages.js` from becoming a cycle, in which
`BUILT_IN_EXTENSIONS = [learningPackages]` or `DEFAULT_CONFIG` would read a binding before it
exists.

## 3. The registry: `lib/extensions.js`

- **`BUILT_IN_EXTENSIONS`** is the one list, in a fixed order. `lib/extensions.js` is the only
  module that imports an extension file.
- **`SETTLE_ORDER`** is one list naming every settle step, core and extension alike, in the order
  `complete()` walks them (the operator, 2026-12-02). It holds names, not functions, so it imports
  nothing. A person reads the whole order in one place.
- It exports **one function per slot** (§4). Each function reads `BUILT_IN_EXTENSIONS` when it is
  called. The one exception is `SETTLE_STEPS` (§4.5), which `build-finish.js` builds once at load.
  That is safe because extension files are leaves (§2). The entry-order test (§6) covers
  `build-finish.js` and `kiss.js` for that reason.
- **Nothing is validated at module load.** A unit test asserts:
  - the extension names are unique;
  - every name in `SETTLE_ORDER` is a core step or an extension's step, exactly once;
  - every step of every extension is in `SETTLE_ORDER`.
- **Files stay flat in `lib/`.** `test/aikb.test.js` and `scripts/budgets.mjs` both read only the
  top level of `lib/` (measured 2026-12-02), so a `lib/extensions/` folder would escape the AIKB
  rule and the `coreLines` budget.

## 4. The slots

### 4.1 `config`: resolving a key core declares

`{ key, resolve(supplied, { defaults, withoutUndefined }) → resolved }`.

- **Core keeps:**
  - `DEFAULT_PACKAGES` in `config.js`, read by `DEFAULT_CONFIG` (`config.js:500`);
  - the literal `packages:` in `resolveConfig`'s object, at its position today (after
    `markdownCopies`, before `consent`).

  It calls `resolveExtensionConfig('packages', supplied.packages, { defaults: DEFAULT_PACKAGES,
withoutUndefined })`. **Key order is observable:** `kiss.js:728` logs the resolved config at
  debug level, and `kiss.config` and `{{config}}` reach views.

- **The extension owns** `resolvePackages` and `PACKAGE_FORMATS`. `resolvePackages` keeps its error
  messages and runs at the same moment as today, in construction, between `markdownCopies` and
  `consent`.

### 4.2 `pageOptions`: validating a page option at registration

`{ [option]: (value) → string|null }`. The validator returns the error message, or `null`. It
never throws or logs. `page-registry.js:247–259` keeps its own wrapper, at its position today
(after the `canonical` check, before identity):

- it logs the message;
- it pushes `{ view, buildTo, error }`;
- it returns `null`.

The test and the body of the message move to the extension. **Core's wrapper appends `
(<view>)`**, which the message at `page-registry.js:252` ends with today, so the full text stays
the same. A pin test asserts the full message, view included, and is seen to pass on the base.

**Each consumer of membership keeps its exact test.** The tests differ today, so one shared
predicate would change behaviour for a site with `packages: false` and a page that names a package.

| Consumer                                                | Its test today                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `{{link}}` relative links (`handlebars-helpers.js:474`) | `config.packages !== false && typeof asker.package === 'string'` |
| Consent helpers' `packaged` (`:624`)                    | `config.packages !== false && typeof …package === 'string'`      |
| Link-scan page list (`build-finish.js:339`)             | passes `options.package` through                                 |
| Link-scan slash policy (`links.js:559`)                 | `typeof page.package === 'string'`                               |
| Orphans (`links.js:630`)                                | `typeof page.package !== 'string'`                               |
| Audit page list (`build-finish.js:443`)                 | passes `options.package` through                                 |
| Audit `servedAs` (`audit.js:1616`)                      | `typeof inPackage === 'string'`                                  |
| Page facts wanted (`kiss-page.js:396`)                  | `!this._dev && typeof this.options?.package === 'string'`        |

None of these move except the last row, which becomes the extension's `wants` (§4.3) with the
same test. Before anything else moves, a test pins the `packages: false` + `package: 'x'`
case for each row it can reach, and is seen to pass on the base.

### 4.3 `pageFacts`: one pass over each written page

`[{ name, wants({ dev, options }) → boolean, extract(read) → fact }]`.

`kiss-page.js` reads each written HTML page once (lines 111–121). The pass stays there.

- **The read gate** becomes `isHtml && (integrity || any extension's wants)`.
  - `wants` gets `dev` from `this._dev`, not `config.dev`.
  - For packages, `wants` is today's test. It does not read `config.packages`, so the
    `references` fact is still extracted for a member page when packaging is off, as today. The
    registry does not skip a disabled extension's facts, steps or validators: each one decides
    for itself, from what it reads today (Claude's call, 2026-12-02, at the pins: it keeps today's
    behaviour, and a skip would be a change this branch does not need).
- **`extract` gets `read`**, the UTF-8 round-tripped string, not `html`. The lone-surrogate test at
  `kiss-page.test.js:465` holds this.
- **Facts live at `page.facts[name]`**, so `page.references` becomes `page.facts.references`.
  - `facts` is set at both write sites: `generate`, and the rewrite at `:385`.
  - It is reset where `references` is reset today (`:413`).
  - It is `null` under today's conditions.
- **A test may change the property path it reads.** The asserted value may not change.

### 4.4 `helpers`: template helpers

`(hbs, context) → void`, with `context = { config, logger }`, widened when a later move needs more.

- **Registration order is observable.** `kiss.handlebars.helpers` is a public object, and its key
  order follows registration. `registerHandlebarsHelpers` therefore calls the extension's `helpers`
  **at `scormBridge`'s position today**, not after every core helper.
- **The roster test is a sibling.** `test/aikb.test.js:113–147` reads `registerHelper('…'` from
  `lib/handlebars-helpers.js` alone. In the same commit as the move, it is widened to read every
  extension file too, and it must still list `scormBridge`. `scormBridge` stays documented in
  `AIKB/handlebars-helpers.md` and `llms.txt` § Helpers, the two docs the test checks.
- The JSDoc roster at `handlebars-helpers.js:59` keeps naming `scormBridge`.

### 4.5 `steps`: settle steps

`[{ name, stage, run(state, context) }]`. `SETTLE_STEPS` in `build-finish.js` becomes core's
named steps plus each extension's, ordered by `SETTLE_ORDER`.

- `context` hands in what the step needs from core: `stackForRecord`, `writeRoot` and `packageSize`.
  **`build-finish.js` passes it.** It wraps each extension step as `run: (state) => step.run(state,
context)` when it builds `SETTLE_STEPS`, so `kiss.js:1003`'s `step.run(state)` call is
  unchanged. `SETTLE_STEPS` stays a constant built once at `build-finish.js`'s load, which is safe
  under §2's leaf rule.
- **The order must equal today's:** `purge, images, redirects, bannerRegistry, consentClient,
cacheHeaders, integrity, packages, links, audit`. `test/unit/build-finish.test.js:22` already
  pins the name list, and keeps passing unchanged.
- A step keeps its own latch and its own skip rules, as every step does today.

### 4.6 `state`: two homes, by lifetime

`{ build: () → BuildState, instance: () → InstanceState }`.

- `state.build.extensions[name]` is built by `freshBuild()`, so `resetBuild` (`build-state.js:297`,
  `Object.assign(state.build, freshBuild())`) resets it on every replay. Packages' `run` latch and
  `result` live here, as `runs.packages` and `results.packages` do today.
- `state.extensions[name]` is built once per instance. Packages' `devNoticed` lives here, as
  `lifecycle.packagesDevNoticed` does today, deliberately outside the reset.
- The types are typedefs in the extension file, referenced from `build-state.js` with a JSDoc
  `import()`. `anyAnnotations` may not rise.
- `test/unit/build-state.test.js:40,120,128` pins the old keys. It moves with them.

### 4.7 The report section: reserved until consent moves

For 2.21 (§1), `build-report.js` keeps the `packages` key, `BuildPackage`, the mapping, the summary
lines and `packageSize`. `check.js` keeps the packages diff and its lines. Neither imports a package
module at runtime; `build-report.js`'s `@param … import('./packages.js').PackageResult` is a type
reference (§5). `reportInputs` (`build-finish.js:165`) reads the result from
`state.build.extensions.packages.result` instead of `results.packages`. **This is the remainder:**
after 2.21, core still holds packages' report and `check` code, and still reaches the setting
`config.packages`. So "core reaches packages only through the contract" holds for every runtime
import, not yet for the report.

## 5. What moves, for learning packages

| From                                                                                                                                                | To                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `build-finish.js`: `writeLearningPackages`                                                                                                          | `lib/learning-packages.js` (`steps`)       |
| `config.js`: `resolvePackages`, `PACKAGE_FORMATS`                                                                                                   | `lib/learning-packages.js` (`config`)      |
| `handlebars-helpers.js`: the `scormBridge` registration                                                                                             | `lib/learning-packages.js` (`helpers`)     |
| `page-registry.js`: the `PACKAGE_ID` test and message                                                                                               | `lib/learning-packages.js` (`pageOptions`) |
| `kiss-page.js`: the `extractPackageReferences` call and `wants.packaged`; the `references` field (declaration `:176`, reset `:413`) becomes `facts` | `lib/learning-packages.js` (`pageFacts`)   |
| `build-state.js`: `runs.packages`, `results.packages`, `packagesDevNoticed`                                                                         | the two `state` homes (§4.6)               |

These stay: `DEFAULT_PACKAGES` in `config.js`; the report and `check` code (§4.7); every membership
consumer (§4.2); and the four package modules, at their paths and with their responsibilities.

**Types.** `tsconfig.types.json` emits one `.d.ts` file per `lib/**/*.js`, and
`test/unit/types.test.js` compares them byte for byte. New files therefore add new type files, and
`types/kiss-page.d.ts` and `types/build-state.d.ts` change. The constraint is that **the public
closure is unchanged**: `types/kiss.d.ts` and every file it imports. Each of those is
byte-identical to the base's after `npm run types`, which keeps `BuildReport.packages`,
`BuildPackage`, `KissSettings.packages` and `KissConfigInput.packages` typed in core. The internal
`.d.ts` churn is regenerated and committed. The closure's exact file list is measured at the first
slice, not taken from the critique.

## 6. Evidence

- **Imports:** `grep -n "from './\(packages\|package-manifest\|zip\|scorm-bridge\)\.js'" lib/*.js`
  names only `lib/learning-packages.js` and `lib/packages.js` (its own siblings).
- **Entry order:** a test (`test/integration/esm.test.js`, since it spawns processes) imports `lib/learning-packages.js`, `lib/extensions.js`,
  `lib/config.js`, `lib/build-finish.js` and `lib/kiss.js`, each as the first module of a fresh
  process, and none of them throws.
- **Order tests:** the settle-order test (`build-finish.test.js:22`) and the report key-order test
  (`build-report.test.js:739`) already exist, and pass unchanged.
- **Membership:** the `packages: false` membership tests (§4.2) are seen to pass on the base.
  Each is shown to bite by breaking its predicate once in a scratch edit and watching it fail. A
  test that passes on the base by design proves nothing until it has been seen to fail.
- **Relayed claims are read before the code that rests on them.** The critique ran nothing, and
  these were not re-derived (§9). Each is read in `lib/` before the slice that depends on it:
  - `audit.js:1616`
  - `page-registry.js:247–259` not throwing
  - the second write site at `kiss-page.js:385`
  - `read` versus `html`
  - the public key order of `kiss.handlebars.helpers`
  - the test cites `build-finish.test.js:22`, `build-report.test.js:739` and
    `build-state.test.js:40,120,128`
  - consent's `bannerTexts`
- **The writer path, through a tarball:** a copy of example 13 is run through
  `node scripts/fleet-check.mjs` as its site, if it accepts one, from the base and the branch. It
  compares the build folder, `last-build.json` and the `check` output, not only zip hashes. If the
  script cannot take it, the reason is recorded and the in-repo example build stands alone.
- **Speed:** `kiss-page.js` gains a registry walk per page, and `msPerPage` read "absent" in the
  budgets check. `npm run bench` runs on the base and on the branch, and the two are compared.
- **Public types:** `npm run types` leaves the public closure's files byte-identical (§5).
- **Example 13:** `examples/13-course-packages` builds byte-identical from the base and from the
  branch, compared zip by zip by hash.
- **The fleet check reaches no package path.** No fleet site names a `package` or sets
  `config.packages`: grep of the 15 folders under `C:\Code\kiss`, 2026-12-02. The one hit, in
  oxford-medical, is the word "packages" in course prose. The fleet check therefore proves only
  that the moved code stays inert, and its verdict line says so. Example 13 and
  `test/integration/packages.test.js` are the only evidence for the writer path.
- **Budgets:** `coreLines`, `claudeMdBytes` and `aikbBytes` grow by what the registry and the new
  file cost: two `AIKB/` docs, two rows in the `CLAUDE.md` table, and two `test/unit/` files. They
  are re-recorded in one commit that says why (the operator, 2026-12-02, for `coreLines`).
  `claudeMdBytes` gates, so its growth is named in that commit too. `privateReach`,
  `anyAnnotations` and `testPrivateReach` do not grow.

## 7. Reserved slots, and whether the later moves fit

These are not specified until a feature needs them:

- **audit checks**;
- **commands** (`kiss-ssg <name>`);
- **agent lines** (the site's `llms.txt` and skills);
- **outputs**: claims already go through `OutputRegistry.claim(file, owner)`, so an extension
  claims with its `name` as owner;
- **dependencies** (`sharp` leaving core).

The touchpoints of the next two moves (grep of `lib/` imports, 2026-12-02), and the slot each one
lands in:

| Feature        | Touchpoint today                                                      | Slot                                                                                                          |
| -------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| CSS purge      | `config.assets.purge` (**a nested key**)                              | config: **does not fit** a top-level `key`                                                                    |
| CSS purge      | step `purge`, first                                                   | steps; `SETTLE_ORDER` already names it                                                                        |
| Image encoding | `{{image}}` (`handlebars-helpers.js` imports `images.js`)             | helpers, at its position today                                                                                |
| Image encoding | step `images`                                                         | steps                                                                                                         |
| Image encoding | `kiss-ssg images`; `sharp`                                            | reserved: commands, dependencies                                                                              |
| Consent        | `config.consent`, `config.embeds` (derived from the resolved consent) | config: **two keys, one derived from the other**                                                              |
| Consent        | 7 helpers + `{{embed}}`; `packaged` reads membership                  | helpers; core fact (§1)                                                                                       |
| Consent        | steps `bannerRegistry`, `consentClient`                               | steps                                                                                                         |
| Consent        | per-instance `bannerTexts`, per-build `runs.bannerRegistry`           | state: both homes (§4.6)                                                                                      |
| Consent        | `consentReport`, `thirdPartyOrigins` (audit)                          | report section: **specified at this move** (§4.7), with the public `BuildReport` type; reserved: audit checks |
| Consent        | `lookupPage`, the banner hashes `kiss.js` passes to the helpers       | helpers `context`: **widened**                                                                                |

The **does not fit** and **widened** rows are known gaps, left for the move that meets them. They
are named here so the packages move does not shape the slots in a way that closes them off.

## 8. Peer practice (docs read 2026-12-02)

- **Eleventy**: a plugin is a function `(eleventyConfig, options)`, added with `addPlugin`. It has
  no config schema. Post-build is `eleventy.after`, with per-page `results`. No order between
  plugins is documented beyond registration, and listeners run in parallel unless set to
  sequential.
- **Astro**: an integration is `{ name, hooks }`, listed in `integrations: [...]` and run **in
  configured order**, with no before/after. A per-integration logger prefixes the name.
  `astro:build:done` gets the pages and the asset map.
- **Hugo**: modules are declarative mounts only, with no hooks.

None of the three has an ordered post-build step list or a report section. kiss needs both, because
its settle order and its report are output. The contract follows Astro's `{ name, hooks }` object
with per-extension naming. It also follows Astro's "configured order", as one list, `SETTLE_ORDER`.

## 9. Amendments

### 2026-12-02: after the adversarial critique (a fresh-context agent, before any code)

The critique raised 12 findings: 3 blockers, 5 majors, 4 minors. The blockers and majors were
re-derived from the code before they were acted on:

- `tsconfig.types.json` and `types.test.js:43`;
- `resetBuild` at `build-state.js:297`;
- the summary order at `build-report.js:783–797`;
- `DEFAULT_CONFIG` at `config.js:500`, and the debug log at `kiss.js:728`;
- `packageSize` imported by `test/integration/packages.test.js`.

What changed, and where:

- **Blockers.**
  - `types/` cannot stay identical, so the constraint is now the public closure (§5).
  - Load-time cycles: extension files import only leaves, and nothing is validated at load (§2,
    §3).
  - The two lifetimes: state now has two homes (§4.6).
- **Majors.**
  - The summary lines were not last, and one `after` could not place four sequences. This was
    resolved by §1: the report stays where it is for 2.21 (revised below).
  - The config key order is observable, so `DEFAULT_PACKAGES` stays (§4.1).
  - `buildReport`'s signature does not change (§4.7).
  - The budgets now include `claudeMdBytes` and `aikbBytes` (§6).
  - The page-fact details were corrected (§4.3).
- **Minors.**
  - The validator returns a message, not a throw (§4.2).
  - `audit.js:1616` and `build-finish.js:339` were added to the table (§4.2).
  - Helper registration order is kept (§4.4).
  - The tie-break question is gone with `SETTLE_ORDER`.
  - The two order tests already exist (§6).
- **The critique's open questions:**
  - the operator chose "core owns the shape a site can see" (§1, recast by the advisor below);
  - the operator chose one ordered list of steps (§3);
  - Claude took `page.facts[name]`, as the critique recommended (§4.3). The operator was not asked.
    This was first recorded here as the operator's decision, and corrected at the first pulse. The
    operator kept it when asked at that pulse.

### 2026-12-02: the first pulse's look, by the advisor

The operator could not look, and asked the advisor to stand in. The advisor read §1 and §5 against
one question: does the move table do what §1 says, and nothing more? It found that the table
matches §1, and that the code rows cover the four runtime importers (`build-finish.js:19`,
`handlebars-helpers.js:4`, `kiss-page.js:38`, `page-registry.js:18`). It made three corrections,
all applied:

- §4.2's last row moves, as `wants`.
- The page-option message keeps its view, because core's wrapper appends it.
- §5's `kiss-page.js` row names the `references` → `facts` field.

Two things were measured the same day:

- Nothing enumerates `state.build.runs` or `state.build.results`: a grep for `Object.values`,
  `Object.entries`, `Object.keys` and `in` over them exited 1.
- `.references` is read in `lib/` only by the packages step (`build-finish.js:1045,1051`) and by
  `kiss-page.js:413`. In `test/`, `kiss-page.test.js` reads it in 8 assertions, and
  `packages.test.js:369` mentions it in a comment.
- **Not re-derived.** The minors and the test-line cites came from the critique, which ran nothing.
  They are relayed claims, read before the code that rests on them (§6).

### 2026-12-02: the first code slice, the pins (before the registry)

- **The relayed claims were read in `lib/`**, and each holds:
  - `audit.js:1613–1618`: `servedAs` is `typeof inPackage === 'string'`.
  - `page-registry.js:247–261` logs, pushes `{ view, buildTo, error }` and returns `null`. It
    never throws.
  - `kiss-page.js:385` is the second write site, and calls `describeOutput` with `_wants()`.
  - `kiss-page.js:111–122`: `references` reads `read`, the UTF-8 round trip, and `links` reads
    `html`.
  - The built-in helpers register in this order: `markdown sass offset stringify lookup
canonical absUrl asset link isActive env scormBridge consentHead …`. No test pins
    `Object.keys(kiss.handlebars.helpers)`. `scormBridge` keeps its position after `env`.
  - The test cites hold: `build-finish.test.js:22`, `build-report.test.js:739`, and
    `build-state.test.js:40,120,128` (the `packages` lines; `runs:` and `results:` are at 115
    and 126).
  - `bannerTexts` is `state.render`'s, written by `kiss.js:751` and read by
    `build-finish.js:527`. It is consent's state, for the consent move.
  - `test/aikb.test.js:113–117` reads the helper roster from `handlebars-helpers.js` alone. It
    widens to `learning-packages.js` with the move (§4.4).
- **The pins are in `f355358`.** They pass on main, so `red-first` says "proves nothing" for
  `package-membership.test.js`, as a pin should. Each was seen to bite under one scratch edit,
  restored before the commit:
  - a `packages` gate added at the link-scan list (`build-finish.js:339`) failed the orphan pin;
  - the same at the audit list (`:443`) failed the fragment pin;
  - consent's gate removed (`handlebars-helpers.js:624`) failed the consent pin;
  - the view dropped from the message failed both message pins;
  - a `packages` gate added to the registration check failed the `packages: false` message pin.
- **The entry-order test** covers `config.js`, `build-finish.js` and `kiss.js` now
  (`test/integration/esm.test.js`). A planted `config.js` → `build-finish.js` load-time read
  failed the `build-finish.js` case with `ReferenceError: Cannot access 'SETTLE_STEPS' before
initialization`. `learning-packages.js` and `extensions.js` join it in the registry's commit,
  since on the base they would fail only for not existing.

### 2026-12-02: the packages move (`fc4e4a1`)

Built as §2–§5 say, with these details the draft left open:

- **`pageOptionProblem(options)`** is the one function `page-registry.js` calls. It returns the
  first extension's message, and core appends ` (<view>)`.
- **`describeOutput`'s `wants`** is `{ facts: PageFact[], integrity }`. `facts` is
  `Object.fromEntries` of each wanted fact's `extract(read)`, or `null` when none is wanted.
- **`SETTLE_STEPS`** is `SETTLE_ORDER.flatMap(...)` over `CORE_STEPS` and `extensionSteps()`. A name
  nothing claims is left out, not thrown on at load; `test/unit/extensions.test.js` holds the two
  lists equal. The packages step's ordering comment moved to `SETTLE_ORDER`.
- **`build-state.js` imports `extensions.js`** for the two state builders. Its typedefs reference
  `learning-packages.js` by a JSDoc `import()` only, so a grep for that file name in `lib/` matches
  `build-state.js` as well as `extensions.js`; only `extensions.js` imports it at runtime.
- **The public type closure is 18 files**, not the seven §5 listed: `types/kiss.d.ts` reaches
  `aikb`, `audit`, `build-report`, `cache-headers`, `config`, `consent`, `css-purge`,
  `dependency-graph`, `html-split`, `images`, `output-registry`, `packages`, `partials`,
  `pipeline`, `redirects`, `robots` and `utils` transitively (a walk of every `import("./…")` and
  `from './…'`). All 18 are byte-identical after `npm run types`.
- **`anyAnnotations` rose to 69 on the first run** (`resolveExtensionConfig`'s `supplied`). It is
  `unknown` now, and the count is back to 68. The `{any}` on `resolvePackages` moved with it.

### 2026-12-02: the advisor's review, the operator deferring

The advisor (Fable) reviewed the contract after the revision above. The operator said they had not
fully understood the choices put to them and deferred to the advisor. What changed:

- **"Core owns what a site sees" is no longer a rule (§1).** The roadmap's Phase 4 lists "its
  section of the build report" among what an extension declares, and the question put to the
  operator did not show that line. The advisor kept the 2.21 scope unchanged: the report and
  `check` code stay where they are. It declined to make that a rule, because owning the report for
  good would leave packages code in core at the Phase 5 split. Its reason for deferring: the
  roadmap's order gives packages "steps and outputs" and puts the report section with consent.
  The public `BuildReport` type is the open question for that move. `types/kiss.d.ts` imports
  `./build-report.js` ten times (measured 2026-12-02).
- **§3 and §4.5 agree.** `SETTLE_STEPS` stays a constant built at load; `build-finish.js` passes
  the step `context`; the entry-order test covers `build-finish.js` and `kiss.js`.
- **§6 gains four evidence items:**
  - the relayed claims, read before use;
  - the pin tests, shown to bite;
  - the writer path through `fleet-check` on a copy of example 13;
  - the bench, run on the base and the branch.
- **§4.7 names the remainder:** after 2.21, core still holds packages' report and `check` code.

### 2026-12-03: purge and images, the second move (2.22)

Branch `refactor/purge-images-extension`, session file
`planning/sessions/2026-12-03-purge-images-extension.md`. Everything below was read from `lib/` on
2026-12-03 unless marked inferred.

**Revised the same day, after the adversarial critique** (a fresh-context agent, read-only, given
the section and the code). The first draft moved `{{image}}`, the image index and the cache-safety
check too. Two findings stopped that, and the operator chose the narrower move for both:

1. **`{{embed}}` draws its poster with `{{image}}`'s code.** One closure, `imageMarkup`
   (`handlebars-helpers.js:862`), is called by `image` (`:847`) and by `embed`'s `posterMarkup`
   (`:997`, `:1004`). Embeds move in step 3. Moving `image` now needs a seam through which a
   helper hands code back to core, designed from one example, which step 3 would redo (an
   extension may not ask another anything, §1). **`{{image}}`, `imageMarkup` and the image index
   stay in core until embeds move** (operator, 2026-12-03).
2. **The cache-safety check is a folder check built from `config.js`'s private parts**
   (`folderLocations` `:604`, `realFolder` `:585`, `DERIVED_FROM_SRC` `:508`), which an extension
   file cannot import without a cycle (`config.js` imports `extensions.js`, `:11`). It uses nothing
   from `images.js`. **It stays in core**, beside its twin `assertBuildFolderIsSafe` (operator,
   2026-12-03).

The decisions from the open stand: the config slot learns a path (no site edits its config);
`kiss-ssg images` and `sharp` stay in core (commands and dependencies stay reserved, §7); one
session builds it.

**Two extension files**, each a leaf by §2:

| Extension | File                       | `name`   | Wraps (leaves, measured: none reaches `extensions.js`) |
| --------- | -------------------------- | -------- | ------------------------------------------------------ |
| Purge     | `lib/purge.js`             | `purge`  | `css-purge.js`                                         |
| Images    | `lib/responsive-images.js` | `images` | `images.js`, `image-encode.js`, `images-sweep.js`      |

`BUILT_IN_EXTENSIONS` becomes `[purge, images, learningPackages]`: settle order is `SETTLE_ORDER`'s,
not this list's, so the list's order only decides the order of the per-slot loops. The file names
follow `learning-packages.js` (the feature, wrapping the mechanism).

**Types are a constraint, not a choice.** `types/config.d.ts` imports `./css-purge.js` (`KissPurge`)
and `./images.js` (`KissImages`), so both files' exports are in the public type closure.
`resolvePurge`, `resolveImages`, `DEFAULT_IMAGES`, `createImageIndex` and their JSDoc stay where
they are; the extension files import them. Evidence: after `npm run types`, no file in the public
closure (walked from `package.json`'s `types`, `types/kiss.d.ts`: 19 files on 2026-12-03) has
changed. Internal declarations do change (the purge slice moved `build-finish.d.ts`,
`build-state.d.ts` and `extensions.d.ts` and added `purge.d.ts`, none of them public): corrected at
the purge slice, where the first draft's "`types/` unchanged" was found too wide.

#### §4.1 widened: a key may be a path

`config.key` may be a dotted path (`'assets.purge'`, `'assets.images'`). `resolveExtensionConfig`
matches it as a string, exactly as today. Core still owns where the key sits and its default
(`DEFAULT_ASSETS.purge: null`, `images: null`, `config.js:304,308`), and calls
`resolveExtensionConfig('assets.purge', config.assets.purge, tools)` at the line that calls
`resolvePurge` today (`:1187`), then `'assets.images'` at `:1188`. Nothing a site sees moves: the
key, its place, its default, the order of resolution (so which error a site with several bad keys
sees first) and every message. `assertImageCacheIsSafe` stays at `:1196`. `config.js` then imports
neither `css-purge.js` nor `images.js`.

#### §4.6: state

- **Per-build** (`state.build.extensions[name]`, built by `freshBuild()`, reset with the build):
  purge's `{ run, result }` (from `runs.purge`, `results.purge`); images' `{ run, result }` (from
  `runs.images`, `results.images`). `results.purge` has no reader in `lib/` (grep, 2026-12-03).
- **Instance** (`state.extensions[name]`, built once, outside the reset): images' `{ outputs }`, the
  variants the last encode wrote (from `state.assets.imageOutputs`, kept across builds as today,
  `rebuild.js:81`). No widening of `state.instance()`: it still takes no argument.
- **Stays in core:** `state.render.imageIndex` (its writer, `{{image}}`, stays) and
  `state.site.imageCacheDir` (resolved at construction in the directory of construction,
  `kiss.js:653`, like the folders). No `reset` hook is needed.
- **Result timing:** each step writes its result where it does today, read off `state.build` after
  its awaits. The capture-early pattern packages uses (`learning-packages.js:136`) is not adopted
  on this branch: it would change which build a late result lands in if a replay ever overlapped a
  settle, a case nobody has shown (inferred) and this move should not decide.

#### §4.5: the two steps

Both keep their names, stages, latches, skip rules, failure views (`<purge>`, `<images>`,
`<images: img/x.jpg>`) and log lines word for word (pinned: `test/integration/css-purge.test.js:166`,
`test/integration/images.test.js:215`; the fleet check reads `Purged …` and fails when the two
sides' reach differs). `SETTLE_ORDER` is unchanged. A step reads core state as packages' does:
purge the stack, the manifest and the output registry; images `state.render.imageIndex`,
`state.site.imageCacheDir`, `state.site.run` (the `kiss-ssg images` sweep request) and the output
registry. `writeRoot` comes through `context`, as it does for packages. `build-finish.js` then
imports none of `css-purge.js`, `image-encode.js`, `images-sweep.js`.

#### Core's remaining reader of the moved state

| Reader                             | Reads                       | Why it stays in core for 2.22                                                                                 |
| ---------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| The report (`build-finish.js:183`) | images' per-build `result`  | §4.7: the report section is reserved until consent                                                            |
| The asset copy (`assets.js:279`)   | `config.assets.purge.files` | a file the purge will rewrite is not minified at copy time; the purge minifies it after (`AIKB/css-purge.md`) |

The second row was found at the purge slice's pulse (2026-12-03), not by the critique: core reads
purge's resolved setting at copy time, before the settle, because "purged first, minified once"
needs the copy to hold back. It reads the config value, as `{{link}}` reads `config.packages`
(§4.2), not the extension's state.

The image index's core readers (cache headers `build-finish.js:835`, the watch rebuild
`rebuild.js:663`, the helper deps `kiss.js:756–764`) read core state, not the extension's.

#### What stays where it is

- `{{image}}`, `imageMarkup`, `ImageDeps` and their `images.js` / `image-header.js` imports in
  `handlebars-helpers.js`; `createImageIndex` in `build-state.js`; `assertImageCacheIsSafe` in
  `config.js` (above).
- `lib/css-audit.js` (`kiss-ssg css`) keeps importing `css-purge.js`; `lib/run-state.js` keeps
  importing `images-sweep.js`'s `sweepRequest`; `bin/` keeps `kiss-ssg images`. Commands are
  reserved (§7). `lib/audit.js:12` keeps importing `image-header.js`.
- `sharp` stays in `package.json`'s `dependencies` (Phase 5).

#### The suite and docs that move with it (named by the critique)

- `test/unit/build-state.test.js`: the lines pinning `runs`/`results` `purge`/`images`,
  `imageOutputs` and `extensions` (12 lines match the moving keys' pattern, measured by the
  critique; each is read before it is changed).
- `test/unit/build-finish.test.js:57`: the fixture's `extensions: { packages: {} }` gains the new
  names, or `reportInputs` throws reading `extensions.images.result`.
- `test/unit/extensions.test.js:88–108`: the two state builders' `toEqual({ packages: … })`.
- `test/integration/esm.test.js:90–96`: the entry-order list gains `purge.js` and
  `responsive-images.js` (§3).
- `AIKB/purge.md`, `AIKB/responsive-images.md` and their `CLAUDE.md` table rows (`test/aikb.test.js`
  fails without them); `AIKB/extensions.md`, `AIKB/build-finish.md`, `AIKB/build-state.md`,
  `AIKB/config.md`; the comment at `images-sweep.js:12` that names `encodeImages` in
  `build-finish.js`.
- `planning/budgets.json`'s `coreLines` likely grows by the two files' headers: re-recorded in its
  own commit that says why.

#### Evidence (beside §6)

- The fleet list, main against the branch, each site's reach equal on both sides (purge:
  a1k9training, diploma-msc; `{{image}}`: a1k9training, k9-solutions).
- The encode path once: a1k9training with its committed encode cache removed, so `encoded > 0` on
  both sides (no fleet site encodes anything with its cache in place: 483 of 483 variants cached,
  2026-12-03).
- The `build-state` and `extensions` pins changed only in the property path they read, never the
  value.
- `npm run types`: no file in the public type closure changed.

### 2026-12-03: consent and embeds, the third move (2.21.2)

Branch `refactor/consent-embeds-extension`, session file
`planning/sessions/2026-12-03-consent-embeds-extension.md`. Everything below was read from `lib/` on
2026-12-03 unless marked inferred.

**Revised the same day, after the adversarial critique** (a fresh-context agent, read-only, given
the section and the code: 0 blockers, 3 majors, 7 minors). Each major was re-derived before it was
acted on, and each is folded in below where it applies:

- **The report slot is `collect` only** (operator's choice). `bin/kiss-ssg.js:28` imports
  `formatReport` from `build-report.js` at its top, and lazy-loads `css-audit.js` "so no other
  command loads PostCSS" (`:100–104`). A registry import in `build-report.js` would load every
  extension, the purge chain and the six consent modules into every command.
- **The logo moves whole, with the manifest in the context**, not as an `assetUrl` that cannot say
  whether to add the site prefix.
- **The helper roster test reads `HELPER_ORDER`** (`test/aikb.test.js:119–124` reads
  `registerHelper('…'`, which the returned shape no longer has).

The minors are folded in where they apply: the counts, the `embed` key, the frozen JSDoc, the
readers table, the `pageChecks` rules, the `provides` defaults, the suite list.

**Decided at the open and since (operator, 2026-12-03):**

- the move takes everything step 2 parked: `{{image}}`, `imageMarkup`, the report section's
  collection;
- helper key order is kept by a `HELPER_ORDER` list (below);
- the poster reaches `{{image}}`'s code through something the images extension **provides** and
  core hands on, never by consent importing images code. The roadmap's Phase 5 ships
  `@kiss-ssg/consent` (consent manager and embeds) and `@kiss-ssg/images` apart.

**One extension for consent and embeds**, `lib/consent-manager.js`, `name: 'consent'`. It wraps the
six leaves `consent.js`, `consent-client.js`, `consent-gate.js`, `consent-ui.js`,
`consent-record.js` and `embed.js` (their imports read: none reaches `extensions.js`). One, because
Phase 5 packages them together, `config.embeds` is derived from the resolved consent, and `{{embed}}`
uses consent's failure rule, `packaged` test, words and `serviceParams`. `{{image}}` joins the
`images` extension (`lib/responsive-images.js`). `BUILT_IN_EXTENSIONS` becomes
`[purge, images, learningPackages, consent]`.

#### §4.1 widened again: two keys, one derived

`config` may be an array of `{ key, resolve }`. `resolve`'s tools gain `resolved`: the config object
as resolved so far, read-only. `config.js` keeps both keys at their positions today: `consent:` in
the literal (`:1149`), `embeds: null` after it, then `config.embeds = resolveExtensionConfig('embeds',
supplied.embeds, { …, resolved: config })` at `:1160`, after the `cleanBuild` check, as today.
Consent resolves first, so which error a site with several bad keys sees first is unchanged.
`config.js` then imports neither `consent.js` nor `embed.js`.

#### §4.4 widened: `HELPER_ORDER`, a returned record, and a wider context

- **The slot returns, it does not register.** `helpers(hbs, context) → Record<name, fn>`. The
  registry registers every extension's helpers in **`HELPER_ORDER`**, one frozen list of names in
  `lib/extensions.js` beside `SETTLE_ORDER`: `scormBridge, consentHead, consentBanner,
consentScript, image, embed, consentSettings, consentTable, consentRecord`, today's order after
  `env` (`handlebars-helpers.js:597–1035`). A unit test holds it equal to the names the extensions
  return, each exactly once, as `SETTLE_ORDER`'s does. Packages' `scormBridge` changes to the
  returned shape.
- **`HELPER_ORDER` does not decide `embed`'s key.** `kiss.js:4` registers handlebars-layouts
  (`extend`, `embed`, `block`, `content`) before the built-ins, and kiss's `{{embed}}` overrides
  layouts' `embed`, so the key keeps layouts' place. That holds only while kiss registers after
  layouts; the list's order governs the other eight.
- **The pin** (`test/integration/extension-pins.test.js`, `5b7c897`): `Object.keys(kiss.handlebars.helpers)`
  after construction, measured on the base, seen to fail when the extension call moved. It must pass
  unchanged at every slice.
- **The roster test reads `HELPER_ORDER`.** `test/aikb.test.js:119–154` builds the documented
  roster from `registerHelper('…'` in each extension file and asserts `scormBridge` is in it; it
  reads core's names from `handlebars-helpers.js` as today and the extensions' from `HELPER_ORDER`,
  in the same commit as the shape changes. `test/unit/extensions.test.js:91` is its sibling.
- **The context** grows from `{ config, logger }` to:

  | Field        | What                                                               | Who needs it              |
  | ------------ | ------------------------------------------------------------------ | ------------------------- |
  | Field        | What                                                               | Who needs it              |
  | ------------ | ------------------------------------------------------------------ | ------------------------- |
  | `askedBy`    | `(options) → 'view / served path'`, core's function today (`:392`) | consent's failure rule    |
  | `lookupPage` | as `kiss.js:745` passes it                                         | `ui.policy`, `ui.history` |
  | `assets`     | the asset manifest, as `kiss.js` passes it (`deps.assets`)         | `ui.logo` (`:683–697`)    |
  | `images`     | `{ locate, recipe, index }`, as `kiss.js:756–764` passes it        | `{{image}}`, the poster   |
  | `state`      | this extension's instance state, `state.extensions[name]`          | consent's `bannerTexts`   |
  | `provided`   | what every extension provides (below)                              | `{{image}}`, the poster   |

  `logoUrlFor` and `consentUrl` move whole into the consent extension, with their own copies of
  the two private patterns (`NOT_OURS` `:250`, `splitSuffix` `:264`), as `posterMarkup` already
  inlines the first (`:1000`): a lookup function returning a string could not tell consent whether
  to add the `siteUrl` prefix (an external logo is returned untouched, an emitted one is prefixed).
  `utils.js` is in the public type closure and may not gain exports. `recordBanner` goes: consent
  writes its own `state.bannerTexts`. `kiss.js` passes `extensions: state.extensions` into
  `registerHandlebarsHelpers`'s deps; a caller that passes none (three call sites, in
  `embed.test.js`, `handlebars-helpers.test.js` and `scorm-bridge.test.js`, grep 2026-12-03) gets
  `freshExtensionInstanceState()`.

- **`images` defaults move, built once.** The bare-caller default (`locate: () => null`, the recipe
  from `resolveImages`, a fresh `createImageIndex()`, `:101–105`) is built **once, by the
  registry**, before `provides` runs, from a function the images extension exports. `provides` and
  `helpers` then see the same `context.images`, so `{{image}}` and the poster record into one
  index. `handlebars-helpers.js` stops importing `images.js`.

#### A new slot: `provides`

`provides: { [capability]: (context) → value }`. The registry calls each before any extension's
`helpers`, with the same context minus `provided`, and hands the merged record to every
extension as `context.provided`. Images provides `imageMarkup(asked, hash, options, label) →
string`, today's closure (`:862–942`) moved whole into `lib/responsive-images.js`. `{{image}}`
calls `context.provided.imageMarkup(asked, hash, options, 'image')`, not a second copy, so it and
the poster share one closure over one `context.images`. Consent's `posterMarkup` calls the same,
keeping its own label (`embed "x" poster=`) and its independence from a site that overrides
`{{image}}`. No branch handles a missing provider: in 2.21.2 one always exists, and the Phase 5
split decides what a site without images sees. Two extensions providing one capability is a
unit-test failure, like a duplicate step name.

#### A new slot: `pageChecks`

`pageChecks: [(output) → string|null]`, run on each rendered HTML page's bytes before anything is
added to them, at the place `kiss-page.js:439–445` runs `consentWiringProblems` today. Core keeps
the wrapper: it appends ` (<view>)`, throws in a build and warns in dev, as `pageOptions` keeps its
wrapper (§4.2). Consent's check returns `consent: <problems joined by '; '>` or `null`, so the
message is word for word today's. `kiss-page.js` then imports no consent module. Two rules:

- the wrapper decides dev from the page's own `this._dev` and logs through `this.logger`
  (`kiss-page.js:443`), never `config.dev`;
- consent's check does not gate on `config.consent`: today it runs on every HTML page, and the
  wiring pin (`gated.hbs`, no `config.consent`) depends on that.

#### §4.5: the two steps

`bannerRegistry` and `consentClient` move into `consent-manager.js` with their names, stages,
latches, skip rules, failure views (`<consent-banners>`, `<consent-client>`), output owners and log
lines word for word. `SETTLE_ORDER` is unchanged. `StepContext` gains `loadMinifier` (from
`kiss-page.js`, `build-finish.js:565`). Per-build state: `state.build.extensions.consent =
{ registry, client, clientName }`, from `runs.bannerRegistry` and `runs.consentClient`. The banner
step reads `state.extensions.consent.bannerTexts`.

**The cache-header step's reader.** `writeHostCacheHeaders` passes `consentClientName()` whenever
`config.consent` is set (`build-finish.js:679`). It reads
`state.build.extensions.consent.clientName ?? null` instead, which the `consentClient` step sets
from `consentClientName()` whenever `config.consent` is set, synchronously, before its first
`await`. `consentClient`
precedes `cacheHeaders` in `SETTLE_ORDER`, and cache headers skip a dev or failed build, so the
value it reads is today's in every case it acts. `build-finish.js` then imports no consent module.

#### §4.6: state

- **Instance:** consent's `{ bannerTexts: Map }`, from `state.render.bannerTexts` (written by every
  render, only grows, outside the reset as today).
- **Per build:** consent's `{ registry, client, clientName }` (above).
- **The image index stays core state** (`state.render.imageIndex`, reset in place at
  `build-state.js:305`, so a captured reference never goes stale). Its readers are core's
  (cache headers `build-finish.js:683`, the watch rebuild `rebuild.js:664`) and two extensions'
  (`{{image}}`'s and the poster's markup, through `context.images`; images' encode step). Moving it
  into images' instance state would make consent read another extension's state through the
  poster, and core read it twice. So **`build-state.js` keeps importing `createImageIndex` from
  `images.js`**: this narrows the open's criterion, by Amendment.

#### §4.7 specified: the report section

`report: { key, collect(state, context) → raw }` (operator, 2026-12-03, after the critique's M1).
Core keeps each key's position, as the config slot does (§4.1); the extension supplies the raw
value.

- `reportInputs` (`build-finish.js:126`) keeps its literal and calls
  `collectReportSection(key, state, context)` at the `packages`, `consent` and `images` keys.
  Packages' and images' `collect` read their stored result; consent's is today's `consentFor`,
  re-derived at every assembly, `refreshReport()` included. Its context carries `stackForRecord`.
  `build-finish.js` already imports the registry, so no module gains a load.
- **Mapping and the summary stay in `build-report.js`**, beside the public types:
  `buildReport`'s mapping out of staging, each section's failure rule (packages mapped whatever the
  failures; consent and images `null` on a failed build, pinned in `5b7c897`), `formatReport`'s
  package and consent lines, and `packageSize`. `build-report.js` keeps importing only
  `node:path`, so no command loads an extension. **This is the remainder after 2.21.2:** core holds
  the shape, mapping and summary of three extensions' report sections. The Phase 5 split decides
  where they go.
- **The public types stay where they are.** `BuildReport`, `BuildPackage`, `BuildImages` and the
  `import('./consent.js').BuildConsent` reference keep their files. The public closure is 18 files
  from `types/kiss.d.ts` (walked 2026-12-03), and none may change. **Their JSDoc prose is frozen
  too**: `types/config.d.ts` and `types/build-report.d.ts` carry comments word for word, so a
  comment edited in `config.js` or `build-report.js` breaks the closure. The section's first slice
  commits the walk as a test, so "18" is not re-counted by hand.
- **`check.js`'s packages and consent diffs are out.** `kiss-ssg check` reads the report JSON
  through `fs` and `path` alone (its imports, read 2026-12-03); it is a command, and commands are
  reserved (§7).

#### Core's remaining readers after this move

| Reader                                         | Reads                                                     | Why it stays                                                 |
| ---------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ |
| `audit.js:13–18`                               | `consent.js`'s `TRACKER_ORIGINS`, `scriptKind`, …         | audit checks move as contributions, after this phase's moves |
| `thirdPartyOrigins` (audit), in `reportInputs` | the page facts                                            | as above                                                     |
| consent's `collect`, the banner step           | `entry.page.audit.consent`, an audit page fact            | the fact is audit's, read through core state                 |
| `{{link}}` and consent's `packaged`            | `config.packages`, `options.package`                      | membership is a core fact (§1)                               |
| `build-state.js`                               | `createImageIndex`                                        | the index is core state (§4.6 above)                         |
| `config.js`                                    | `assertImageCacheIsSafe`                                  | step 2's reason, unchanged                                   |
| `build-report.js`, `config.js` JSDoc           | `consent.js`, `packages.js`, `images.js` types            | the public closure                                           |
| `build-report.js`                              | the three sections' mapping, failure rules, summary lines | §4.7 above: no command loads an extension                    |
| `build-finish.js` cache-header step            | `state.build.extensions.consent.clientName`               | cache headers become a host adapter later                    |
| `cache-headers.js:20,63`                       | the `kiss-consent.<10 hex>.js` name's shape               | as above; tied to `consentClientName()`                      |
| `markdown-copy.js:51–68`                       | embed and consent markup selectors                        | the agent copy of each page; no import                       |
| `css-audit.js:165`                             | any `data-kiss-` attribute (consent's among them)         | `kiss-ssg css`: commands are reserved (§7)                   |

None of the last four imports a consent module; the Phase 5 split has to know them.

#### Slice order

1. **Pins** (`5b7c897`): helper key order; packages, consent and images on a failed build; the
   summary's last lines; the wiring-check message in a build and in dev.
2. **The report slot's `collect`**, with packages and images: the fleet reaches both, packages
   through `packages-site` (`scripts/fleet-sites.json`, entry `--package`; §6's "no fleet site"
   was written before that site joined the list) and images through a1k9training and k9-solutions.
   The public-closure walk becomes a test here.
3. **Every extension helper at once**: `HELPER_ORDER`, `provides`, `{{image}}` into the images
   extension, and consent's six helpers and `{{embed}}` into `lib/consent-manager.js` with the
   banner texts as its instance state, with the roster test. Re-cut at the slice (2026-12-03):
   `{{image}}` sits between `consentScript` and `embed` in the key order, so the registry could
   not register it while core still registered the consent helpers after it, without moving
   `image` ahead of `consentHead`. The helpers move together, or the order pin fails.
4. **Consent's remainder**: config (`consent`, `embeds`), `pageChecks`, the two steps and their
   state, report `collect`.

#### The suite and docs that move with it

- `test/unit/build-state.test.js` (the `bannerTexts`, `runs.bannerRegistry`/`consentClient`
  lines), `test/unit/extensions.test.js` (the state builders' `toEqual`, `registerExtensionHelpers`
  at `:91`), `test/unit/build-finish.test.js`'s fixture `extensions`, `test/aikb.test.js`'s roster,
  `test/integration/esm.test.js`'s entry-order list (gains `consent-manager.js`).
- `AIKB/consent-manager.md` and its `CLAUDE.md` row; `AIKB/extensions.md`,
  `handlebars-helpers.md`, `build-finish.md`, `build-state.md`, `kiss-page.md`, `config.md`,
  `responsive-images.md`, `consent.md`, `embed.md`, `images.md`. Before the commit that moves a
  name, `git grep` it across `AIKB/`, `CLAUDE.md` and `lib/` comments.
- `planning/budgets.json`: re-recorded in its own commit that says why.

#### Evidence (beside §6)

- Imports: no core module imports `consent.js`, `consent-client.js`, `consent-gate.js`,
  `consent-ui.js`, `consent-record.js` or `embed.js` at runtime except `audit.js` (above); only
  `responsive-images.js` and `build-state.js` import `images.js`; `build-report.js` imports only
  `node:path`.
- The entry-order test gains `consent-manager.js`.
- The fleet, main against the branch, reach named: `{{embed}}` with a poster, `{{embed}}` without
  `config.consent`, and `{{image}}` (a1k9training); `{{image}}` (k9-solutions); packages
  (packages-site). Consent: example 14 from main and the branch, byte for byte and key by key.
- Paths the fleet and example 14 do not reach, pinned in `test/` before the consent slice if no
  test already covers them: a packaged page using the consent helpers (`consent.test.js:643–671`
  covers some; read before relying on it) and an external `ui.logo` on a site with a path prefix
  (no test today, per the critique).
- `npm run types`: no file in the public closure changed.

#### Built as (2026-12-03, `4722d76` to `d265f98`)

Where the code settled the section's details, or differs from what it says. The write-up of the
contract (the roadmap's next item) works from this, not from the draft above.

- **`provides` is `(hbs, context) → value`**, the helpers' signature, not `(context)`. It receives
  the core `HelperContext` without `state` or `provided`.
- **The bare-caller `images` default is built inside the provider** (`makeImageMarkup` in
  `lib/responsive-images.js`), not by the registry. It is still built once, because the provider
  runs once per helper environment and `{{image}}` and the poster both call what it returns.
- **The helper context has no `assetUrl` and no `trailingSlash`.** It is `{ config, logger,
askedBy, lookupPage, assets, images?, extensions? }`. Consent copies `NOT_OURS` and `splitSuffix`
  and reads `config.links.trailingSlash` itself.
- **`HELPER_ORDER` is applied by `registerExtensionHelpers`**, which collects every extension's
  returned helpers and registers them in that order. A name no extension returns is skipped, and
  `test/unit/extensions.test.js` holds the list equal to what the extensions return.
- **`pageChecks` sits in `lib/extensions.js` as `pageCheckProblem(output)`**, the first problem
  or `null`, on the pattern of `pageOptionProblem`.
- **The config slot may be an array** of `{ key, resolve }` (`ConfigKey`), and `ConfigTools`
  gained `resolved`. `config.js` passes `{}` for `consent` and `{ resolved: config }` for `embeds`.
- **The consent per-build state is `{ registry, client, clientName }`**, as drafted. `clientName`
  is set as the client step's first statement inside its async body, which runs synchronously
  until the first `await`.
- **`StepContext` gained `loadMinifier`**, and a `ReportContext` (`{ stackForRecord }`) was added
  for `collect`.
- **The slice order was re-cut at slice 3** (above): the helpers moved together.
- **Coverage added beside the moves:**
  - `test/unit/consent-manager.test.js`;
  - the `provides`, `helpers` and `report` slots in `test/unit/responsive-images.test.js`;
  - the cache-header pin for the client's name (`test/integration/consent.test.js`);
  - the external-logo pin.

### 2026-12-04: the write-up and the validation interface (`feat/finish-phase-4`, move 1)

The roadmap's exit, settled on 2026-12-04, leaves four moves: this write-up, audit checks as
contributions, host adapters, and model schemas. This section designs the first. It also
designs the one piece of the contract that does not exist yet: the validation interface that
config and model schemas are to share. The audit and host-adapter moves get their own sections
when they start.

#### The write-up

`AIKB/extensions.md` becomes the contract: each slot, its shape, the rules every extension
keeps (leaf imports, two state homes, `SETTLE_ORDER`, `HELPER_ORDER`, the collect-only report),
and the reserved slots named as Phase 5's (commands, agent lines, dependencies). It states only
what `lib/` holds at the commit that writes it. A slot this branch adds joins the doc in the
commit that lands its code, so the write-up lands first with the slots built so far, and grows
with each move. This plan stays as the history and the reasoning, and the doc links to it.

#### Facts the interface is designed from (read 2026-12-04)

- **Standard Schema v1** (`standardschema.dev`, read through a fetch agent): a schema is any
  object with a `~standard` property holding `version: 1`, `vendor`, and
  `validate(value) → Result | Promise<Result>`. A failure is `{ issues }`, each issue a
  `message` and an optional `path` of keys or `{ key }` objects. A success is `{ value }`, and
  whether `value` is transformed (an object schema dropping keys it does not name, a default
  filled in) is the library's choice, not the spec's. The spec's own advice for a consumer that
  needs a synchronous answer is to throw when `validate` returns a Promise.
- **Config resolves synchronously**, inside `new Kiss()`. Each resolver checks its own values
  and throws a sentence naming the key (`config.packages.schemas must be true or false
(received …)`, `lib/learning-packages.js`).
- **Page options are checked by `(value) => string|null`** (`pageOptions`, `pageOptionProblem`),
  run at registration. Learning packages' `package` option is the one user.
- **Models resolve asynchronously**, in each registration's promise (`lib/page-registry.js`).
  A failure is pushed to `state.failures.list` once per page; a bad item in a fan-out fails its
  own page and nothing else.
- **A folder model loses each record's file name.** `readModelsFromFolder`
  (`lib/model-resolver.js`) maps the files to their parsed contents and returns the data alone,
  so nothing after it can say which file a record came from.
- **An extension file imports only leaf modules** (§2), so a function both core and an
  extension call lives in a leaf module or is handed in.

#### The interface

One new leaf module, `lib/validation.js`, with one responsibility: run a Standard Schema and
say what failed, in kiss's words.

- `validate(schema, value)` → `{ value, issues }`, where `issues` is a list of
  `{ message, path }` with `path` flattened to strings (`{ key }` segments read through), and
  empty on success. It returns a Promise when the schema's `validate` does, and the value it
  received when the result is a success.
- `validateSync(schema, value, where)`: the same, for a caller that cannot wait. A Promise from
  the schema throws `<where>: the schema validates asynchronously, and this is checked while
new Kiss() runs`, the spec's own advice.
- `isSchema(value)`: whether `value` carries `~standard` with `version: 1` and a `validate`
  function, so an option can be checked for shape at registration.
- `issueLine(where, issue)` → `<where>: <path joined with dots>: <message>`, or
  `<where>: <message>` with no path: the one sentence shape every failure through the interface
  takes.

**Config through it, the smallest true set.** The roadmap's sentence ("checked through the same
validation interface extensions use for config") holds once one extension's config and the
model check call the same function. So the config slot gains one optional member,
`ConfigKey.schema`: a Standard Schema that `resolveExtensionConfig` runs through
`validateSync` before `resolve`, throwing the first issue's `issueLine`. Learning packages'
`config.packages` moves its six checks into a kiss-written schema object (`vendor: 'kiss'`),
with each message word for word as today. No other resolver changes: its throws stay where they
are, and converting them is not this branch's work.

**Model schemas through it.** Designed in full at their own section (move 4). What this
interface fixes now:

- the option is `schema` on `.page()` and `.pages()`, checked for shape by `isSchema` at
  registration through `pageOptions`, as `package` is;
- each record is validated after the model resolves and before the controller runs, so the
  schema checks what the file holds, not what a controller made of it;
- a failing record fails its own page with `issueLine(<the record's source>, issue)`, where the
  source is the file (`blog/post-1.json`), the file and index for a one-file array
  (`blog.json[3]`), or the URL and index; which means `readModelsFromFolder` must keep each
  record's file.

#### Two decisions for the operator

1. **Check only, or pass on the schema's output.** Passing on the output gives a schema's
   defaults and coercions to the template, and lets an object schema silently drop every field
   it does not name. Recommended: check only, the record reaching the controller and the
   template as written, so adding a schema never changes a page that passes it.
2. **What the tests and the example validate with.** "No schema library becomes a dependency"
   rules out a runtime dependency. Recommended: the suite uses hand-written Standard Schema
   objects, so no library joins `devDependencies` either. The clean room installs a real library
   (Zod or Valibot) in its own empty folder, which tests the interface against a library kiss
   never saw.

#### What moves with it

- `AIKB/validation.md`, a `CLAUDE.md` table row and `test/unit/validation.test.js` for the new
  module. The row grows `claudeMdBytes`, re-recorded in its own commit.
- `lib/learning-packages.js`, `lib/extensions.js` (`ConfigKey.schema`) and
  `test/unit/learning-packages.test.js`, whose message tests pin the six sentences.
- `npm run types`.

#### After the critique (a fresh-context agent, 2026-12-04, before any code)

Two blockers, five majors and three minors. Both blockers were re-checked against `lib/` and
hold. The operator decided the three choices the critique put open (2026-12-04, each the
recommendation). What is built is this, where it differs from the draft above:

- **B1: config throws the issue's message verbatim.** `issueLine`'s `<where>: <path>: <message>`
  cannot produce today's sentences (`config.packages.format must be 'imscp' or 'scorm12' …`,
  with no colon after the key). A kiss-written config schema's issue carries the whole
  sentence, and `resolveExtensionConfig` throws it unchanged. `issueLine` is the model path's
  shape only, and the draft's "one sentence shape every failure takes" is withdrawn.
- **B2: `schema`'s shape is checked by core, at registration.** `pageOptionProblem` runs inside
  `preparePage` (`lib/page-registry.js:247`), after the model and the controller, and once per
  item of a fan-out. So `isSchema` runs in `registerPage` before the chain, beside the view
  check, and fails the registration once. Model schemas are core, not an extension's option.
- **M1: pin all six messages in full before moving them.** Only three are tested, one of them
  in full; `dir`, `title` and `only` have no test. The pins are written first and pass on the
  base.
- **M2: a schema validates the supplied value, `undefined` meaning the default.** The resolver
  checks the merged value today; the two agree only under that rule
  (`test/unit/learning-packages.test.js:20` passes `dir: undefined`). The guard against a
  string being spread stays in `resolve`, the one function every caller reaches, and the tests
  that call `config.resolve` directly keep passing.
- **M3, the operator's choice: the shape-only resolvers move, not packages alone.**
  `config.packages`, `assets.purge` and `assets.images` become kiss-written schemas run through
  the interface, every message verbatim and pinned in full first. Consent and embeds keep their
  resolvers: they derive and merge, not only check. So the roadmap's sentence holds for every
  extension key whose resolver only checks.
- **M4: model-schema details, settled at move 4's own section.** That section must answer:
  - a `.page()` over a folder or array model: is it checked per record or as a whole?
  - the sources with no file: inline models, `undefined` models and auto-mapped `<view>.json`;
  - `redactUrl` on any URL source;
  - sources returned beside `data` rather than inside it, since `readModelsFromFolder`'s
    `.filter(Boolean)` would misalign a parallel list;
  - an index base matching the fan-out's `[item i]`, which counts from 1;
  - `.pages()` with a non-array model, which skips its schema as it skips its pages today.
- **M5: `schema` is taken out of the page options before `preparePage`.** The options are the
  template context and are written beside each page in dev (`kiss-page.js:87,536-537`), so a
  library schema object would reach the build folder.
- **Minor: one async `validate`, plus a sync call for kiss's own schemas.** A config schema is
  always kiss-written, so the sync helper throws on a Promise as a guard against kiss's own
  mistake, not a site's.
- **Minor: an index renders as `[0]`, a key as `.key`**, matching
  `config.assets.pipeline[0].run`.
- **Minor: watch the name clash.** `config.packages.schemas` (the SCORM schema files) is
  unrelated to the page `schema` option; the docs say so where both appear.
- **Decision 1, the operator's choice: check only.** The record reaches the controller and the
  template as written. A schema fails a bad record and changes nothing else.
- **Decision 2, the operator's choice: one devDependency, plus hand-written schemas.** One
  integration test validates through a real library kiss did not write, on every pull request;
  the budgets count only runtime dependencies. Hand-written schemas cover the edge cases (a
  Promise result, both path segment shapes). The clean room still installs its own library.
- **Also moving:** `test/unit/config.test.js`'s config-message tests, `test/unit/extensions.test.js`
  for `ConfigKey.schema`, `AIKB/learning-packages.md`, `AIKB/purge.md`,
  `AIKB/responsive-images.md`, and the `coreLines` re-record for the new module, in its own
  commit; `lib/validation.js` joins `test/integration/esm.test.js`'s first-import list.

Slice order for this move: (1) pins for every config message the three resolvers throw,
passing on the base; (2) `lib/validation.js` with its tests, doc and table row; (3)
`ConfigKey.schema` and the three resolvers converted; (4) the write-up of `AIKB/extensions.md`
as built.

#### Pulse 1 (2026-12-04): the resolver runs its schema, not the registry

Before slice 3, a grep of every caller of the three resolvers found that `resolveExtensionConfig`
is not the only door:

- `test/unit/css-purge.test.js:41` and `test/unit/images.test.js:75` call `resolvePurge` and
  `resolveImages` directly and expect their throws;
- `lib/responsive-images.js:166` calls `resolveImages(undefined)` for a caller with no build;
- `test/unit/learning-packages.test.js:14` calls the packages resolver directly (the critique's
  M2).

A `ConfigKey.schema` run only by the registry would strip the checks from every one of them. So
there is no `ConfigKey.schema`. Each of the three resolvers keeps its signature and runs its own
kiss-written schema through `validateSync` as its first step, throwing the first issue's message
unchanged, then fills the defaults as today. The schema object sits beside its resolver, in
`lib/css-purge.js`, `lib/images.js` and `lib/learning-packages.js`. The roadmap's sentence holds
the same way: the three keys and model schemas call one function, `validateSync` or `validate`,
in `lib/validation.js`. `lib/extensions.js` does not change in this slice, and
`test/unit/extensions.test.js` needs no `ConfigKey.schema` test.

### 2026-12-04: the audit becomes an extension, and features contribute checks (move 2)

**The operator's scope (2026-12-04):** Phase 5 gives the audit its own package
(`@kiss-ssg/audit`), so by the exit settled that day the audit is a feature, reachable only
through the contract. So move 2 is wider than "audit checks as contributions": the audit itself
moves behind the contract, and a feature contributes its own checks to it, consent's eight
first. The public `CHECKS` order does not move.

#### What a site can see of the audit (measured 2026-12-04, `lib/audit.js`, 1853 lines)

- **`CHECKS`**: 41 ids, frozen, in a public order. `config.audit.ignore`, the report's `check`
  field and the summary lines use them, and `CONTRIBUTING.md` says a new id is appended, never
  slotted in. Findings are sorted by their index in `CHECKS` before the report gets them
  (`auditBuild`), so who ran a check does not decide where its findings sit.
- **The `audit` and `thirdParty` report keys**, in that order, with `packages` between them and
  `consent` after (`lib/build-finish.js`'s `reportInputs`). The `Audit: <n> pages, …` log line
  and the per-check lines under it.
- **`config.audit`**: `{ check, ignore, privacyPage }` or a boolean, resolved by `resolveAudit`
  in `lib/config.js`, which checks each `ignore` id against `CHECKS`.
- **Public types**: `CheckId` (from `CHECKS`) in `types/config.d.ts` and `types/build-report.d.ts`.

#### Core's reaches into the audit today (grep of `lib/`, 2026-12-04)

| Importer              | What it reaches                                                                     | Where it goes                                        |
| --------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `lib/config.js`       | `CHECKS`, for `resolveAudit`                                                        | the audit extension's `config` slot                  |
| `lib/kiss-page.js`    | `extractPageFacts`, on every written page                                           | a `pageFacts` entry, always wanted                   |
| `lib/build-finish.js` | `auditBuild` (the step), `thirdPartyOrigins`                                        | the extension's `steps` and `report` slots           |
| `lib/audit.js`        | `consent.js` (`ADS_CMP_SIGNATURES`, `TRACKER_ORIGINS`, `matchesHost`, `scriptKind`) | the consent extension, with the checks that use them |

And one reach the other way: `lib/consent-manager.js` reads the audit's per-page facts
(`page.audit.consent`, `page.audit.html`) for the banner registry and its report.

#### The design

**A new extension file, `lib/launch-audit.js`, name `audit`.** `lib/audit.js` stays the work,
as `lib/css-purge.js` is purge's. The extension declares:

- `config`: `{ key: 'audit', resolve: resolveAudit }`. `resolveAudit` and its `CHECKS` check
  move out of `lib/config.js`; `DEFAULT_AUDIT` and the key's place stay core's, as every other
  key's default does. Its messages are pinned word for word first.
- `pageFacts`: one entry, `audit`, wanted on every HTML page, whose `extract` is
  `extractPageFacts`. The facts move from `page.audit` to `page.facts.audit`, with every reader
  following (below).
- `steps`: `audit`, `verify`, the body of today's `runAudit` from `lib/build-finish.js`. What
  it reads of core arrives in `StepContext`: `stackForRecord` and `writeRoot` already, plus
  `idSlugMismatch` (page identity's) and `auditContributions` (the registry's, below).
- `report`: the slot becomes a list, as `config` did, and the audit fills two keys, `audit` and
  `thirdParty`. Core keeps both keys' places in `reportInputs`.

**Page facts split by owner.** `extractConsent` (what a page carries of the consent manager)
moves to the consent extension as its own `pageFacts` entry, `consent`, wanted on every HTML
page. So the consent extension reads `page.facts.consent`, not the audit's facts, and the audit
reads consent's fact only through the contributed checks. `page.audit.html`, which consent
reads to find the HTML pages, becomes a test of the output path the consent side makes itself.

**A contributed check: the `auditChecks` slot.** `{ ids, run(audited, context, report) }`:

- `ids` are the check ids it runs, each already in `CHECKS`. A test holds the registry to it:
  every contributed id is in `CHECKS`, no id is run by two owners, and the audit's own checks
  plus every contribution cover `CHECKS` exactly.
- `run` receives the audited pages (each with its `buildTo` and its `page.facts`), a context
  (`siteUrl`, the resolved config, and the audit's shared helpers that a contribution needs:
  `thirdPartyTest`), and the audit's `report` function, which already drops an ignored id.
- The audit step asks `context.auditContributions()` for them and runs each after its own
  checks. Findings are sorted by `CHECKS` index afterwards, as now, so nothing a site sees moves.
- `lib/extensions.js` exposes `auditContributions()` and hands it in through `StepContext`,
  because `lib/launch-audit.js`, as an extension file, may not import the registry.

**Consent contributes its eight checks.** `checkConsent` and the helpers only it uses move to a
new leaf beside the consent modules, `lib/consent-audit.js`, which the consent extension
declares as `auditChecks: { ids: [the eight consent ids], run }`. `lib/audit.js` then imports
nothing from `lib/consent.js`. `thirdPartyOrigins`, `extractOrigins` and `thirdPartyTest` stay
in `lib/audit.js`: the `thirdParty` report and the non-consent checks read them too.

**What stays where it is, and why.** The image checks (`image-oversized`,
`image-location-metadata`, `img-not-responsive`) read `lib/image-header.js`, which is not the
images extension, and `host-unset` reads the two host writers' results through `state`; both
stay the audit's own checks. Moving them is not needed for the exit, and `host-unset` is
revisited at move 3 when the host writers move.

#### Slices

1. **Pins first**: `resolveAudit`'s messages word for word; one integration build of a consent
   fixture whose whole `report.audit`, `report.thirdParty` and `report.consent` are pinned, and
   the `Audit:` log line. All pass on the base.
2. **Page facts through the contract**: the `audit` and `consent` page facts, `page.audit` to
   `page.facts.audit`, every reader following (`consent-manager.js`, `build-finish.js`,
   `kiss-page.js`, `rebuild.js`).
3. **The audit extension**: `lib/launch-audit.js` with its config, step and report slots; the
   report slot as a list; `lib/config.js`, `lib/kiss-page.js` and `lib/build-finish.js` import
   nothing from `lib/audit.js`.
4. **Consent contributes**: the `auditChecks` slot, `lib/consent-audit.js`, and `lib/audit.js`
   free of `lib/consent.js`.
5. **The written contract** gains the two slots and the reaches list the exit test needs.

Each slice: the pins green, `npm test`, Codex at slice 3, and the fleet at slices 3 and 4 (the
`Reached:` line names no audit reach, so the evidence is whole reports equal, which the fleet
already compares).

#### Open for the critique

- Whether `page.facts.audit` for every HTML page changes when facts are extracted (today
  `describeOutput` extracts them unconditionally; `pageFacts` extracts only what `wants` asks).
- Whether the report slot as a list breaks `collectReportSection`'s one-owner-per-key rule.
- Whether moving `extractConsent` out of `extractPageFacts` changes anything the non-consent
  checks read from `facts.consent`.
- The name `lib/launch-audit.js` beside `lib/audit.js`.

#### After the critique (a fresh-context agent, 2026-12-04, before any code)

Two blockers, six majors, six minors. Both blockers were re-checked against `lib/` and hold.
Most of the findings (B2, M2, M3, M6, the lone-surrogate minor) came from one choice: routing
the audit's per-page read through `pageFacts`, which is HTML-only, on demand, round-tripped
and handed bytes alone, where the read is every output, always, on the string, and handed the
path. So that choice is withdrawn. What is built is this:

- **The per-page read stays exactly as it is; only who supplies it changes.** A new slot,
  `outputFacts: (html, outputPath) => facts`, which exactly one extension fills. The audit
  fills it with `extractPageFacts`. `describeOutput` asks the registry for it and stores the
  result at `page.audit`, as now, for every output, HTML or not. `lib/kiss-page.js` imports
  nothing from `lib/audit.js`, and no fact's value, timing or dev cost moves: the two pins
  added after the critique (a page written as JSON still runs `id-slug-mismatch`; `audit: false`
  still fills `thirdParty` and `consent`) hold it.
- **B1: the four names leave `lib/consent.js` for a leaf neither feature owns.** `scriptKind`,
  `matchesHost`, `TRACKER_ORIGINS` and `ADS_CMP_SIGNATURES` are used by `lib/audit.js`,
  `lib/consent.js` and `lib/consent-gate.js` only (grep, 2026-12-04). They move to a new leaf,
  `lib/web-scripts.js` (which scripts a browser runs, and which origins are trackers), that
  `lib/consent.js` re-exports, so no consent caller changes. `lib/audit.js` then imports
  nothing from a consent module.
- **The coupling that is not an import is carried to Phase 5 (the operator's choice,
  2026-12-04).** The audit's one read still extracts consent's markup (`extractConsent`, which
  shares the read's HTML helpers), and the consent extension still reads it off `page.audit`.
  Splitting it would bring back M2, M3 and M6. The roadmap names it as a third known exception,
  beside the image index and the packages report bits.
- **M1: the latch and the re-run.** The audit's result stays at `state.build.results.audit`,
  core's typed field, because `build-report.js`, `rebuild.js` and the report read it there.
  `lib/build-finish.js` gains `rerunStep(state, name)`, which finds a step by name in
  `SETTLE_STEPS` and runs it with its context. `lib/rebuild.js` calls it for `audit` in place of
  importing `runAudit`.
- **M4: `StepContext` gains `toReportedPath` and `auditLines`**, handed in as `packageSize` is.
- **M5: contributions are a parameter of `auditBuild`.** `auditBuild({ …, contributions })`
  runs each contribution's `run(audited, context, report)` after its own checks. Each audited
  page carries its `buildTo`, its `id` and all of its facts. The step passes
  `context.auditContributions()`; `test/unit/audit-consent.test.js` passes consent's directly.
  Consent's contribution runs whatever `config.consent` holds, because `consent-missing` and
  `consent-ads-cmp` fire when it is null.
- **The contribution's checks move to `lib/consent-audit.js`**, a leaf that imports
  `lib/consent.js` and `lib/web-scripts.js`. `thirdPartyTest` moves to `lib/web-scripts.js`,
  which both sides read.
- **The report slot becomes a list**, flattened by `collectReportSection`, and a test holds that
  no two extensions fill one key. The audit fills `audit` and `thirdParty`.
- **`resolveAudit` runs its schema through `validateSync`** when it moves, by move 1's rule for a
  resolver that only checks. Its four messages are already pinned.
- **Known reach kept in core:** `lib/build-report.js`'s `FILE_CHECKS` and `VALUE_CHECKS` sets
  name audit check ids, for the report's path mapping. Recorded for Phase 5.
- **The fleet cannot show the contributed checks:** no fleet site sets `config.consent`. Their
  evidence is the audit pin, the unit tests and example 14. _Corrected at pulse 3 (2026-12-04),
  measured:_ the fleet does reach them. `consent-missing` fires when `config.consent` is null,
  which is every fleet site, and six sites' check logs carry `consent-` lines, equal in count on
  both sides (swan-love 1, metacarpus 1, learna-kiss 153, oxford-medical 460, diploma-msc 1450,
  medulla 2294), with whole reports equal on all ten. The checks that need a consent config
  (`consent-ungated` and the rest) have example 14 and the pin as their evidence.

Also moving, from the critique's list: `test/unit/build-finish.test.js` (imports `runAudit`),
`test/unit/extensions.test.js:148` (`no extension fills report.audit`), `esm.test.js`'s
first-import list, `CONTRIBUTING.md`'s audit-check checklist (which names `auditBuild` and
`lib/audit.js`), AIKB docs and `CLAUDE.md` rows for `lib/launch-audit.js`,
`lib/consent-audit.js` and `lib/web-scripts.js`, the AIKB docs of `kiss-page`, `build-finish`,
`rebuild`, `audit`, `consent` and `config`, `npm run types`, and the `coreLines` and
`claudeMdBytes` re-records, each in its own commit.

**The second read (a fresh-context agent, 2026-12-04): no blockers, two majors, four minors,
each taken.**

- **`rerunStep(state, name, options)`.** `lib/rebuild.js` re-runs the audit with no options, so
  it logs, where the settle entry passes `quiet: Boolean(state.watch.inFlight)`. The step's
  `run(state, context, options)` takes the options, defaulting `quiet` as now, and `rebuild.js`
  passes `{ quiet: false }`. The latch reset stays in `rebuild.js`, the field being core's.
- **`thirdPartyTest` stays in `lib/audit.js`** and reaches the contribution through its context.
  It rests on `isLocalSiteUrl` and `bareHost`, which `site-url-local` and `thirdPartyOrigins`
  need too, so `lib/web-scripts.js` takes only `scriptKind` (with its private `JS_TYPES`),
  `matchesHost`, `TRACKER_ORIGINS` and `ADS_CMP_SIGNATURES`.
- Slice 2 runs `npm run types` and updates `test/unit/types.test.js`'s closure list:
  `types/consent.d.ts` re-exporting from `./web-scripts.js` brings `web-scripts.d.ts` in.
- `outputFacts` with no filler throws, as `collectReportSection` does, and a test holds that
  exactly one extension fills it: a `null` would silently empty the audit, `thirdParty` and
  consent's report.
- Slice 3 exports the audit's own check ids from `lib/audit.js`, so the coverage test (own plus
  contributed equals `CHECKS`) can run before the audit is an extension.
- **Type-only `import('./audit.js')` in JSDoc does not count as a reach**: the exit test is about
  runtime imports. `kiss-page.js`, `build-report.js` and `config.js` keep theirs, for
  `PageFacts` and `CheckId`.

Revised slices: (2) `lib/web-scripts.js`, and `lib/audit.js` free of `lib/consent.js`; (3)
`lib/consent-audit.js` and the `auditChecks` contribution through `auditBuild`'s parameter; (4)
`lib/launch-audit.js` with `config`, `outputFacts`, `steps` and `report`, `rerunStep`, and core
importing nothing from `lib/audit.js`; (5) the written contract and the reaches list.

### 2026-12-04: hosting, one extension with per-host adapters (move 3)

**The operator's choices (2026-12-04):** the Astro shape, one `hosting` extension whose hosts are
adapter objects, replacing the per-concern tables; and a Phase 5 package of its own,
`@kiss-ssg/hosting`, bundled by the preset.

#### What a site can see (measured 2026-12-04)

- **Config keys:** `host` (one name or a list), `redirects: { format }`, `cacheHeaders: { format }`,
  `securityHeaders` (a boolean). A `format` is a name, a writer function, or a list of them, and an
  explicit format wins over the one `host` implies. The accepted names are derived from the tables:
  `REDIRECT_FORMATS` (`netlify`, `firebase`, `vercel`, `htaccess`, `none`) and
  `CACHE_HEADER_FORMAT_NAMES` (`netlify`, `cloudflare`, `firebase`, `none`). `HOSTS` maps the five
  hosts (`netlify`, `cloudflare`, `firebase`, `vercel`, `github-pages`) to a format per concern, `null`
  for one kiss has no encoding for. `REDIRECT_FORMATS`, `CACHE_HEADER_FORMAT_NAMES` and `HOSTS` are
  exported from `lib/config.js` and appear in `types/config.d.ts`.
- **Files:** `redirects.json` and the chosen host files (`_redirects`, `redirects.firebase.json`,
  `redirects.vercel.json`, `redirects.htaccess`); `cache-headers.json` and `_headers` (merged into a
  site's own, between `BLOCK_START` and `BLOCK_END`) or `cache-headers.firebase.json`;
  `security-headers.json` and the same host files.
- **Report keys:** `redirects` (the files, the rules, and the rename findings measured against
  `last-build.json`) and `cacheHeaders`. **Log lines:** the unset-format warning, the stale-file
  warnings, the uncovered-host warnings, the Firebase notices, and the three security notices.
- **Public API:** `Kiss.renderRedirects`, `.renderRedirectsJson`, `.renderFirebaseRedirects`,
  `.renderVercelRedirects`, `.renderHtaccessRedirects`, `.renderCacheHeadersJson`,
  `.renderHeadersBlock`, `.renderFirebaseCacheHeaders`, as statics and as named exports of
  `lib/kiss.js`, so a custom writer can reuse kiss's own encodings.

#### Core's reaches today (grep, 2026-12-04)

| Importer               | What it reaches                                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/config.js`        | `HOST_FORMATS` (`redirects.js`), `CACHE_HEADER_FORMATS` (`cache-headers.js`), to derive the accepted names; its own `HOSTS`, `resolveHost`, `formatsForHosts` and the two format asserts                                                                                       |
| `lib/build-finish.js`  | `writeRedirects`, `collectAliases`, `droppedAliasPage`, `redirectFindings`; `writeCacheHeaders`; `writeSecurityHeaders`; the `redirects` and `cacheHeaders` steps; `findRedirectChanges`, run once in `finishBuild` before the report and before `last-build.json` is replaced |
| `lib/kiss.js`          | the eight public renderers                                                                                                                                                                                                                                                     |
| `lib/cache-headers.js` | the consent extension's `clientName`, handed in by `build-finish.js`                                                                                                                                                                                                           |
| `lib/launch-audit.js`  | `results.cacheHeaders.unset` and `build.redirectsUnset`, for `host-unset`                                                                                                                                                                                                      |

#### The design

**`lib/host-adapters.js`, a leaf: one object per host.** Each adapter says how that host encodes
each concern, or that it has no encoding:

- `netlify`: redirects `_redirects` (`renderRedirects`), cache headers and security headers into
  `_headers`;
- `cloudflare`: redirects in netlify's encoding, cache and security headers into `_headers`;
- `firebase`: `redirects.firebase.json`, `cache-headers.firebase.json`,
  `security-headers.firebase.json`;
- `vercel`: `redirects.vercel.json`, no cache-header or security encoding (`null`, which warns);
- `htaccess`: `redirects.htaccess` only; a redirects format with no host row today, kept as an
  adapter with one concern;
- `github-pages`: every concern `'none'`, the host's fact, silent.

`HOST_FORMATS`, `CACHE_HEADER_FORMATS`, the security table, `HOSTS`, `REDIRECT_FORMATS` and
`CACHE_HEADER_FORMAT_NAMES` become views derived from the adapters, so each exported name and its
value stay as they are, pinned first. Adding a host is one adapter.

**`lib/hosting.js`, the extension, name `hosting`:**

- `config`: the four keys, `host`, `redirects`, `cacheHeaders` and `securityHeaders`, each
  resolved here through a kiss-written schema with every message word for word; the implication
  of a format from `host` moves with them (it is the second key derived from the first, as
  `embeds` from `consent`). The keys' places and defaults stay core's.
- `steps`: `redirects` and `cacheHeaders` (security headers inside the second, as now), the
  bodies of `writeAliasRedirects` and `writeHostCacheHeaders` moved unchanged.
- `report`: `redirects` and `cacheHeaders`.
- **A new slot for work that must run once before the report:** `findRedirectChanges` reads the
  previous `last-build.json`, so it runs in `finishBuild` before `writeLastBuild` replaces the
  record, not at every assembly. Proposed: `settled: (state, context) => void`, run by
  `finishBuild` in `BUILT_IN_EXTENSIONS` order before the report, with `lastBuildRecord` and
  `stackForRecord` in its context. The result stays at `state.build.results.redirects`, collected
  by the `redirects` report section.

**The consent reach, closed by a slot rather than a read.** A file another extension writes that
a host should cache for a year is declared, not read off that extension's state: a new slot,
`immutableFiles: (state) => string[]`, which the consent extension fills with its client file.
The cache-header step asks the registry for every extension's list. The image variants stay
handed over from `state.render.imageIndex`, core's state, which is exception 1.

**The public renderers stay public, without a core import.** `lib/kiss.js` may not import a
feature module, and the renderers are hosting's. Proposed: the registry exposes
`publicExports()`, the hosting extension's frozen `{ renderRedirects, … }` through a new
`exports` slot, and `lib/kiss.js` takes its statics and named exports from it. The names, the
functions and the types stay the same objects, pinned first.

**`host-unset` and the audit.** The audit keeps reading `results.cacheHeaders.unset` and
`build.redirectsUnset` through `state`: core's typed fields, written by the hosting steps.

#### Slices

1. **Pins first**, all passing on the base: every message of the four keys; the exported tables
   (`HOSTS`, `REDIRECT_FORMATS`, `CACHE_HEADER_FORMAT_NAMES`) deep-equal; the eight public
   renderers identical as statics and as named exports; one build per host and format (each of
   the six adapters, a list of two, `'none'`, a custom writer function), with every file written
   byte for byte, the `redirects` and `cacheHeaders` report keys, and the log lines.
2. **`lib/host-adapters.js`**, the per-concern tables derived from it, and `lib/config.js`'s
   tables re-pointed.
3. **`lib/hosting.js`**: config, steps, report, the `settled` and `immutableFiles` slots, and
   `lib/config.js` and `lib/build-finish.js` free of the three host modules.
4. **The public renderers** through the `exports` slot, and `lib/kiss.js` free of them.
5. **The written contract and the reaches list**, and the Phase 5 table's new row.

Each slice: the pins green and `npm test`; Codex at slice 3; the fleet at slices 3 and 4. The
`Reached:` line names redirects and cache headers, and eight sites reach one or both (pulse 2's
table; _corrected after the critique: seven_); no fleet site sets `securityHeaders`, so its
evidence is the pin.

#### Open for the critique

- Whether `host` implying formats can move into one resolver without changing the order keys
  resolve in (`config.js` derives the formats after both blocks merge).
- Whether `settled` is the right slot, or whether `findRedirectChanges` belongs in a step.
- Whether the `exports` slot keeps `types/kiss.d.ts` and the public type closure stable.
- Whether the derived views can reproduce `HOSTS`'s `null` cells and `htaccess` exactly.

#### After the critique (a fresh-context agent, 2026-12-04, before any code)

One blocker, six majors, five minors. The two the redesign rests on were re-checked: `package.json`
exports only `"."`, so no site can import `HOSTS` or the format lists; and
`test/unit/types.test.js` holds the public type closure byte-identical, which this move cannot
keep, because `types/redirects.d.ts`, `types/cache-headers.d.ts` and `types/config.d.ts` declare
the code that moves. The operator decided four choices (2026-12-04, each the recommendation).
What is built is this:

- **B1, the operator's choice: the closure's file list and every type a site can name hold.** The
  list of declaration files reachable from `kiss.d.ts` stays as it is, and `KissHost`,
  `RedirectFormat`, `CacheHeaderFormat`, the eight renderer signatures and the config and report
  types stay identical. Internal declarations in those files may change. `types.test.js`'s
  comment says so, and a new test pins the site-facing types by their emitted text.
- **M2: the tables move into hosting outright, not as views.** No site can import them, so
  `HOSTS`, `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES` leave `lib/config.js` for the
  adapters, and `config.js` keeps only the four keys' places and defaults. The derived-views
  constraint was self-imposed and is withdrawn.
- **M3 and M6, the operator's choice: the renderers are a pure encoding leaf, a named
  exception.** The eight public renderers move to `lib/host-encodings.js`: pure functions, no I/O,
  no state. The adapters and the writers import it, which removes the cycle the critique found
  (`HOST_FORMATS` holding the renderers while `writeRedirects` dispatches through it). `lib/kiss.js`
  imports it for its statics and named exports, and the reaches list names that import "public
  API re-export, stays". There is no `exports` slot.
- **M4, the operator's choice: a declared `{ path, pattern }`, and `{ consent }` stays.** A new
  slot, `immutableFiles(state)`, returns each file an extension wrote that a host may cache
  forever, with the pattern that names it. The consent extension owns its pattern and its hash
  length (today duplicated as `CONSENT_HASH_LENGTH` and `consent-client.js`'s `slice(0, 10)`).
  The Firebase renderer writes one rule per declared pattern. The public
  `renderFirebaseCacheHeaders({ consent })` keeps its parameter and its output.
- **M5, the operator's choice: aliases and the rename findings are core.** `collectAliases`,
  `normaliseAlias`, `droppedAliasPage` and `redirectFindings` move to a core leaf,
  `lib/aliases.js`, because an alias is a core page option and "moved without redirect" fires on
  a site with no alias and no host. `findRedirectChanges` stays in `finishBuild`, and there is no
  `settled` slot. Hosting imports `lib/aliases.js` to write the files.
- **M7: each slice carries its own doc, row and types.** `test/aikb.test.js` and
  `types.test.js` hold every new `lib/` module to an AIKB doc, a `CLAUDE.md` row and a fresh
  declaration, so a slice that adds one adds those too. The extension slice is split: config
  resolution first, then the steps.
- **Minor: resolution order.** `host` resolves where it does today, and `redirects` and
  `cacheHeaders` resolve after it through `tools.resolved`, the `embeds` precedent, so the throw
  order and the implication order stay as they are. Pinned with two bad keys at once, and implied
  formats stay unvalidated.
- **Minor: `securityHeaders` reads `config.host` only**, not `cacheHeaders.format`. Pinned both
  ways before anything moves.
- **Minor: what the adapters do not yet capture.** `HOST_NO_CACHE_HEADERS`, the `host ===
'vercel'` test in `lib/security-headers.js` and the Firebase notice's `formats.includes` become
  adapter fields. The unions in `lib/config.js` stay where a site's types name them. `aikb.js`'s
  `_redirects` literal is left as an engine-output name, recorded.
- **Minor: `host-unset` through `auditChecks`**, consent's precedent: hosting contributes it,
  reading its own build state, and the `redirectsUnset` and `results.cacheHeaders` core fields'
  reads by the audit end. The latches `runs.redirects` and `runs.cacheHeaders` move into hosting's
  build state.
- **Minor: `StepContext` gains `writeConfig`** for the redirects step; the cache writer keeps
  reading `state.site.config`, an asymmetry pinned as it is.

Revised slices:

1. **Pins**, all passing on the base:
   - every message of the four keys, with a two-bad-keys case for the order;
   - the site-facing types' emitted text;
   - the eight renderers, as statics and as named exports;
   - one build per adapter, plus a list of two, `'none'` and a custom writer function, with every file written byte for byte, the `redirects` and `cacheHeaders` report keys, and the log lines;
   - `securityHeaders` with `host` and with only `cacheHeaders.format`.
2. **`lib/host-encodings.js` and `lib/aliases.js`**, the two leaves, each with its doc, row and types; `kiss.js` imports the encodings.
3. **`lib/host-adapters.js`**, the tables moved out of `lib/config.js` into it.
4. **`lib/hosting.js`, config**: the four keys resolved by the extension.
5. **`lib/hosting.js`, steps and report**: the `immutableFiles` slot, `host-unset` contributed, and `lib/build-finish.js` free of the host modules.
6. **The written contract**, the reaches list, and the Phase 5 table's `@kiss-ssg/hosting` row.

The critique also flagged two claims of this section as unverified: that eight fleet sites reach
the moved code, and that no fleet site sets `securityHeaders`. The first was wrong. Pulse 2's
fleet table shows seven: six reach cache headers (a1k9training, k9-solutions, pro-plumbing,
diploma-msc, learna-kiss, medulla) and two reach redirects (a1k9training, oxford-medical);
swan-love, metacarpus and packages-site reach neither. Whether any site sets `securityHeaders` is
re-measured before slice 1.

_Re-measured at the open of `feat/phase-4-exit` (2026-12-04):_ no fleet site sets it.
`git grep -l securityHeaders` over each of the ten sites' tracked `.js`, `.mjs` and `.json` files
(lockfile excluded) exited 1 with no stderr on every site. Its evidence is the pin.

#### After the second critique (a fresh-context agent, 2026-12-04, `feat/phase-4-exit`, before any code)

The second, narrow read of the revision found one blocker, three majors and five minors. Claude
re-checked the blocker and the three majors against `lib/` and `types/`, and all four hold. The
operator decided the two that change a choice (2026-12-04, each the recommendation). This section
supersedes the revision above where they differ.

- **Blocker, the operator's choice: the old files become the encoding leaves, and there is no
  `lib/host-encodings.js`.** `types/kiss.d.ts:687-694` imports the eight renderers from
  `./redirects.js` and `./cache-headers.js`. `types/config.d.ts:693` and
  `types/build-report.d.ts:717` name `import("./cache-headers.js").CacheHeaderRule`. Moving the
  renderers to a new file would swap `redirects.d.ts` out of the closure and change that emitted
  type text, against B1. So:
  - `lib/redirects.js` keeps the five redirect renderers, `sortRules` and the `RedirectRule` type;
  - `lib/cache-headers.js` keeps the three cache renderers, `CacheHeaderRule`, `IMMUTABLE`,
    `BLOCK_START` and `BLOCK_END`, and the pure string functions over a headers file;
  - both become pure leaves, with no file I/O, no tables and no state;
  - `lib/security-headers.js` keeps its pure renderers on the same terms.

  What leaves them:
  - the tables go to `lib/host-adapters.js`;
  - the file I/O goes to a writer module, `lib/host-writers.js`: `writeRedirects`,
    `writeCacheHeaders`, `writeSecurityHeaders`, `staleHeaders`, the build listing and the two
    `normaliseWriterOutput`s;
  - the alias functions go to `lib/aliases.js`.

  The writer module is imported only by `lib/hosting.js`, the `packages.js` / `learning-packages.js`
  precedent. `lib/kiss.js` keeps its import lines as they are, a public API re-export. The
  closure's file list, the import text and every type's home stay byte-identical.

- **Major, the operator's choice: the audit contribution's context gains the build's extension
  state.** `audit.js:1292` hands a contribution `{ siteUrl, consent, thirdPartyTest }` and nothing
  of this build. The context gains `extensions`, which is `state.build.extensions`, so hosting's
  `host-unset` reads `extensions.hosting`, its own build state, written by its steps. Consent's
  checks ignore the new field. A closure over module state is ruled out: the slot is a static
  object shared by every `Kiss` instance.
- **Major: the `redirects` report section stays core.** `findRedirectChanges`
  (`build-finish.js:736-752`) runs once in `finishBuild`, before `writeLastBuild` replaces the
  record. It returns `paths.redirects`, `paths.redirectsJson`, `redirectsFormats` and
  `redirectsFiles`, all written by the step that moves. A hosting `collect` would re-run its
  notices at every assembly and read the replaced record. So those four stay core typed fields,
  which hosting's redirects step writes (the `paths.*` precedent). Core assembles `report.redirects`
  once, as today. Hosting's report section is `cacheHeaders` only.
- **Major: consent's Firebase pattern, written once in each of two places, pinned equal.**
  `renderFirebaseCacheHeaders({ consent })` is public and keeps its output, so the leaf keeps its
  literal consent pattern. The consent extension declares its client through `immutableFiles` as
  `{ path, pattern }`, and a test pins the declared pattern equal to the leaf's literal. The writer
  renders one rule per declared entry, unfiltered by whether the file exists. Today the rule
  follows `Boolean(consentClient)` (`cache-headers.js:388`), not the file listing, and filtering
  would drop it.
- **Minor: throw order.** The `redirects`, `cacheHeaders` and `securityHeaders` resolvers are
  called where their asserts run today, after `cleanBuild`, `embeds`, `ids` and `fetch`
  (`config.js:1131-1135`), not beside `host`. The two-bad-keys pin pairs one hosting key with
  `cleanBuild`.
- **Minor: shared helpers.** `sortRules` stays in `lib/redirects.js`, and `lib/aliases.js` imports
  it. `RedirectRule` stays there, named by `build-finish.d.ts`.
- **Minor: the `immutableFiles` carrier.** An extension imports no registry, so hosting's step
  reads the merged list through `StepContext`, beside `auditContributions`. `warnStale` moves with
  the steps.
- **Minor: budgets.** Each slice that adds a module re-records `coreLines`, `claudeMdBytes` and the
  AIKB bytes in its own commit, saying why.
- **Minor: format name apart from adapter name.** An adapter carries the format name it reports.
  Cloudflare's redirects report `'netlify'`, and `htaccess` is an adapter but not a host, so the
  `config.host` message keeps its five names. Slice 1's pins hold both.

Revised slices (supersede the six above):

1. **Pins**, all passing on the base. They are the revision's list plus these:
   - the closure's file list unchanged;
   - the Firebase consent literal;
   - the two-bad-keys case with `cleanBuild`.
2. **`lib/aliases.js`**: the alias functions and `redirectFindings` out of `lib/redirects.js`,
   with their doc, row, types and test.
3. **`lib/host-adapters.js` and `lib/host-writers.js`**: the tables and the file I/O out of the
   three host modules and `lib/config.js`, which leaves `redirects.js`, `cache-headers.js` and
   `security-headers.js` as pure leaves.
4. **`lib/hosting.js`, config**: the four keys.
5. **`lib/hosting.js`, steps**, the work Codex reviews:
   - the `cacheHeaders` report section;
   - `immutableFiles`;
   - `host-unset` through the widened context;
   - `lib/build-finish.js` and `lib/config.js` importing none of the three host modules.
6. **The written contract**, the reaches list, and the Phase 5 `@kiss-ssg/hosting` row.

The reaches list after slice 6 names two kept imports. `lib/kiss.js` imports the renderers, a
public API re-export. `lib/build-finish.js` imports `lib/aliases.js`, which is core.

#### As built (`feat/phase-4-exit`, 2026-12-05)

Move 3 landed in the six slices above, slice 3 split into a verbatim relocation (3a) and the
reshape into adapters (3b), and slice 5 into the steps' relocation (5a), the `immutableFiles` slot
(5b) and the Firebase notice as an adapter field (5c). Where it differs from the plan:

- **The reaches list keeps a third import, not two.** `lib/aliases.js` imports `sortRules` from
  `lib/redirects.js`, the second critique's minor. With the renderers, that makes the two pure
  encoding leaves core's, which the roadmap's Phase 5 table now says in place of
  `lib/host-encodings.js`. `lib/build-finish.js` → `lib/aliases.js` is core to core and is not a
  reach.
- **One behaviour change a site can see:** a `redirects` or `cacheHeaders` block that is not an
  object is refused (the operator's choice at pulse 4). It used to be spread and write no host
  file. Everything else is held by the pins, the fleet (all ten sites identical at the config and
  the steps slices) and three Codex reviews, all clean.
- **The latch was not pinned by the build-level test.** With both writers' latches removed, the
  nested-`complete()` integration test still passed; a unit pin on each step now holds them
  (pulse 5).
- **The written contract** is `AIKB/extensions.md`: the `immutableFiles` slot, the rule that an
  extension reads no other extension's state, hosting's claim owners, and the reaches table
  re-measured.

### 2026-12-05: model schemas (move 4)

The roadmap's last Phase 4 feature, and the one the first move's interface was built for: a page
names a Standard Schema, and a record that does not match it fails its own page, naming the file
and the field. Decided before this section (the 2026-12-04 critique of the validation interface
and the operator's two choices there): the option is `schema` on `.page()` and `.pages()`; its
shape is checked once, at registration, by core; it checks only, so the record reaches the
controller and the template as written; it is taken out of the page options before anything
renders; the suite uses one devDependency library plus hand-written schemas. This section answers
the critique's M4 list and what reading the code since has found.

#### What the code does today (read and measured 2026-12-05, `feat/phase-4-exit` at `16e0d30`)

- `.page(options)` hands `registerPage` **the site's own object**, which it already changes in
  place (`options.config`, `options.model`, `options.controller`). A watch replay hands it a copy
  of the registration, snapshotted before any change (`lib/rebuild.js:176`). `.pages()` is
  `.page()` with `options.dynamic = true`.
- The model resolves inside `registerPage`'s one chain, whose return value is the `BuildDatum`
  (`{ id, data, error? }`) that `.generate()` and `.complete()` hand a site. Anything added to
  that object is public.
- `.page()` passes the resolved model to the controller and then `preparePage`; its failures are
  recorded once, by the chain's `catch`, with the view and the error's message logged.
- `.pages()` hands the data to `prepareMultiplePages`, which builds one options object per item
  and catches each item's failure on its own as `view [item i: slug]`, **counting from 1**. That
  catch logs only `Error preparing page <view [item i]>`, not the error's message (measured: a
  controller throwing for item 2 printed `error: Error preparing page post.hbs [item 2: two]`,
  the rejection said `1 build failure: post.hbs [item 2: two]`, and only `report().failures[0]`
  carried the message). A non-array model logs `Data in dynamic model must be an array` and
  records no failure.
- `readModelsFromFolder` globs `*.json`, reads each, then `.filter(Boolean)`: a file holding
  `null`, `false` or `0` is dropped, so a list of sources built beside the data would misalign.
- Sources: a `.json` file (`blog/post-1.json`, relative to `folders.models`); a folder (one file
  per record); an `http(s)` URL (shown everywhere through `redactUrl`); an inline object or array
  (no name); `undefined` (resolves to `{}`); and `<view>.json`, auto-mapped in `registerPage`
  before the chain, so known at registration.
- `lib/validation.js` has `isSchema`, an async `validate(schema, value)` → issues, `pathOf`
  (`[0]` for an index, `.key` for a key) and `issueLine(where, issue)` → `<where>: <path>:
<message>`.
- `llms.txt` is at its cap: `test/aikb.test.js` holds it to 16,000 characters and it has about
  17 to spare, so the index line needs a cut elsewhere.

#### The design

**Where it runs.** In core, `lib/page-registry.js`: model schemas are core (the critique's B2),
not an extension's option.

1. **At registration, the shape.** In `registerPage`, after the view check and the snapshot: when
   `options.schema` is present and `isSchema` says no, one build failure (`schema must be a
Standard Schema (an object with ~standard.validate), got <typeof> (<view>)`), logged, and the
   registration stops. Once per registration, so a `.pages()` fan-out fails once, not per item.
   Unlike `No view specified`, which only logs, it is a failure.
2. **Taken out of the options, without touching the site's object.** When `schema` is present,
   `registerPage` works on a shallow copy without it (`const { schema, ...rest } = options`). The
   site's object keeps its `schema`, so the same options passed twice validate twice, and the
   registration snapshot keeps it, so a replay validates again. Nothing downstream (the template
   context, the dev `.json` sibling, `debug.json`, the aikb record, the report) ever sees the
   schema object. A page with no `schema` takes today's path unchanged, the site's object
   included.
3. **After the model, before the controller.** The chain validates `response.data` once it has
   resolved, so a schema checks what the source holds, not what a controller made of it.
4. **Check only.** Validation's output is discarded: a schema that strips unknown keys or fills a
   default changes nothing the template sees.

**What is validated, decided by how the model was written, never by the data's shape.**

- `.pages()`: **each item**, validated where `prepareMultiplePages` builds the item and inside its
  `try`, so a bad record fails its own page and the rest build. A non-array model skips its schema
  as it skips its pages today.
- `.page()`: **the model as one value**, the value the template receives as `model`. A page over a
  folder or a one-file array gets an array, and its schema describes an array. Proposed for the
  operator (below).

**The source a failure names.** Carried beside the data, never on the `BuildDatum`:

- `resolveModel` gains a sibling, not a new field: it returns `{ id, data }` as today, and a
  second return channel gives the sources (a `sources` property on the object `registerPage`
  reads and strips before the chain returns, or `resolveModel` returning
  `{ datum, sources }` to `registerPage` alone). Either way the `BuildDatum` array a site receives
  is unchanged, pinned first for a file, a folder and a URL model.
- `readModelsFromFolder` pairs each record with its file before filtering, so a `null` file drops
  both, and the two lists cannot misalign. Its return value to its callers is unchanged.
- The names: a file `blog/post-1.json`; a folder's record its own file `blog/post-1.json`; a URL
  `redactUrl(url)`; an inline model `inline model`; no model `no model`. An item of a one-file
  array or an array URL adds the fan-out's own label, `blog.json [item 3]`, counting from 1 like
  the view `post.hbs [item 3]` the failure is recorded under, so the two numbers always agree. A
  path inside a record keeps `pathOf`'s spelling (`tags[0]`, `.author.name`): that is a position
  in the JSON, counted from 0 as JSON is.
- For `.page()` over a folder, an issue whose path starts with an index is named by that record's
  file (`blog/post-4.json: title: …`), so the folder case names a file too; over a one-file array
  it stays `blog.json: [3].title: …`, a path in that file.

**The sentence.** A failing record's error message is its issues, each `issueLine(source,
issue)`, joined by `; `, after `schema: `:
`schema: blog/post-1.json: title: Expected string, received number`. The library's own message is
printed as it comes: it may quote the record's value, which is the site's own content, and the
source is already redacted.

**The terminal names it.** `prepareMultiplePages`' catch logs the error's message beside
`Error preparing page <view [item i]>`, for every item failure, not only a schema's: today a
failed item's cause reaches only the report, so a schema failure on a `.pages()` item would not
reach the terminal at all. That is a log change a site can see, on a failing build only.

**`no model` with a schema.** Proposed: a registration error, like a bad shape (`schema needs a
model to check (<view>)`), because validating the `{}` an absent model resolves to fails every
required field with a misleading sentence. An auto-mapped `<view>.json` counts as a model.

**The type.** `schema` is a public option, so `PageOptions` gains it. Typing it from
`lib/validation.js` adds that file to the public type closure (19 files to 20). Proposed: a
structural type written in `lib/kiss.js`'s typedefs (`{ '~standard': { version: 1, validate:
Function } }`), so the closure keeps its list, with a check that the devDependency library's
schema is assignable to it.

**Async.** `validate` awaits a schema that answers with a Promise; the chain is already async, so
nothing new is needed. A schema whose `validate` throws fails the page with that error, as a
controller that throws does.

#### Tests

- Pins first, on the base: `complete()`'s `BuildDatum` array for a file, a folder and a URL model;
  a `.pages()` item failure's log lines and report entry.
- Unit (`test/unit/page-registry.test.js` or a new `test/unit/model-schema.test.js`), with
  hand-written schemas: a bad shape fails once, for `.page()` and for `.pages()`; a failing record
  names its file and field for each source; `[item i]` agrees with the view's; a folder with a
  `null` file keeps its names aligned; `undefined` against `null`; a schema that throws; one that
  answers asynchronously; a replay validates again; the site's own options object keeps `schema`.
- Integration, with the devDependency library: a bad record fails naming file and field; a schema
  that strips keys and fills a default leaves the template's record as written; the schema object
  is absent from the dev `.json` sibling, `debug.json`, the aikb record and the report.
- The clean room installs a different library from the devDependency.

#### What moves with it

- `GUIDE.md` § `.page()` and § `.pages()`; one `llms.txt` index line, with a cut elsewhere and the
  `llmsTxtChars` budget held; `README.md`; `npm run types`; a skill-coverage row for the skill
  that adds a page with a model (`kiss-page-add`).
- `AIKB/page-registry.md`, `AIKB/model-resolver.md`, `AIKB/validation.md`.
- No new `lib/` module, so no `CLAUDE.md` row; `coreLines` grows by the feature, re-recorded in its
  own commit. `runtimeDeps` stays; one devDependency.
- `lib/model-resolver.js` and `lib/page-registry.js` are both in the security table: the
  semantic review is put to the operator with what the change reads and prints.

#### Slices

1. **Pins and sources**: the `BuildDatum` and item-failure pins; sources carried beside the data,
   no behaviour change, line-checked.
2. **The option**: shape at registration, the copy without `schema`, validation per item and per
   page, the sentence, the item log line; unit tests.
3. **The library test, the docs and the types**: the devDependency, the integration test,
   `GUIDE.md`, `llms.txt`, `README.md`, the skill row, `npm run types`.
4. **The clean room.**

Codex reviews slice 2. The fleet runs after slice 2: no fleet site sets a `schema` (to be measured
before slice 1), so it is regression evidence only.

#### Open for the critique and the operator

- `.page()` over a folder or array: one value (proposed), or each record. The Intent says "checks
  each record only"; one value makes the schema describe what the template receives.
- The index spelling: `blog.json [item 3]`, counting from 1 to agree with the view, where the
  Intent wrote `blog.json[3]`. Either is an Amendment to one or the other.
- `no model` with a schema: a registration error (proposed), or validate `{}`.
- The type: structural in `lib/kiss.js` (proposed), or `lib/validation.js`'s, growing the closure.
- The item log line: every item failure's message (proposed), or a schema failure's only.

#### After the critique (a fresh-context agent, 2026-12-05, before any code)

No blockers, four majors and six minors. Claude re-checked M2 and M4 against the code and both
hold (`test/unit/model-resolver.test.js:150` and `:351` compare `resolveModel`'s return with
`toEqual`; `kiss-seo`'s description lists "schema" among its triggers). Measured since: no fleet
site's router or page registration and no example passes a `schema` page option (the fleet clones
of 2026-12-05; `packages-site`'s sixteen `schema:` hits are its own JSON-Schema data, in files that
register no page). The operator decided the five open items and two the critique raised
(2026-12-05, each the recommendation). This supersedes the section above where they differ:

- **One rule for what is validated:** a schema describes the `model` each page's template
  receives. For `.pages()` that is each item; for `.page()` the whole value, an array over a
  folder or a one-file array.
- **The index:** an item of a one-file array or an array URL is `blog.json [item 3]`, counting
  from 1, agreeing with the failure's view `post.hbs [item 3]`. The Intent's `blog.json[3]` is
  amended.
- **No model:** a registration error, checked **after** the `<view>.json` auto-map, with "no
  model" meaning the auto-map's own test (`!options.model`): `model: null` counts, as it already
  resolves to `data: null` (measured by the critique). The message says a schema checks the
  source, not what a controller makes.
- **M1, the folder case needs the raw path:** `pathOf` flattens a path to a string, and a key
  literally named `"[4]"` prints like index 4. So `validate`'s issues keep their raw segments
  beside the printed path, and the registry reads the first segment to name a folder's file.
  `lib/validation.js` and its test join slice 2.
- **M2, one source channel, and `resolveModel` unchanged:** `registerPage` already knows a file's,
  a URL's, an inline model's and an absent model's name from `options.model`, as it builds
  `modelId`. Only a folder needs a list, so only the folder read pairs each record with its file,
  through a function beside `readModelsFromFolder`, whose own return stays. `resolveModel`'s
  return, its tests and `AIKB/model-resolver.md`'s `{ id, data }` stay as they are.
- **M3, the operator's choice: copy only with a schema.** A page with `schema !== undefined`
  works on a shallow copy without it, so the site's own object is left untouched for that page;
  a page without one takes today's path, the site's object changed as now. The difference is
  stated in `GUIDE.md`. `schema: undefined` is absent.
- **M4, the operator's choice: keep `schema`.** It also means schema.org structured data, and an
  agent following `kiss-seo` could write `.page({ schema: { '@type': … } })`. Such a value is not
  a Standard Schema, so it fails loudly at registration, and the shape message says structured
  data belongs under another option name. A controller returning `schema` is unaffected: it runs
  after the copy. `CHANGELOG.md` gets an `### Upgrading` note.
- **The type, written once:** structural in `lib/kiss.js`; `lib/validation.js` refers to it by a
  type-only `import('./kiss.js')`, so the closure keeps its 19 files and there is one definition.
  Whether the devDependency library's schema is assignable to it is settled in slice 3, where the
  library is installed: `npm run typecheck` reaches only `lib/`, `scripts/` and `bin/`, so the
  check needs a home there, or is recorded as not measured.
- **The item log line:** every failed `.pages()` item logs its error's message, as `.page()`'s
  catch does. Recorded in the changelog.
- **Minors taken as written:** the integration test's absence checks name the readers that
  matter (the template context, the options a controller receives, the dev `.json` sibling,
  `debug.json`), not the aikb record or the report, which never read options wholesale;
  `BuildDatum`'s `error` is reworded (a model that resolved and failed its schema also returns
  `{ data: null, error }`), with both cases pinned; a `null` file in a folder is still dropped
  and never validated, said in `GUIDE.md`; a schema that throws fails with
  `schema: <source>: <its message>`.

#### Settled at pulse 6 (2026-12-05, the operator's choices, each the recommendation)

- **The sentences**, redrafted after the advisor's read; slice 2 prints each from a scratch build
  before a test pins it:
  - a bad shape: `schema must be a Standard Schema, from a library that implements
standardschema.dev, got object (post.hbs)`; for a value with `@type` or `@context`:
    `schema must be a Standard Schema, got a schema.org object: structured data goes in the
template, as a <script type="application/ld+json"> (post.hbs)`;
  - no model: `schema needs a model to check, and this page has none: it checks the model as
given, not what a controller makes (post.hbs)`;
  - a failing record: `schema: blog/post-1.json: title: Expected string, received number; date:
Invalid date (post.hbs)`: the source once, the issues joined by `; `, the view last.
- **The cap:** the first 10 issues, then `and N more issues` (`and 1 more issue`).
- **The libraries:** Valibot is the devDependency and Zod the clean room's. Measured in a scratch
  install: `valibot@1.6.0` and `zod@4.6.7` both report `~standard.version` 1, the install added
  only the two packages, and neither declares Node `engines`; the floor is CI's floor leg, which
  runs the integration test. Valibot's issue paths are `{ key, … }` objects
  (`Invalid type: Expected string but received 1`) and Zod's plain keys
  (`Invalid input: expected string, received number`), so the suite and the clean room meet both
  shapes `pathOf` reads.
- **The type check:** in the clean room, whose agent typechecks its own router against the packed
  types (`tsc --noEmit --checkJs`), the way a site meets the type. No new tooling here.
- **The `llms.txt` cut:** the `Kiss.mode` sentence on the commands line (49 characters), which
  `GUIDE.md` holds in full (lines 51 and 53), makes room for the `.page()` line's `schema`.

_Corrected at slice 3's pulse (2026-12-05, the advisor's read of `GUIDE.md`):_ "a schema
describes the `model` each page's template receives" is untrue when a controller replaces the
model, which is never checked. The rule is **the model as it resolves**: each `.pages()` item,
and `.page()`'s whole model. A path inside that model counts from 0 (`bakes.json: [1].price`, a
`.page()` over one file), beside `[item i]` counting from 1 for the same record under `.pages()`;
both are pinned in `test/integration/model-schema.test.js`.

_Corrected at the phase-exit review (2026-12-05, Codex round 1, the operator's go-ahead for round
2):_ **M2's "`resolveModel` unchanged" is overturned.** Naming a folder's record by a second read
of the folder named the wrong file when the folder changed between the two reads. `resolveModel`
now returns a folder's `files` beside its `data`, from its one read, and `readModelsFromFolder`
is gone. What M2 protected still holds: `lib/page-registry.js` keeps `files` out of the
registration's result, so `complete()`'s data is `{ id, data }` as before
(`test/integration/model-data.test.js`). The same round redacted every URL a schema library's
message quotes, since a message quotes the rejected value; rounds 2 and 3 each found that guessed
boundary leaking another way (a URL as a key, an apostrophe in a password).

_Settled after round 3 (2026-12-05, the operator's choice, as recommended):_ **a library's text is
printed as it wrote it.** kiss redacts what it writes itself, the source; an issue's path and
message and a thrown message are the library's, printed as a controller's thrown message already
is (measured on `main` and on this branch: `Error in controller for a.hbs: cannot read
https://user:pass@…`). The redaction is removed. The stop rule's category 5 is amended to match.
