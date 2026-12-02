# The extension contract (Phase 4)

Status: **draft, 2026-12-02**. Opened on `refactor/learning-packages-extension`
(session file `planning/sessions/2026-12-02-learning-packages-extension.md`). The roadmap's
Phase 4 says the contract is written down only after three features have moved. This document is
the working draft those three moves build against. Each move amends it in place with a dated
section, and the roadmap's write-up after consent finalises it.

The contract is **internal** until then (the operator, 2026-12-02): only built-in features use it,
and none of it appears in `GUIDE.md`, `llms.txt`, `README.md` or `types/`.

## 1. What an extension is

An extension is one feature that core reaches only through what the extension declares. It is a
plain object, exported from one flat `lib/<name>.js` file:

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
  steps: [{ name: 'packages', stage: 'finalise', after: 'integrity', run }],
  report: {
    key: 'packages',
    after: 'audit',
    section,
    summary,
    diff,
    diffLines,
  },
}
```

Each slot is optional. A slot the first three features do not exercise is **reserved** (§6), not
specified.

## 2. The registry: `lib/extensions.js`

- `BUILT_IN_EXTENSIONS`: the one list, in a fixed order. It is the only module that imports an
  extension file. `lib/kiss.js`, `lib/build-finish.js`, `lib/handlebars-helpers.js`,
  `lib/kiss-page.js`, `lib/page-registry.js`, `lib/config.js`, `lib/build-report.js` and
  `lib/check.js` import `lib/extensions.js` and none of the feature modules.
- It exports the functions core calls, one per slot (§3). Each walks `BUILT_IN_EXTENSIONS` in
  order, so core never names a feature.
- It validates the list once, at module load: unique `name`s, unique step names across core and
  every extension, unique report keys, and every `after` naming something that exists. A failure
  throws at import time. That is a defect in kiss, never in a site, so it is not a build failure.

**Files stay flat in `lib/`.** `test/aikb.test.js` and `scripts/budgets.mjs` both read only the
top level of `lib/` (measured, 2026-12-02). A `lib/extensions/` folder would escape the AIKB rule
and the `coreLines` budget.

## 3. The slots

### 3.1 `config`: one top-level key

`{ key, resolve(supplied) → resolved }`. `resolveConfig` calls `resolve` with the site's value for
`key` and stores the result at `config[key]`. `resolve` throws for a bad setting, with the message
the build shows today.

- **Position is output.** Today the resolved config's key order is `… markdownCopies, packages,
consent, embeds`. Extension keys are resolved **at the position the feature's key holds today**:
  `config.js` keeps the literal key in its object (`packages: resolveExtensionConfig('packages',
supplied.packages)`). Whether anything serialises the resolved config is to be measured. If
  nothing does, the order is free and this rule falls away.
- **Unknown keys already pass** (`config.js` comment at line 209: an unknown key is `any`, not an
  error), so an extension's key needs no allow-list.
- **The key stays where it is.** Core code that reads `config.packages` today (`{{link}}`, the
  consent helpers) still reads `config.packages`. The contract moves the resolver, not the setting.
- `DEFAULT_PACKAGES` and `PACKAGE_FORMATS` move with the resolver.

### 3.2 `pageOptions`: validating a page option at registration

`{ [option]: (value, view) → void }`, throwing with today's message. `page-registry.js` calls each
declared validator where it checks `package` today (line 248), and the error carries the same text.

**Membership is a core page fact** (the operator, 2026-12-02). `options.package` is a page option
that core knows. The packages extension validates it and acts on it. Links, audit and consent read
it from the page as they do now. No extension ever asks another extension anything.

**Each consumer keeps its exact test.** They differ today, and one shared predicate would change
behaviour for a site with `packages: false` and a page that names a package:

| Consumer                                                | Its test today                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------- |
| `{{link}}` relative links (`handlebars-helpers.js:474`) | `config.packages !== false && typeof asker.package === 'string'` |
| Consent helpers' `packaged` (`:624`)                    | `config.packages !== false && typeof …package === 'string'`      |
| Link-scan slash policy (`links.js:559`)                 | `typeof page.package === 'string'`                               |
| Orphans (`links.js:630`)                                | `typeof page.package !== 'string'`                               |
| Audit page list (`build-finish.js:443`)                 | passes `options.package` through                                 |
| Page facts wanted (`kiss-page.js:396`)                  | `!this._dev && typeof this.options?.package === 'string'`        |

Before anything moves, a test pins the `packages: false` + `package: 'x'` case for each row, seen
to pass on the base.

### 3.3 `pageFacts`: one pass over each written page

`[{ name, wants(page, config) → boolean, extract(html) → fact }]`. `kiss-page.js` already reads
each written HTML page once and extracts `links`, `audit`, `references` and `integrity` from it
(line 116). The pass stays in `kiss-page.js`; an extension adds an extractor to it.

- A page's facts live at `page.facts[name]`. `page.references` becomes `page.facts.references`.
- `wants` replaces the `wants.packaged` flag (`kiss-page.js:396`), with the same test.
- `null` under the same conditions as today: no `hash`, dev, not wanted, or an extension other than
  `.html`/`.htm`.
- **A test may change the property path it reads** (`page.references` → `page.facts.references`).
  The asserted value may not change.

### 3.4 `helpers`: template helpers

`(hbs, context) → void`, called by `registerHandlebarsHelpers` after the core helpers, with
`context` = `{ config, logger }` (only what `scormBridge` uses; widened as a later move needs).

- **The roster test is a sibling.** `test/aikb.test.js` reads the helper roster from
  `registerHelper('…'` in `lib/handlebars-helpers.js` alone. Moving `scormBridge` out would drop it
  from that test silently. The test is widened to read every file `BUILT_IN_EXTENSIONS` names, in
  the same commit as the move, and must still list `scormBridge`.

### 3.5 `steps`: settle steps, placed by anchor

`[{ name, stage, after, run(state) }]`. `SETTLE_STEPS` in `build-finish.js` becomes core's steps
plus each extension's, inserted directly after the step `after` names. Extensions are placed in
`BUILT_IN_EXTENSIONS` order, so two steps anchored on the same name keep that order.

- **Position is output.** The resolved order must equal today's exactly: `purge, images,
redirects, bannerRegistry, consentClient, cacheHeaders, integrity, packages, links, audit`. A unit
  test pins the name list.
- **Paper test against the later moves:** purge (first, `after: null` means first), images
  (`after: 'purge'`), the two consent steps (`after: 'redirects'`, `after: 'bannerRegistry'`) all
  place correctly by one-anchor insertion, provided an anchor may name another extension's step.
  So anchors resolve against the full list, built in one pass after every extension is gathered.
- The step keeps its own latch and skip rules, as every step does today.

### 3.6 `report`: a section of the build report, the summary and the `check` diff

`{ key, after, section(state, real) → json|null, summary(json) → string[], diff(was, now) →
object|undefined, diffLines(diff) → string[] }`.

- `buildReport` inserts `section`'s value at `key`, directly after the key `after` names. Today
  that is `packages` after `audit`, before `thirdParty`. `last-build.json`, `KISS_REPORT` and
  `kiss.report()` must be byte-identical to the base's.
- `summary` lines go where the packages lines go today: last.
- `diff`/`diffLines` move `check.js`'s packages diff (lines 662–677, 748–755) unchanged; `check.js`
  calls each extension's `diff` where it computes the packages diff now.
- `packageSize` moves from `build-report.js` to the extension; `build-finish.js`'s log line uses it.

### 3.7 State: typed homes, no bag

`state.build.runs.packages`, `state.build.results.packages` and `state.lifecycle.packagesDevNoticed`
move to `state.extensions.packages`, typed by a `PackagesState` typedef in the extension file and
referenced from `build-state.js` with a JSDoc `import()`. `anyAnnotations` may not rise.

## 4. What moves, for learning packages

| From                                                                        | To                                       |
| --------------------------------------------------------------------------- | ---------------------------------------- |
| `build-finish.js`: `writeLearningPackages`, the `packages` step entry       | `lib/learning-packages.js`               |
| `config.js`: `resolvePackages`, `DEFAULT_PACKAGES`, `PACKAGE_FORMATS`       | `lib/learning-packages.js`               |
| `handlebars-helpers.js`: the `scormBridge` helper                           | `lib/learning-packages.js`               |
| `page-registry.js`: the `PACKAGE_ID` check                                  | `lib/learning-packages.js`               |
| `kiss-page.js`: the `extractPackageReferences` call                         | `lib/learning-packages.js` (`pageFacts`) |
| `build-report.js`: the `packages` mapping, its summary lines, `packageSize` | `lib/learning-packages.js`               |
| `check.js`: the packages diff and its lines                                 | `lib/learning-packages.js`               |

`lib/packages.js`, `lib/package-manifest.js`, `lib/zip.js` and `lib/scorm-bridge.js` keep their
files and responsibilities. Only `lib/learning-packages.js` imports them.

**Type-only references.** `config.js` (`@property … packages`) and `build-report.js`
(`@param … input.packages`) name `import('./packages.js')` in JSDoc. Those are types, not imports.
Criterion 2's grep counts `import … from` statements. The JSDoc references are re-pointed at
`./learning-packages.js` re-exports where that leaves `types/` unchanged, and left alone where it
would not. **Evidence:** `npm run types` leaves `git diff types/` empty.

## 5. Evidence

- `grep -n "from './\(packages\|package-manifest\|zip\|scorm-bridge\)\.js'" lib/*.js` names only
  `lib/learning-packages.js` (and `packages.js` importing its own siblings).
- The settle-order test and a report-key-order test, each seen to pass on the base.
- The `packages: false` membership tests (§3.2), seen to pass on the base.
- `examples/13-course-packages` builds byte-identical from the base and the branch (zips by hash).
- **The fleet check reaches no package path.** No fleet site names a `package` or sets
  `config.packages`: grep of the 15 folders under `C:\Code\kiss`, 2026-12-02. The one hit, in
  oxford-medical, is the word "packages" in course prose. The fleet check therefore proves only
  that the moved code stays inert. Example 13 and `test/integration/packages.test.js` are the only
  evidence for the writer path, and the verdict line says so.
- `coreLines` grows by what the registry costs, re-recorded in its own commit that says why (the
  operator, 2026-12-02). `privateReach`, `anyAnnotations` and `testPrivateReach` do not grow.

## 6. Reserved slots, and whether the later moves fit

Not specified until a feature needs them: **audit checks**, **commands** (`kiss-ssg <name>`),
**agent lines** (the site's `llms.txt`/skills), **outputs** (claims already go through
`OutputRegistry.claim(file, owner)`, so an extension claims with its `name` as owner, and needs no
new slot until one claims outside a step), **dependencies** (`sharp` leaving core).

Touchpoints of the next two moves (grep of `lib/` imports, 2026-12-02), and the slot each lands in:

| Feature        | Touchpoint today                                                      | Slot                                             |
| -------------- | --------------------------------------------------------------------- | ------------------------------------------------ |
| CSS purge      | `config.assets.purge` (**a nested key**)                              | config: **does not fit** a top-level `key`       |
| CSS purge      | step `purge`, first                                                   | steps (`after: null`)                            |
| Image encoding | `{{image}}` (`handlebars-helpers.js` imports `images.js`)             | helpers                                          |
| Image encoding | step `images`                                                         | steps                                            |
| Image encoding | `kiss-ssg images`; `sharp`                                            | reserved: commands, dependencies                 |
| Consent        | `config.consent`, `config.embeds` (derived from the resolved consent) | config: **two keys, one derived from the other** |
| Consent        | 7 helpers + `{{embed}}`; `packaged` reads membership                  | helpers; core fact (§3.2)                        |
| Consent        | steps `bannerRegistry`, `consentClient`                               | steps                                            |
| Consent        | `consentReport`, `thirdPartyOrigins` (audit)                          | report; reserved: audit checks                   |
| Consent        | `lookupPage`, the banner hashes `kiss.js` passes to the helpers       | helpers `context`: **widened**                   |

The three **does not fit** / **widened** rows are known gaps, left for the move that meets them.
They are named here so the packages move does not shape the slots in a way that closes them off.

## 7. Peer practice (docs read 2026-12-02)

- **Eleventy**: a plugin is a function `(eleventyConfig, options)` added with `addPlugin`. There is
  no config schema, and post-build is `eleventy.after` with per-page `results`. Order between
  plugins is not documented beyond registration; listeners run in parallel unless set sequential.
- **Astro**: `{ name, hooks }`, listed in `integrations: [...]` and run **in configured order**,
  with no before/after. A per-integration logger prefixes the name. `astro:build:done` gets the
  pages and the asset map.
- **Hugo**: modules are declarative mounts only, with no hooks.

None of the three has an anchor-ordered post-build step list or a report section. kiss needs both,
because its settle order and report are output (§3.5, §3.6). Astro's `{ name, hooks }` object and
per-extension naming is the shape this contract follows.

## 8. Open for the critique

1. Should step anchors (`after`) be names, or should the full order be one list in the registry?
   One list is more legible to a person, but it puts every feature's name back in one core file.
2. Is `page.facts[name]` worth the test-path churn, against keeping `page.references` as a named
   field core declares?
3. §3.1's literal key in `config.js` keeps core spelling `packages`. Is that acceptable inside
   "core reaches packages only through the contract", given the key is site-facing API?
