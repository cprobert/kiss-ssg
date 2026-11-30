# Phase 3: the build state, the stages and the work orders

Design for [the roadmap's Phase 3](2026-11-10-roadmap-to-3.0.md#phase-3-a-boundary-inside-the-orchestrator-219-internal),
on `refactor/phase-3-build-state`
([session](../sessions/2026-11-29-phase-3-build-state.md)). Written 2026-11-29 at `4d1706e`.
**Approved by the operator, 2026-11-29: see "Approved 2026-11-29" at the end; D1–D12 are settled.**
It is amended in place with
dated sections, never forked.

Every claim is marked **(M)** measured, with the command or `file:line`, or **(I)** inferred.
"Derived" means arithmetic over measured numbers.

## 0. Decisions for the operator

Each is a choice. The design below is written for the recommended one.

| #   | Decision                                               | Recommended                                                                                                                   | The other choice, and its cost                                                                                                                                                                                              |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | What leaves the constructor (§ 4)                      | **Split start.** Folder preparation stays in the constructor. Everything else starts at the first call, or when the tick ends | **Pure constructor.** Folder preparation moves too. Site-visible: a script that puts files in the build folder between `new Kiss()` and its first call loses them. Needs an `### Upgrading` note and three `GUIDE.md` edits |
| D2  | Exit targets (§ 7)                                     | `privateReach` 0, `anyAnnotations` 70, `testPrivateReach` 0                                                                   | Stop after work order 5 at 26 / 69 / 181 and finish in a second branch. Leaves `rebuild.js` on the instance                                                                                                                 |
| D3  | What "one pass" means (§ 5)                            | One call and one record per written page. The three reading rules stay as they are                                            | One tokenizer for all three. Changes link and audit findings on real sites, so it is a feature, and the freeze forbids it                                                                                                   |
| D4  | The integrity check joins the pass (§ 5, work order 8) | Yes. It re-reads every HTML page on every non-dev build that has not failed, whatever the config                              | Drop steps 4 and 5 of work order 8. Nothing else depends on them                                                                                                                                                            |
| D5  | The live and unsettled sets stay process-wide (§ 2)    | Yes. Two copies of kiss-ssg in one process must share them, so they cannot move into a build's state                          | None that keeps `kiss-ssg build` working with a site's own copy of the engine                                                                                                                                               |
| D6  | `types/kiss.d.ts` loses its `private` lines            | Accept. No public member changes                                                                                              | Keep the fields on the class, which is the coupling this phase removes                                                                                                                                                      |
| D7  | The first engine slice                                 | Work orders 1 and 2 together. The first fleet check and the first Codex review follow work order 2                            | Review after work order 1 alone: a smaller diff, but Codex would not see the state pattern the later slices copy                                                                                                            |

**D1 has a third choice: the command's preload makes the fallback call.** Under
`kiss-ssg build|dev|check|aikb` the preload runs inside the child and reaches every instance
through `runState().live` (M: `lib/run-preload.js:77`). It could call `start` in place of the
constructor's microtask, leaving the microtask for `node router.js` only. It cannot replace the
first-use call: the default copy must be queued before the script's first registration, in the
script's own synchronous run (§ 4). Cost: a second cross-copy function at a global symbol, a
fallback for an engine that predates it, and two start paths to test, for no change in what is
built (I). Not recommended in this phase; it is the route to 3.0's explicit call.

**D8, `coreLines` in the first engine slice.** The gate has one line of headroom (M: 35,703 now
against a baseline of 35,704, after `b70b2db`) and the first two work orders add before the later
ones remove (§ 7: about +65 after work order 2, about −85 at the close; both I). Recommended:
the operator signs one re-record of `coreLines` after work order 2, in its own commit, with a
ceiling of 35,803, and the close requires 35,703 or fewer and records the lower number. Work
order 3 is expected at −5 (I), so it has no margin: if it grows, that stop is expected, and the
operator either extends the same allowance to it or the session lands 2 and 3 as one commit. The
other choice: land work orders 1 to 5 as one commit (+30 +35 −5 −40 −45 = −25, I), with no
re-record and a first review five work orders wide. Work orders 1 to 4 alone are +20, which fails
the gate.

**D9, what the two coupling numbers mean at zero.** `privateReach` and `testPrivateReach` count
a variable name, so once the class has no private member they read 0 whatever the code does.
Recommended: keep both in `scripts/budgets.mjs` as they are (they then fail if a private member
is ever reintroduced and reached), and let `boundary.test.js` carry the claim (§ 6). The other
choice: redefine them, for example as `stateOf(` call sites outside `lib/kiss.js` and the tests.
Cost: a change to `scripts/budgets.mjs` and its test, a baseline with no history, and a number
that this phase would then set rather than lower.

**D10, the stage order.** The roadmap asks for named stages in a fixed order. The settle
sequence today runs finalise, verify (integrity), finalise (packages), verify (links, audit).
Recommended: keep the order and treat the stage as a label on each step (§ 3). The other choice:
move `integrity` after `packages` so the stages are contiguous. Cost: a build that fails only its
integrity check would write its zips first, and under `cleanBuild: true` or `false` (no staging)
they would stay in the build folder of a failed build (M: `lib/build-finish.js:958`, the
packager's skip, reads the failure list integrity has just written to).

**D11, what the constructor still reads.** Under D1 as recommended it still reads the partials
and layouts from disk, starts the import of the site's helpers and runs the transforms' `setup`
(M: `lib/kiss.js:894-904`). Recommended: leave them, as the register stage. The other choice:
move them into `start` too. Cost, site-visible in two shapes: a partial the script registers on
`kiss.handlebars` between `new Kiss()` and its first call would be replaced by a same-named file
on disk, where today it wins; and a helper the script registers after an `await` would lose to
the registrar's same-named one, where today it wins (M: `lib/site-helpers.js:13-19` records that
script shape; I: both orderings, not probed).

**D12, a site that reads a private field.** After work order 7 `kiss._stack` and every other
`_` member is `undefined`. `GUIDE.md:2525` says code reading `_stack` "works today by accident";
it would stop working. Recommended: accept, rewrite that sentence in work order 9, and give the
2.19.0 entry an upgrade-note line. No fleet build script, example or `docs.js` reads one
(M: `grep` for the member names over `C:\Code\kiss` outside `node_modules`, `src/assets` and
build folders, and over `examples`, `starter`, `docs.js`: no hit). The other choice: keep a
read-only `_stack` getter on the class. Cost: one private member stays, `boundary.test.js` (a)
needs an exception, and `types/` keeps a `private` line.

## 1. The build state

One new module, `lib/build-state.js`. It holds the typedefs, `createBuildState()`,
`freshBuild()`, `resetBuild()`, `stateOf()`, the failure ledger's four functions and `drain()`.
`Kiss` keeps no private member at all. It finds its state through a module-level
`WeakMap<Kiss, BuildState>` in `build-state.js`, read with `stateOf(kiss)`. That module is not in
`package.json`'s `exports`, so `stateOf` is not public API (M: `exports` names `.` and
`./package.json` only; `lib/kiss.js:2241-2243`).

The state is nine parts, grouped by who writes each. Every field of the class today
(M: `lib/kiss.js:357-731`, 91 declarations by
`awk 'NR>=357 && NR<=731' lib/kiss.js | grep -cE "^\s*_[a-zA-Z]+( =|$)|^\s*get _"`) maps to
exactly one path. This table is the rename map the work orders use.

```js
/**
 * @typedef {Object} BuildState
 * @property {SitePart} site          fixed at configure; everything reads it
 * @property {LifecyclePart} lifecycle  written by lib/kiss.js
 * @property {StagingPart} staging    written by lib/staging.js
 * @property {FailuresPart} failures  written through the ledger functions
 * @property {RegistryPart} registry  written by lib/page-registry.js
 * @property {RenderPart} render      written by lib/kiss.js, lib/partials.js, the helpers
 * @property {AssetsPart} assets      written by lib/asset-copy.js
 * @property {BuildPart} build        one build's work and results; reset by a replay
 * @property {WatchPart} watch        written by lib/rebuild.js
 */
```

| Part        | Field (old name on `Kiss`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site`      | `config`, `logger`, `verbose`, `handlebars`, `markdown` (the same values the instance exposes; `logViewStats` reads `verbose`, `lib/page-registry.js:715`), `api` (the `Kiss` itself, see below), `directory` (`_defaultAssetCopy.directory`), `run` (new: the frozen `RunRequest`, § 2), `checkMode` (`_checkMode`), `ownsFolder` (`_ownsFolder`), `keepFolder` (`_keepFolder`), `helpersExplicit` (`_helpersExplicit`), `imageCacheDir` (`_imageCacheDir`)                                                                                                                                                                                                                                                                                                                                                                              |
| `lifecycle` | `started` (new, § 4), `closing` (`_closing`), `drainDepth` (`_drainDepth`), `generateRequested` (`_generateRequested`), `packagesDevNoticed` (`_packagesDevNoticed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `staging`   | `stagingDir` (`_stagingDir`), `oldDir` (`_oldDir`), `buildTarget` (`_buildTarget`), `settled` (`_buildSettled`), `promotedFrom` (`_promotedFrom`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `failures`  | `list` (`_failures`), `reported` (`_failuresReported`), `carried` (`_carriedFailures`), `byPage` (`_pageFailures`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `registry`  | `registrations` (`_registrations`), `directories` (`_registrationDirectories`), `scanned` (`_scanned`), `scanning` (`_scanning`), `scanRequested` (`_scanRequested`), `replaying` (`_replaying`), `seq` (`_registrationSeq`), `requests.sitemap`, `requests.llms`, `requests.feed`, `requests.robots` (`_sitemapRequest`, `_llmsRequest`, `_feedRequest`, `_robotsRequest`)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `render`    | `partialNames` (`_partialNames`), `graph` (`_graph`), `transformFailures` (`_transformFailures`), `siteHelpers` (`_siteHelpers`), `builtinHelperNames` (`_builtinHelperNames`), `helpersReady` (`_helpersReady`), `transformsReady` (`_transformsReady`), `bannerTexts` (`_bannerTexts`), `imageIndex` (`_imageIndex`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `assets`    | `manifest` (`_assetManifest`), `outputs` (`_outputs`), `pipeline` (`_pipeline`), `defaultCopy` (`_defaultAssetCopy`), `copySources` (`_copySources`), `sassFailures` (`_sassFailures`), `copies` (`_assetCopies`), `restorable` (`_restorableAssets`), `imageOutputs` (`_imageOutputs`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `build`     | `stack`, `promises`, `generating`, `callbacks`, `assetQueue`, `idIndex`, `idNoticed`, `startedAt`, `finishedAt`, `report`, `debugWritten`, `pipelineResults` (each the old name without `_`); `paths.sitemap`, `paths.llms`, `paths.feed`, `paths.redirects`, `paths.redirectsJson` (`_sitemapPath`, `_llmsPath`, `_feedPath`, `_redirectsPath`, `_redirectsJsonPath`); `redirectsFormats`, `redirectsFiles`, `redirectsUnset`; `results.links`, `.audit`, `.robots`, `.redirects`, `.packages`, `.purge`, `.images`, `.cacheHeaders`, `.aikb` (`_links`, `_audit`, `_robotsResult`, `_redirectsResult`, `_packagesResult`, `_purgeResult`, `_imagesResult`, `_cacheHeadersResult`, `_aikbVerdict`); `runs.redirects`, `.packages`, `.bannerRegistry`, `.consentClient`, `.cacheHeaders`, `.purge`, `.images` (the seven `_…Run` latches) |
| `watch`     | `watcher` (`_watcher`), `devServer` (`_devServer`), `inFlight` (`_rebuildInFlight`), `pendingReplay`, `pendingTargets`, `pendingAssets`, `unswept` (each the old name without `_`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

`_writeRoot` and `_writeConfig` are not fields: they stay the functions `writeRoot(state)` and
`writeConfig(state)` in `lib/staging.js` (M: `lib/staging.js:44-63`).

**Why `build` is its own part.** `replaySession` resets 36 fields by hand
(M: `lib/rebuild.js:64-129`). Each latch added with a feature needed a line there, and the
review names that list as the cost of the design
(M: `planning/reviews/2026-11-09-architecture-review.md:158-159`). `freshBuild()` returns those
fields at their initial values, and `resetBuild(state)` is
`Object.assign(state.build, freshBuild())`. A field added to `BuildPart` is then reset by
construction.

- The reset is **in place**: `state.build` keeps its identity, so nothing that holds the part
  can hold a dead one. Its arrays are replaced, exactly as `kiss._stack = []` replaces one today.
- `finishedAt` and `results.aikb` are not reset today. Resetting them is safe: both are read only
  through `reportInputs`, `refreshReport` returns early while `report` is `null`, and `finishBuild`
  sets both before it sets `report` (M: `lib/build-finish.js:42-63`, `231-233`).
- What a replay must **not** reset stays out of `build`: `failures.list` (it keeps the carried
  ones, `lib/rebuild.js:71-73`), `lifecycle.drainDepth`, `lifecycle.generateRequested`,
  `registry.seq` and `staging.settled` (M: none is in the list at `lib/rebuild.js:64-129`).
- `render.graph`, `render.imageIndex` and `assets.outputs` are cleared by their own methods
  (`clear()`, `reset()`, `beginPages()`), because long-lived closures hold them by reference
  (M: `lib/kiss.js:859-888`, `1037`). `resetBuild` calls those three.

**How a satellite takes its parts.** By parameter, typed as a `Pick` of the state:

```js
/** @param {Pick<BuildState, 'site'|'staging'>} state */
export function writeRoot(state) { … }
```

`npm run typecheck` then refuses a read of any part the function did not declare
(M: a scratch probe under the repo's `tsconfig.check.json` options, `tsc` exit 2,
`error TS2339: Property 'build' does not exist on type 'Pick<BuildState, "site" | "staging">'`).
The caller passes the whole state. A unit test passes an object with only those parts. No
`@param {any} kiss` remains.

**`site.api`.** The public instance, typed as `Kiss`. Three things need it and nothing else may
use it: the `this` of a site's callback (M: `lib/kiss.js:1623`, `1809`), the argument of the
site's helpers registrar (M: `lib/site-helpers.js:309`), and a replay, which re-issues the
site's own public calls (M: `lib/rebuild.js:152-232`). It reaches no private member, because
the class has none.

**What stays on `Kiss`.** The public surface, unchanged: the statics, `config`, `logger`,
`verbose`, `handlebars`, `markdown`, `registerPartials`, `copyAssets`, `page`, `pages`, `scan`,
`viewStats`, `generate`, `complete`, `report`, `sitemap`, `llms`, `robots`, `feed`,
`getModelByID`, `watch`, `close` and `Kiss.mode`. `drain`'s callers, `settle`, `generatePending`,
`runCallback` and `start` become module-level functions in `lib/kiss.js` over the state. They
are not exported: every named export of `lib/kiss.js` is public API
(M: `lib/kiss.js:334-340`).

**Replay and the watcher.** One state for the life of the instance. A replay calls
`resetBuild(state)`, filters `failures.list` to the carried ones and re-issues the registrations
through `site.api`. A scoped rebuild resets nothing. The dev watcher keeps the same state and
writes only `watch`.

## 2. Where `lib/run-state.js`'s state goes

It holds two different things, and they get different answers.

**The run request moves into the state.** `createBuildState` reads `currentRun()` once and
stores the result, frozen, as `site.run`. The three later reads in `lib/build-finish.js`
(M: lines 86, 253, 661) become `state.site.run.report`, `.aikb`, `.images` and
`.imagesRefresh`. After work order 5 `currentRun` has two callers, the constructor and
`Kiss.mode` (M today: five, `grep -n "currentRun" lib/*.js`). A build then answers to the
request it was made under, not to whatever the process says later.

**The live and unsettled sets stay process-wide.** They cannot be absorbed (a departure,
§ 10). They are held at `Symbol.for('kiss-ssg.run')` because the command's copy of kiss-ssg and
the site's copy can be two folders (M: `lib/run-state.js:4-10`), and the command's preload
closes "every live instance, whichever copy made it" (M: `lib/run-preload.js:70-79`). They
describe the process, not a build. What changes is that the registry stops reading a build's
private fields:

- `unsettledMessage` reads `_buildTarget` and `_failures` off the instance
  (M: `lib/run-state.js:104-109`). The constructor instead defines one non-enumerable property
  at `Symbol.for('kiss-ssg.unsettled')`, a function returning `{ folder, failed }`, the way
  `complete()` already marks a build failure (M: `lib/kiss.js:1784-1786`). `unsettledMessage`
  calls it, and falls back to `config.folders.build` and `0` for an instance without it.
- `_buildTarget` is always `config.folders.build` when set (M: `lib/kiss.js:990`, its only
  assignment), so the folder in the message does not change.
- The shape version stays 1. A bump would make `kiss-ssg build` throw against a site whose own
  engine is older (M: `lib/run-state.js:66-69`).
- `register`, `settled`, `released`, `track` and `closed` stay where they are called
  (M: `lib/kiss.js:967`, `1817`, `1828`, `2187`, `2205`).

The guard `atomic-build.test.js:247` counts `runState().live.size` and `.unsettled.size`, so it
is unaffected.

## 3. The named stages

The stage is a label on each piece of work. The order is the code's order today, and it is not
changed.

| Stage         | What runs in it                                                                                                                                                                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **configure** | The constructor: `resolveConfig`, `createBuildState` (the run request, the mode refusals, the `dev` and `cleanBuild` overrides), the Handlebars environment, markdown-it, the asset manifest, the output registry, folder preparation (`_setupFolders`, see D1)                                |
| **register**  | The constructor: `registerHandlebarsHelpers`, `registerPartials`, the transforms' `setup`, the site's helpers. Then the script: `.page()`, `.pages()`, `.scan()` (to `registerPage`'s snapshot), `.copyAssets()`, and the standing requests of `.sitemap()`, `.llms()`, `.feed()`, `.robots()` |
| **load**      | `start`: the pipeline's commands, the default asset copy, each `.copyAssets()` (one queue). Each registration's chain: model, controller, `preparePage` onto the stack. Everything `generate()` awaits before it renders (M: `lib/kiss.js:1646-1651`)                                          |
| **render**    | `generate()`, `generatePending` and a scoped `rebuildEntries`: `KissPage.generate()` writes the page, its Markdown copy and its facts (§ 5). The `generate` callback                                                                                                                           |
| **finalise**  | In the drain: `sitemap.xml`, `llms.txt`, the feed, `robots.txt`. Then settle steps 1 to 6 and 8                                                                                                                                                                                                |
| **verify**    | Settle steps 7, 9 and 10                                                                                                                                                                                                                                                                       |
| **publish**   | The three-way branch: discard or promote the staging folder, then `finishBuild` (the knowledge-base record, the redirect findings, the report, `KISS_REPORT`, `last-build.json`), then the rejection or the `complete` callback                                                                |

In dev, `start` also starts the dev server and the watcher. They belong to no build stage: they
are the session.

**The settle sequence** becomes `SETTLE_STEPS` in `lib/build-finish.js`, an array of
`{ name, stage, run }` that `complete()` walks in order. The order is today's
(M: `lib/kiss.js:1718-1747`). Each `run` takes the state as a `Pick`, which is its declaration
of what it reads; the "writes" column is what a unit test checks changed.

| #   | `name`           | Stage    | Reads (its `Pick`)                                | Writes                                                                         |
| --- | ---------------- | -------- | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | `purge`          | finalise | `site`, `staging`, `assets`, `build`              | stylesheets, pages that named one, `build.results.purge`, `failures`           |
| 2   | `images`         | finalise | `site`, `staging`, `assets`, `render`, `build`    | image variants, `assets.imageOutputs`, `build.results.images`, `failures`      |
| 3   | `redirects`      | finalise | `site`, `staging`, `assets`, `build`              | the redirect files, `build.paths.redirects*`, `build.redirects*`, `failures`   |
| 4   | `bannerRegistry` | finalise | `site`, `staging`, `assets`, `render`, `build`    | `consent-banners.json`, `failures`                                             |
| 5   | `consentClient`  | finalise | `site`, `staging`, `assets`, `build`              | `kiss-consent.<hash>.js`, `failures`                                           |
| 6   | `cacheHeaders`   | finalise | `site`, `staging`, `assets`, `render`, `build`    | the cache and security header files, `build.results.cacheHeaders`, `failures`  |
| 7   | `integrity`      | verify   | `site`, `staging`, `build`                        | `failures`                                                                     |
| 8   | `packages`       | finalise | `site`, `lifecycle`, `staging`, `assets`, `build` | the zips, `build.results.packages`, `lifecycle.packagesDevNoticed`, `failures` |
| 9   | `links`          | verify   | `site`, `staging`, `assets`, `build`              | `build.results.links`                                                          |
| 10  | `audit`          | verify   | `site`, `staging`, `build`                        | `build.results.audit`                                                          |

Every step takes `build` (its latch is in `build.runs` or `build.results`) and `failures` (it
reads the list, writes to it, or both), and steps 9 and 10 take `watch` for `quiet`
(M: `lib/kiss.js:1744-1747`). The Reads column is from reading each function (I: complete). The
typecheck is the arbiter: where it shows a row wrong, the implementer corrects the `Pick` and
this table, and reports the row.

The steps do **not** share a skip rule. Each one's guards today, which work order 5 must leave
exactly as they are (M: `lib/build-finish.js`, the line given):

| Step             | Skipped in dev                          | Skipped once the build has failed        | Other guard                                   |
| ---------------- | --------------------------------------- | ---------------------------------------- | --------------------------------------------- |
| `purge`          | yes (613)                               | yes (613)                                | `assets.purge` unset                          |
| `images`         | yes (660)                               | yes (660)                                | none                                          |
| `redirects`      | no                                      | no (863-868)                             | none; the writer decides                      |
| `bannerRegistry` | no                                      | no (495-506)                             | `bannerRegistry()` returns nothing            |
| `consentClient`  | no; written unminified (536)            | no (528-531)                             | `config.consent` unset                        |
| `cacheHeaders`   | yes (765)                               | yes (765)                                | none                                          |
| `integrity`      | yes (576)                               | yes (576)                                | none; it has no latch                         |
| `packages`       | yes, with one notice per instance (949) | yes (958)                                | `config.packages` false; no page in a package |
| `links`          | yes (312)                               | no: it leaves the failed pages out (310) | `links.check` false                           |
| `audit`          | yes (390)                               | yes (391)                                | `audit.check` false                           |

Two rules the walk keeps, because byte-identity depends on them:

- A step that returns no promise is not awaited. Today `_checkIntegrity()`, `_checkLinks()` and
  `_runAudit()` are synchronous calls (M: `lib/kiss.js:1737`, `1744`, `1747`). The walk is
  `const r = step.run(state); if (r && typeof r.then === 'function') await r`.
- Each step keeps its own latch and its own skip conditions, moved to `build.runs` and
  `build.results` and otherwise unchanged. No shared `once()` helper: the latches differ (seven
  latch a promise, two latch a result; M: `lib/build-finish.js:311`, `389`, `496`, `610`).

## 4. Construction and the start

**What the constructor does today** (M: `lib/kiss.js:742-968`): resolves config; starts the
minifier's import; logs; `_setupFolders()` (sweeps stale staging siblings, creates the folders,
empties the build folder); creates the pipeline and queues its commands; queues the default
asset copy; registers helpers and partials from disk; starts the transforms' `setup` and the
import of the site's helpers; in dev starts the dev server and the watcher; registers with the
run state.

**The roadmap's sentence cannot be met as written.** "Starting a build is an explicit call the
command makes." The command does reach the instances: its preload runs inside the child and
holds each one through `runState().live` (M: `lib/run-preload.js:77`). What it lacks is the
moment. The default asset copy must be queued before the script's first registration, or
`data[0]` is no longer that copy (M: `lib/kiss.js:249-252`, `GUIDE.md:1753`), and that
registration happens in the script's own synchronous run, which the preload cannot interrupt.
Under `node router.js` there is no command at all. So the call that fixes the order is the
engine's own, at the first use (a departure, § 10). The command could make the fallback call
(D1's third choice); it is not recommended here.

**The design: split start (D1).** `start(state)` is one module-level function in `lib/kiss.js`,
idempotent on `lifecycle.started`, and a no-op once `lifecycle.closing` is set. It runs, in
today's order: the minifier preload, the pipeline's creation and queue, the default asset copy,
and in dev the server, the watcher and the first reload.

- The constructor keeps configure and register, and folder preparation.
- **Who calls `start`:** the first of `copyAssets`, `page`, `pages`, `scan`, `viewStats`,
  `generate`, `complete`, `sitemap`, `llms`, `robots`, `feed`, `watch`, synchronously, before
  that method's own work. The call is in the **public** method, never in a private forwarder a
  later work order deletes: `page()` itself holds it (`pages()` reaches it through `page()`).
  And the constructor schedules one `queueMicrotask(() => start(state))`,
  so a script that calls nothing else still starts when its current tick ends. The microtask
  is only for that script: it runs after the script's synchronous registrations, too late to
  put the default copy first.
- `close()` and `report()` do not start a build.

**Proof that each caller is covered** (M, on a scratch copy of `4d1706e` with this change; the
patch is 11 one-line calls plus moving three blocks, 21 lines more by `wc -l`. It did not include
the `directory` parameter of work order 1 step 3, so that step is I until work order 0's test (b)
passes over it):

| Caller                                          | Evidence                                                                                                                                                                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The integration and unit tests                  | `npx vitest run`: 5,275 of 5,287 pass, 10 skipped, 2 fail. Base on the same copy: 5,277 pass, 0 fail. The two: `types.test.js` (the prototype did not regenerate `types/`), and `replay-equivalence.test.js:137`, which reads `kiss._watcher` in the same tick as `new Kiss()` |
| The fifteen `examples/`, under `kiss-ssg build` | All 15 exit 0 on both copies. `diff -rq base/examples proto/examples`: one file differs, `10-asset-pipeline/src/assets/css/generated.css`, by a timestamp its own pipeline tool writes into a source file                                                                      |
| `docs.js`, under `node docs.js`                 | Exit 0 on both. `diff -rq base/docs proto/docs`: no difference, 85 files                                                                                                                                                                                                       |
| The fleet                                       | Not run (no build into a site folder in this task). Every router's first call follows `new Kiss()` in the same tick (M: `grep` of the nine routers under `C:\Code\kiss`; I: that this makes them identical). The fleet check after work order 2 measures it                    |
| `kiss-ssg dev` and `check`                      | Inside the suite run above: `test/integration/run-dev.test.js` and `check.test.js` passed (I: that they exercise the start under each command; not probed separately)                                                                                                          |

Why each hazard is closed:

- **`data[0]` stays the default asset copy** (`lib/kiss.js:249-252` documents it). `start` runs
  before the first call's own work, so the default copy is queued first even when that call is
  `.copyAssets()`, as it is in four fleet routers (M: `grep`, diploma-msc, learna-kiss, medulla,
  metacarpus).
- **A file the script puts in the build folder after `new Kiss()` survives**, because the folder
  is emptied where it is today. Three of the repo's own tests rely on it
  (M: `test/integration/lifecycle.test.js:479-481`, `507`, `619`), and `GUIDE.md:244` documents
  it.
- **A helper the script registers after an `await` still wins** over the registrar's, because
  the helpers' import still starts in the constructor (M: `lib/site-helpers.js:13-19` records
  the shape).
- **The mode refusals and `register()` stay synchronous** in the constructor.
- **A change of directory between `new Kiss()` and the first call.** Today the default copy's
  source, target and staged target are all fixed inside the constructor. Delayed, three things
  would read the working directory at the first call, and each must use `site.directory`, the
  directory at construction, in its place: the copy's source and target
  (`lib/asset-copy.js:81-83`); the label (`:103`); and **the staging translation**.
  `stagedPath` resolves the build target, which is stored as the author wrote it
  (M: `lib/kiss.js:990`, `lib/staging.js:148-151`), and joins onto a staging folder that is
  relative too (`:154`). Resolved against a new directory, the target is no longer inside the
  build folder, so the copy goes to the **published** folder under `'atomic'` and `check`
  (M: Codex's probe; re-derived by reading those lines). So `stagedPath` takes the directory and
  resolves `buildTarget`, `stagingDir` and its result against it. With an unchanged directory
  every result is today's. The dev server's root is resolved the same way. The watcher is not
  changed, so a dev script that changes directory in that gap watches from the new one (I: no
  such script exists; recorded in § 8).

**What still differs, and only in timing** (I: none is visible in a build folder): the minifier
import, the pipeline and the asset copy begin up to one microtask later; in dev the server binds
at the first call rather than inside `new Kiss()`.

**The pure constructor, if the operator chooses it.** Folder preparation moves into `start` too
and the microtask fallback goes. Measured on the same scratch copy: 13 tests fail in 7 files.
Twelve are real. Nine read a construction effect before any other call, and three put a
directory in the build folder between `new Kiss()` and `.scan()` and lose it
(`lifecycle.test.js:486`, `517`, `640`). That second shape is a site's shape too, and
`GUIDE.md:244`, `264` and `2239` promise today's behaviour. It would be an Amendment: 2.19.0
with an `### Upgrading` note. It is the shape 3.0 should have, when the command owns the call.

## 5. One pass over each written page

**Today's readers** (M):

| Reader    | Where it reads                                                                                   | What it extracts                                                                       | Reading rule                                        |
| --------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Link scan | At write, from the string (`lib/kiss-page.js:450`), and again after a purge rewrite (`336`)      | `page.links`: every `href`, `src`, `srcset`, `action`, sorted                          | One regex over opening tags (`lib/links.js:27`)     |
| Audit     | At write (`lib/kiss-page.js:453`, `337`)                                                         | `page.audit`: the `PageFacts` (`lib/audit.js:916-1032`)                                | Several regexes, quote-aware (`lib/audit.js:336`)   |
| Packager  | At the settle, from disk (`lib/packages.js:530-541`)                                             | `{ needs, anchors, base }` per member page, then per HTML or CSS file a member reaches | `htmlparser2` (`lib/packages.js:176-232`)           |
| Integrity | At the settle, from disk, every HTML page of every non-dev build (`lib/build-finish.js:577-585`) | each `<script src>` and `<link href>` with an `integrity` attribute                    | Regex over elements only (`lib/integrity.js:90-97`) |

Two more readers open written pages and stay outside the pass (M):

- **The CSS purge** reads every rendered page and every other `.html` in the build folder, whole
  (`lib/css-purge.js:388-398`), when `assets.purge` is set. It needs the full markup for its
  selectors, not a fact that can be parked, so it keeps its read.
- **`writeMarkdownCopy`** reads one written page back (`lib/kiss-page.js:310-311`) to make a
  copy for a page that rendered before the build asked for `llms.txt`. It converts the whole
  page, so it keeps its read too.

So the integrity check is not the only step that re-reads every page: under `assets.purge` the
purge does as well. It is the only one that does so on every non-dev build whatever the config.

The three rules differ on purpose: the link scan accepts a stray match and the audit cannot
(M: `lib/audit.js:316-320`, `330-335`). Unifying them changes findings (D3).

**The shared pass.** One function in `lib/kiss-page.js`, `describeOutput(html, outputPath,
{ packaged, integrity })`, returning `{ links, audit, references, integrity }`. Both write
sites call it (`generate()` and `replaceInOutput()`), so a purge rewrite cannot leave one fact
stale: that is the class, two call sites that must stay in step.

- `links` and `audit`: the two existing extractors over the string as rendered, unchanged.
  `null` exactly when `hash` is.
- `references`: `lib/packages.js`'s `extractReferences`, run only for a page that is a package
  member **and** whose output path ends `.html` or `.htm`. `null` when `hash` is `null`, when
  `options.package` is not a string, and for any other extension. The packager reads a member
  that is not HTML with its CSS extractor (M: `lib/packages.js:537-539`; a member need not be
  HTML, `:396-404`), and it goes on doing that from disk.
- `integrity`: the `{ ref, integrity }` pairs `checkIntegrity` finds, from a new export
  `extractIntegrity(html)` in `lib/integrity.js` holding the loop's first half
  (`lib/integrity.js:124-131`). `null` when `hash` is `null`, in dev, and for an output path
  that is not `.html` or `.htm` (the check's own filter, `lib/build-finish.js:578-581`).

`references` and `integrity` replace a read of the file, so they are taken from
`html.toWellFormed()`, not from the string as rendered. The two differ when the page holds a
lone surrogate (a JSON `"\ud800"`, a slice through an emoji): the write encodes it as U+FFFD,
and a read gives U+FFFD back (I: `toWellFormed()` gives the same string as that round trip;
work order 8 tests it). `links` and `audit` keep the rendered string, as today.

The packager's `referencesOf(rel)` is handed a `Map` of member page to parked `references` and
reads the file for everything not in it: a member that is not HTML, non-member HTML and every
stylesheet. `checkIntegrity` takes `{ buildTo, refs }` in place of `{ buildTo, html }`.

## 6. Tests off private fields

295 reaches, in 24 files (M: `grep -rEo "\b(kiss|site|k|instance|app)\._[A-Za-z]+" test
--include=*.js | wc -l`; the per-member table is in § 7). They are two different things.

**Read state** (227: every member that is a field; derived, 295 − 68). These move to
`stateOf(kiss).<part>.<field>` by the § 1 table. This is a re-homing, not a decoupling: the test
still reads engine state, now through the declared, typed object the roadmap names. Thirteen
of them are `_failures` reads in integration tests after a build settled
(M: `watch-failure-lifecycle.test.js` 9, `watch.test.js` 2, `lifecycle.test.js` 1,
`unit/rebuild.test.js` 1). Those move to `kiss.report().failures`, which is refreshed whenever a
failure lands (M: `lib/asset-copy.js:214`, `lib/kiss.js:1134`, `1332`, `1620`). An assertion
that fails on the report (it reads `error`, or runs before the first settle) goes to the state
instead, and the implementer lists it.

**Call or patch a method** (68: `_requestReplay` 28, `_requestRebuild` 10, `_replay` 9,
`_discardStaging` 6, `_runRebuildQueue` 3, `_promote` 2, `_handleChange` 2, `_drain` 2,
`_rebuild`, `_refreshReport`, `_reportInputs`, `_preparePage`, `_prepareMultiplePages`,
`_idIndexFor` 1 each, and 8 `vi.spyOn` sites the count does not see). The satellites call each
other through `kiss._x()` so that a patch is seen (M: `lib/build-finish.js:7-9`). That
indirection goes. The replacements, each mechanical:

| Today                                                                                 | After                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kiss._requestReplay()`, `._requestRebuild(e)`, `._replay()`, `._discardStaging()`, … | The module function with the state: `requestReplay(state)`, `discardStaging(state)`                                                                                                                                                                                                                                                         |
| `kiss._drain()`                                                                       | `drain(state)` from `lib/build-state.js`                                                                                                                                                                                                                                                                                                    |
| A fake `_requestReplay: vi.fn()` to see what `handleChange` asked for                 | Set `state.lifecycle.closing = true` (the queue then starts nothing, `lib/rebuild.js:317`), call `handleChange(state, …)`, read `state.watch.pendingReplay` and `pendingTargets`. Where the test counted calls (`toHaveBeenCalledTimes(2)`), set `pendingReplay = false` and clear `pendingTargets` between the calls and assert after each |
| `vi.spyOn(kiss, '_reload')` (5 sites)                                                 | `state.watch.devServer = { refresh: vi.fn(), close: async () => {} }`; `reload` passes its argument straight to `refresh` (M: `lib/rebuild.js:670-677`)                                                                                                                                                                                     |
| `vi.spyOn(kiss, '_rebuild')` (3 sites)                                                | `vi.spyOn(entry.page, 'generate')` on each `state.build.stack` entry; "not called" and "called once" keep their meaning                                                                                                                                                                                                                     |
| `kiss._replay` wrapped to count replays (`replay-equivalence.test.js:152`)            | Compare `state.build.stack` before and after: a replay replaces the array (M: `lib/rebuild.js:64`), a scoped rebuild does not                                                                                                                                                                                                               |
| `kiss._promote` wrapped (`redirects.test.js:148`)                                     | `vi.spyOn(fsp, 'rename')` (the default import of `node:fs/promises`, which `staging.js` uses so tests can spy, `lib/staging.js:6-7`); check `_redirects` exists under `from` when it is the staging folder                                                                                                                                  |
| `kiss._helpersReady = new Promise(…)`                                                 | `state.render.helpersReady = new Promise(…)`                                                                                                                                                                                                                                                                                                |

The unit tests' fake instances (M: 77 `_x:` keys in seven files,
`grep -rnE "^\s+_[a-zA-Z]+:" test/unit/*.js`) become fake states with only the parts the
function's `Pick` names.

A new `test/unit/boundary.test.js` is the check a rename cannot satisfy: (a) `Kiss.prototype`
and a built instance have no own property name starting with `_`. Then, over `lib/staging.js`,
`asset-copy.js`, `page-registry.js`, `build-finish.js`, `rebuild.js`, `site-helpers.js` and
`run-state.js`:

- (b) no member access of the form `<identifier>._<letter>` on any receiver;
- (c) every exported function whose first parameter is named `state` has, in the JSDoc block
  directly above it, `@param {Pick<BuildState, …>} state` or `@param {BuildState} state`. The
  typecheck runs with `"strict": false` (M: `tsconfig.check.json`), so a parameter with no
  annotation is `any` and a bare rename of `kiss` to `state` would type-check and prove nothing.
  `lib/rebuild.js` has no `@param` at all today, for ten exports (M: `grep -c "@param"`), and
  `lib/build-finish.js` five for sixteen;
- (d) no parameter named `kiss`, and no `@param` of type `{any}`, `{*}`, `{?}`, `{Object}` or
  `{object}` for a parameter named `state`;
- (e) no `stateOf(` and no `bindState(`. `stateOf` returns the whole state, which would hand a
  function parts its `Pick` did not declare. Across all of `lib/`, those two names appear only
  in `kiss.js` and `build-state.js`.

(c) to (e) pass only from work order 7 on, when the mid-branch idiom (§ 9) has gone.

## 7. The budget arithmetic

Opening values (M: `node scripts/budgets.mjs --check`, exit 0, at `4d1706e`): `coreLines`
35,704; `privateReach` 116; `anyAnnotations` 97; `testPrivateReach` 295; `claudeMdBytes` 37,037,
with no headroom on either of the last two gated sizes. Since `b70b2db`, `coreLines` is 35,703
(M: `node scripts/budgets.mjs`), one line under its recorded baseline.

**Targets: `privateReach` 0, `anyAnnotations` 70, `testPrivateReach` 0.**

`privateReach` counts distinct `kiss._name` strings in `lib/` outside `kiss.js`, comments
included (M: `scripts/budgets.mjs:45-52`; one of the 116 is the literal `kiss._x` in comments).
All 116 are in five files (M: `grep -l "kiss\._[A-Za-z]" lib/*.js`). Renaming the parameter
would zero it and prove nothing, which is why `boundary.test.js` exists. Each name leaves when
its field moves (derived from the per-name table measured with
`grep -o "kiss\._[A-Za-z]\+" lib/*.js`):

| After work order | `privateReach` | `testPrivateReach` | `anyAnnotations` |
| ---------------- | -------------- | ------------------ | ---------------- |
| 2                | 116 − 21 = 95  | 295 − 39 = 256     | 97 − 15 = 82     |
| 3                | 95 − 6 = 89    | 256 − 24 = 232     | 82 − 2 = 80      |
| 4                | 89 − 26 = 63   | 232 − 48 = 184     | 80 − 7 = 73      |
| 5                | 63 − 37 = 26   | 184 − 3 = 181      | 73 − 4 = 69      |
| 6                | 26 − 10 = 16   | 181 − 12 = 169     | 69 − 1 = 68      |
| 7                | 16 − 16 = 0    | 169 − 169 = 0      | 68               |

These are expected values (derived, I: that each work order removes exactly its names). The gate
at each slice is direction only (`--check`). The targets bind at the close.

**Typing the satellites.** Two things keep the satellites' bodies out of the type checker
today: the 21 `{any} kiss`, and parameters with no annotation at all, which are `any` under
`"strict": false` (`lib/rebuild.js` has no `@param`; § 6). Both go: every function that takes
the state declares its `Pick`, and `boundary.test.js` (c) holds it. That adds JSDoc lines where
none exist, which § 7's line table counts. Measured on `lib/staging.js` in a scratch copy: with its 12 `kiss` parameters
given a typed shape, `tsc -p tsconfig.check.json` reports 0 errors inside the module's 493 lines
(the 12 it reports are at the call sites in `lib/kiss.js`, where the probe still passed `this`).
The other four satellites are not probed (I: they type as cleanly). `rebuild.js` is the largest
unknown: 677 lines the checker has never read with a typed parameter. The rule for an implementer
who meets a type error: correct the typedef, or narrow with a real check the code already
implies. Never `{any}`, never a cast, never `@ts-ignore`. More than ten errors in one module
that a typedef does not settle is a stop-and-ask.

`anyAnnotations`: 36 of the 97 are in the six orchestrator files (M: `grep -c "{any}"`:
`staging.js` 17, `page-registry.js` 7, `kiss.js` 7, `build-finish.js` 4, `asset-copy.js` 1).
Twenty-one are `@param {any} kiss` (M). The 29 that go: those 21; in `staging.js` the `any`
return of `writeConfig` and the `target` and return of `toReportedPath`; in `page-registry.js`
`options` and `origin`; `reportInputs`' return; the two `{any} entry` in `kiss.js`. That gives 68. The target is 70, two of slack, because a new typedef may honestly need one. No new typedef
may use `{any}` for a state part.

**`coreLines` ends at or under 35,703, but not at every slice** (D8). The first two work orders
add before the later ones remove. Expected change per work order (I, except where marked):

| Work order | Adds                                                                                | Removes                                                                                   | Net (I) |
| ---------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| 1          | `_start`, its JSDoc, two fields, 12 calls, one parameter (M for the prototype: +21) | nothing                                                                                   | +30     |
| 2          | `build-state.js`'s frame (about 100), `stateOf` lines in `kiss.js`                  | 11 forwarders and two getters (M: `lib/kiss.js:1338-1377`, 40 lines), 18 `@private` lines | +35     |
| 3          | the `failures` part, four ledger functions moved                                    | their methods in `kiss.js`, four `@private` lines                                         | −5      |
| 4          | the `registry` and `build` parts, `freshBuild`                                      | forwarders `lib/kiss.js:1456-1493` (M: 38 lines), about 25 `@private` lines               | −40     |
| 5          | results and latches, `SETTLE_STEPS`, a `@param` block for 11 exports that have none | forwarders `lib/kiss.js:1384-1451` (M: 68 lines), about 30 `@private` lines               | −45     |
| 6          | the `assets` and `render` fields                                                    | about 12 `@private` lines                                                                 | 0       |
| 7          | the `watch` part, `resetBuild`, a `@param` block for `rebuild.js`'s 10 exports      | forwarders `lib/kiss.js:2145-2175` (M: 31 lines), the reset list (M: 66 lines)            | −85     |
| 8          | `describeOutput`, `extractIntegrity`                                                | the page re-read in `checkPageIntegrity`                                                  | +25     |

Sum: about −85 (I). After work order 2: +65. After 3: +60. After 4: +20. After 5: −25. No work
order runs `--record`; the one re-record of D8 is the session's,
after the operator signs it.

_Superseded 2026-11-30:_ the first three rows measured +48, +52 and +95. The table is re-derived
in "Re-derived 2026-11-30: the `coreLines` budget, after work orders 1–3", which projects a close
near 35,880, not 35,620.

**`claudeMdBytes` stays at or under 37,037, without a re-record.** One new module costs one
table row of 122 bytes (M: the `run-state.js` row is 121 characters plus a newline). Work order
2 pays for it in the same commit by replacing the first sentence of "Pipeline in one paragraph",
274 bytes (M: `printf '%s' … | wc -c`; present once), with a 145-byte sentence that is true from
that commit on. Net −7 bytes. No other module is added: the pass is a function in
`kiss-page.js`, the steps a list in `build-finish.js`.

`aikbBytes` is not gated; `AIKB/build-state.md` adds to it. `msPerPage`: work order 9 runs the
bench; the pass removes one synchronous read of every page (I: no worse).

## 8. Risks, and what the fleet check cannot see

The fleet check compares six build folders, `main` against the branch. It sees a wrong write
root, a lost asset, a reordered step, a changed page. It does not see:

| Blind spot                                                                                     | What covers it                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dev: the server, the watcher, the first reload, `kiss-ssg dev`'s linked child                  | `watch.test.js`, `watch-failure-lifecycle.test.js`, `lifecycle.test.js:790-835`, `run-dev.test.js`. An operator eyeball of one `kiss-ssg dev` run |
| A replay's reset (a field left out of `freshBuild`, or put in that should persist)             | `replay-equivalence.test.js`, and the unit test of `freshBuild` in work order 7 that compares a reset state with a new one                        |
| `check` and `aikb` (staged and discarded), `KISS_REPORT`, `last-build.json`                    | `test/integration/check.test.js`; the operator's CMS-site `check` recipe at the close                                                             |
| The report (`kiss.report()`), which is not in the build folder                                 | Work order 9 diffs `kiss-ssg check` JSON, base against branch, on two fleet sites (`pipeline[].duration` masked)                                  |
| Learning packages (I: no fleet site uses `package`)                                            | `examples/13-course-packages`: the zips' hashes, base against branch, in work order 8                                                             |
| Several instances in one process                                                               | `atomic-build.test.js:247`, in every work order's verify                                                                                          |
| Timing: `start` at the first call, one microtask later than today                              | Nothing measures it. Recorded as a known difference (§ 4)                                                                                         |
| A dev script that changes directory between `new Kiss()` and its first call                    | Nothing. Recorded (§ 4)                                                                                                                           |
| Two versions of kiss-ssg imported by one script: the unsettled message loses its failure count | Nothing. The exit code and the folder are unchanged (I)                                                                                           |
| `types/kiss.d.ts`                                                                              | `test/unit/types.test.js`                                                                                                                         |
| Windows-only promotion paths                                                                   | CI's Windows leg                                                                                                                                  |

Risks in the work itself:

- **A wrong move still passes most tests.** Each work order moves one part and verifies with a
  grep that the old name is gone from `lib/` and `test/`, so a half-moved field fails loudly
  (`undefined`), not quietly.
- **Stale references.** No code may hold `state.build.stack` (or any array of `build`) across
  an `await` that a replay can run in, unless it does so today. The move is one-for-one:
  `kiss._stack` at a line becomes `state.build.stack` at that line, never a local hoisted above
  an `await`.
- **`failures.list` is reassigned** (M: `lib/kiss.js:1030`, `1088`, `1292`;
  `lib/asset-copy.js:181`; `lib/rebuild.js:71`). Every reader reads `state.failures.list` at the
  point of use, as today.
- **Mid-branch, satellites are mixed.** Between work orders 2 and 7 a satellite function may
  still take `kiss` and read moved fields through `stateOf(kiss)`. That is expected and ends at
  work order 7.

## 9. Work orders

Common to all. **Never commit, never run `--record`, never run `npm run gates`** (the session
does). Every changed `lib/` module's `AIKB/` doc is updated in the same work order. A comment
that names a moved member is rewritten in the same work order (the metric counts comments).
Moves are one-for-one by the § 1 table: no tidying, no reordering, no renamed local.

**The mid-branch idiom.** From work order 2 to work order 7, a satellite function that still
takes `kiss` reads a moved member through `stateOf(kiss)`. Its unit tests' fake instance is then
bound to a fake state with `bindState(fake, state)`, holding only the moved fields. The unit
test file of every satellite a work order touches is in that work order's scope, named or not.
When the function takes `state` itself, the fake instance and the binding go.

**Stop and ask, in every work order,** when: a test fails for a reason the steps do not
predict; V-budget fails; a change is needed outside the paths in scope; the § 1 table has no row
for a member; a type error cannot be settled by the rule in § 7; or a step's `verify` cannot be
made to pass without changing an assertion's meaning.

Verify commands used below:

- **V-budget:** `node scripts/budgets.mjs --check` exits 0. In work orders 1 and 2 only, before
  the re-record of D8: it may exit 1 with `coreLines` the one row marked `worse`, at 35,803 or
  fewer. Work order 3 has no such allowance; if it fails there, that stop is the one D8 expects.
  _Amended 2026-11-30: the allowance is gone; V-budget exits 0 in every work order against the
  37,000 ceiling. See "Amended 2026-11-30" at the end._
- **V-types:** `npm run typecheck` exits 0, then `npm run types`, then
  `npx vitest run test/unit/types.test.js` passes.
- **V-guard:** `npx vitest run test/integration/atomic-build.test.js` passes.
- **V-gone `<names>`:** `grep -rnE "\._(<name1>|<name2>|…)\b" lib test` prints nothing.

### Work order 0: pin today's behaviour at the start seam

**Objective:** add characterisation tests for the behaviour § 4 promises to keep, passing on
the base.

- **In scope:** `test/integration/start.test.js` (new). **Out of scope:** everything else.
- **Assumptions:** these pass on the base, which `red-first.mjs` resolves as `main`, not
  `4d1706e` (I: each states documented behaviour; M for (c): `lifecycle.test.js:479-481` passes
  today).
- **Steps:**
  1. Write these tests with `makeSite` (`test/helpers/site.js`). Close each instance.
     - (a) The first entry of `complete()`'s data is the default asset copy, three times: when
       the script's first call is `.copyAssets()`, when it is `.page()`, and when it is
       `.pages()`. Identify the entry by its `data`, the copy's message
       (`Copied assets: … to …`), and assert it is at index 0 with the page's own entry after it.
       _Corrected 2026-11-29:_ this said "the one with no `id`", but the copy has an `id`
       (M: `lib/assets.js:465`, `:567`). The entry with no `id` is a page registered without a
       model, and the rule would have picked it.
     - (b) With `process.chdir(site.root)` and **relative** folders (`src: './src'`,
       `build: './public'`; absolute ones make the test vacuous): `new Kiss()`, then
       `process.chdir()` to an empty sibling folder, then `.scan().generate()` and `complete()`.
       Assert **only** where the default asset files are: present under the site's `public`,
       absent under the sibling. Assert nothing about pages. The folders stay relative
       (M: `lib/staging.js:44-46`), so on the base the pages of this script are themselves
       written under the sibling, and that is not what this test pins. Restore the working
       directory in `finally`.
     - (b2) The same script with `cleanBuild: 'atomic'`, stopped before `complete()` (await the
       `generate` callback, then `close()`): a file placed in `public` before `new Kiss()` is
       still there, and no default asset file is in `public`. And once more under a `check` run
       request (set and restore it the way `test/integration/check.test.js` or
       `atomic-build.test.js` does), through `complete()`: `public` is byte-for-byte what it
       was.
     - (c) A file written into the build folder after `new Kiss()` and before `.scan()` is still
       there after `complete()`.
     - (d) `new Kiss()`, then `await` a timer, then
       `kiss.handlebars.registerHelper('shout', mine)`, on a site whose `helpers/index.js`
       registers `shout`: the page renders with `mine`.
     - (e) `new Kiss()` alone, then `await` a timer: the default assets are in the build folder.

     `verify: npx vitest run test/integration/start.test.js` passes.

  2. These are not regression tests: they must pass on the base. Say so in the file's header
     comment. `verify: node scripts/red-first.mjs test/integration/start.test.js` exits **1**
     (passed on the base, which is wanted here). Exit 0 means a test failed on the base; exit 2
     means the run could not be made (M: `scripts/red-first.mjs:122-124`), and neither is a pass.
- **Stop and ask:** any of them fails on the base. That is a finding about § 4, not a test to
  adjust.
- **Single test:** `npx vitest run test/integration/start.test.js`

### Work order 1: `start` leaves the constructor

**Objective:** the constructor stops spawning, copying, binding and watching; `start` does it at
the first call or when the tick ends (§ 4, D1 as recommended).

- **In scope:** `lib/kiss.js`, `lib/asset-copy.js`, `lib/staging.js` (`stagedPath` only),
  `test/integration/replay-equivalence.test.js`, `test/unit/staging.test.js`,
  `AIKB/kiss.md`, `AIKB/asset-copy.md`, `AIKB/staging.md`, `types/`. **Out of scope:**
  `_setupFolders`, the helper and partial registration, `lib/run-state.js`, `GUIDE.md`.
- **Assumptions:** M: the prototype of this change passes all but two tests (§ 4). I: the
  private-method form below is equivalent to the prototype's.
- **Steps:**
  1. In `lib/kiss.js` add a private method `_start()` (JSDoc `@private`) holding, in this order,
     what the constructor does today at lines 827, 844-858, 906-962 and the `'Generating:'` log
     at 964. It begins `if (this._started || this._closing) return; this._started = true`.
     Declare `_started = false` with the other fields. Keep the constructor's `mode` available
     to it (a private field `_mode`). The constructor keeps lines 743-822, 829-839, 859-904 and
     `register(this)`, in today's order, and ends with `queueMicrotask(() => this._start())`.
     Rewrite the constructor's JSDoc (`lib/kiss.js:733-737`), which ships in `types/`, to say
     what it now does: resolves the config, sets up this instance's Handlebars environment,
     Markdown renderer and asset manifest, creates the folders and registers helpers and
     partials; the pipeline, the asset copy and, in `dev` mode, the dev server and the file
     watcher start with the first call on the instance.
     `verify: node -e "import('./lib/kiss.js')"` exits 0.
  2. Call `this._start()` as the first statement of the **public** `copyAssets`, `page`, `scan`,
     `viewStats`, `generate`, `complete`, `sitemap`, `llms`, `robots`, `feed` and `watch`. In
     `page`, not in `_page`: work order 4 deletes `_page`, and the guard must not go with it
     (`pages` calls `page`). Not `close`, `report`, `registerPartials` or `getModelByID`.
     `verify: grep -c "this._start()" lib/kiss.js` prints 12, and
     `npx vitest run test/integration/start.test.js -t "default asset copy"` passes.
  3. Everything the delayed default copy resolves uses the construction directory.
     `copyAssetFolder` gains a fifth parameter `directory = process.cwd()`, used in place of the
     working directory in its two `path.resolve` calls (lines 81, 83) and in the label's
     `path.relative` (line 103). `stagedPath(kiss, target, directory = process.cwd())` resolves
     `kiss._buildTarget` and `target` against `directory` and returns
     `path.resolve(directory, kiss._stagingDir, rel)` when it translates; `copyAssetFolder`
     passes its `directory` to both of its `stagedPath` calls (lines 84, 116). With the default
     the function returns what it returns today except that a translated path is absolute:
     check that against `test/unit/staging.test.js` and `asset-copy.test.js`, and if either
     asserts a relative staged path, keep today's `path.join` when `directory` was not passed.
     `_start()` passes `this._defaultAssetCopy.directory` for the default copy through
     `_copyAssets`; the public `copyAssets` passes nothing. In `_start()` the dev server's
     `root` is `path.resolve(this._defaultAssetCopy.directory, this.config.folders.build)`.
     `verify: npx vitest run test/integration/start.test.js test/unit/asset-copy.test.js test/unit/staging.test.js` passes, (b) and (b2) included.
  4. In `replay-equivalence.test.js`'s `build()`, call `register(kiss)` before the two lines that
     close and null the watcher. `verify: npx vitest run test/integration/replay-equivalence.test.js` passes.
  5. `verify: npx vitest run` passes in full; V-types; V-budget (`coreLines` about 30 worse,
     nothing else); V-guard.
- **Stop and ask:** any test other than the one in step 4 needs a change.
- **Single test:** `npx vitest run test/integration/start.test.js test/integration/lifecycle.test.js`
- **Corrected 2026-11-29, after the implementation (the session):**
  - **The stop was hit, on a third test the prototype did not see.** `test/integration/watch.test.js:310` ("round three: discard clears…") awaits `kiss._assetQueue` in the same tick as `new Kiss()`. With the start queued, that await no longer waits for the default copy. The copy then races the discard's `fs.rm` (`ENOTEMPTY`, in 2 of 3 full runs). The implementer measured this by probe (in staging: `true` on the base, `false` here). The test now yields one turn (`await null`) before the read, which passes on the base too. It is a private-field read in the constructor's tick, which D12 already accepts. A sweep for an unchained `new Kiss()` followed by a read of `_assetQueue`, `_promises`, `_pipeline`, `_pipelineResults`, `_watcher`, `_devServer` or `_generating` found no other.
  - **Step 3 contradicted itself.** A default `directory = process.cwd()` cannot tell "not passed", and the fallback is needed on Windows: `staging.test.js` expects a `path.join` with no drive letter. So `stagedPath`'s `directory` has no default, and today's code runs when it is undefined.
  - **Step 3's two calls are `kiss._stagedPath(…)`.** The delegator in `lib/kiss.js` passes `directory` through.
  - **`lib/rebuild.js:149`** still calls `_stagedPath` without a directory. That is unchanged, since dev never stages.
  - **`coreLines`** came in at +48, not the +30 inferred: 35,749.

### Work order 2: the state, and staging on its parts

**Objective:** create `lib/build-state.js` with the `site`, `lifecycle`, `staging` parts and
`assets.outputs` and `assets.manifest`, and make `lib/staging.js` take parts, not the instance.
The first fleet check and the first Codex review follow this work order.

- **In scope:** `lib/build-state.js` (new), `lib/kiss.js`, `lib/staging.js`, `lib/run-state.js`,
  and the four other satellites only where they read a moved member;
  `test/unit/build-state.test.js` (new), `test/unit/run-state.test.js`, `test/helpers/state.js`
  (new: re-exports `stateOf` and `bindState`), every test that reaches a moved member;
  `AIKB/build-state.md` (new), `AIKB/staging.md`, `AIKB/run-state.md`, `AIKB/kiss.md`,
  `CLAUDE.md` (one table row, one sentence), `types/`. **Out of scope:** any member not listed in
  step 3.
- **Assumptions:** M: `Pick` is enforced by the repo's typecheck (§ 1). M: `staging.js` reaches
  13 distinct members. I: `test/aikb.test.js`'s template headings can be copied from
  `AIKB/staging.md`.
- **Steps:**
  1. `lib/build-state.js`: the `BuildState` typedef with the parts above and only the fields
     this work order moves; `createBuildState({ config, logger, api, run })`; a module-level
     `WeakMap`; `bindState(kiss, state)` and `stateOf(kiss)`. The constructor calls both.
     `site.run` is `Object.freeze({ ...currentRun() })`: a copy, because `currentRun()` can
     return the process's own request object (M: `lib/run-state.js:84-85`).
     `verify: npx vitest run test/unit/build-state.test.js` passes (a new state has every field
     of the typedef at its initial value, and `site.run` is frozen).
  2. `lib/run-state.js`, first, because the next step's grep reaches it
     (M: `lib/run-state.js:108-109` reads `_buildTarget` and `_failures`): `unsettledMessage`
     calls `instance[Symbol.for('kiss-ssg.unsettled')]?.()` for `{ folder, failed }`, with the
     fallback in § 2. The constructor defines that property with `Object.defineProperty`
     (non-enumerable), returning the build folder and the failure count.
     `verify: npx vitest run test/unit/run-state.test.js` passes, and
     `grep -c "peek\._" lib/run-state.js` prints 0.
  3. Move, by the § 1 table: `_stagingDir`, `_oldDir`, `_buildTarget`, `_buildSettled`,
     `_promotedFrom`, `_checkMode`, `_ownsFolder`, `_keepFolder`, `_helpersExplicit`,
     `_imageCacheDir`, `_closing`, `_drainDepth`, `_generateRequested`, `_packagesDevNoticed`,
     `_started`, `_mode` (to `site.run.mode`), `_outputs`, `_assetManifest`. In `lib/kiss.js`
     read them through a local `const state = stateOf(this)`. In a satellite still taking
     `kiss`, through `stateOf(kiss)`. Delete each field's declaration and move its comment onto
     the typedef's `@property`. `verify: V-gone` for those names.
  4. `lib/staging.js`: every function takes `state` typed as the `Pick` it needs, and calls its
     siblings directly (`swapIn(state, …)`, not `kiss._swapIn`). `promote` takes the stack as a
     second parameter until work order 4. `stagingLogger(logger, state)` reads
     `state.staging`. `toReportedPath`'s `target` and return, and `writeConfig`'s return, are
     typed (`string`, `KissConfig`). Delete the eleven forwarders at `lib/kiss.js:1338-1377` and
     the `_writeRoot` and `_writeConfig` getters; their callers call the module function.
     `verify: grep -c "{any}" lib/staging.js` prints 2.
  5. Tests: `kiss._stagingDir` becomes `stateOf(kiss).staging.stagingDir`, and so on by the
     table; `kiss._discardStaging()` becomes `discardStaging(stateOf(kiss))`;
     `redirects.test.js:148` by the § 6 table. `test/unit/staging.test.js`'s fakes become fake
     states. `verify: npx vitest run test/unit/staging.test.js test/integration/staging.test.js test/integration/atomic-build.test.js test/integration/redirects.test.js` passes.
  6. `CLAUDE.md`: add the row
     `| The build state (typed parts, one per writer) | lib/build-state.js | AIKB/build-state.md |`
     (code-quoted and padded like its neighbours) after the page-registry row. Replace the first
     sentence of "Pipeline in one paragraph" (it begins `` `new Kiss(config)` resolves config,
makes its own Handlebars ``) with the one line below, 145 bytes (M).
     `verify: npx vitest run test/aikb.test.js` passes, and
     `node scripts/budgets.mjs` shows `claudeMdBytes` at 37,037 or fewer.

     ```text
     `new Kiss(config)` resolves config into one build state, prepares the folders and registers helpers and partials; its first call starts the rest.
     ```

  7. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** `staging.js` needs a part beyond `site`, `staging`, `assets`;
  `claudeMdBytes` is above 37,037 after step 5; `coreLines` is above 35,803.
- **Single test:** `npx vitest run test/unit/staging.test.js test/unit/build-state.test.js`
- **Corrected 2026-11-30, after the implementation (`ac19ef1`; the session):**
  - **`createBuildState({ config, api, run })` takes no `logger`.** The staging logger is `stagingLogger(raw, state)`, so it needs the state before it exists. The constructor fills `site.logger`, `assets.outputs` and `assets.manifest` straight after creating the state, and they are `null` until then. A grep shows nothing reads them in between. Later work orders that extend `createBuildState` keep this shape: a part that needs the logger is filled by the constructor, not passed in.
  - **There were ten forwarders, not eleven** (`_sweepStaleSiblings` through `_removeStaging`), plus the two getters.
  - **`promote(state, this._stack)` takes the stack before the swap's awaits;** the old `promote` read `kiss._stack` after them. A replay replacing the stack mid-promote is not on a supported path, since dev does not stage (Codex, slice 1: reachability inferred).
  - **`claudeMdBytes` moved −10, not −7.**
  - **Stale mentions for work order 9, outside this order's scope:**
    - comments in `lib/audit.js` (`_writeRoot`) and `lib/build-report.js` (`Kiss._reportedPath`);
    - `test/unit/audit.test.js` (two comments naming `_writeRoot`);
    - the AIKB docs of modules this order did not change that still name moved fields: `aikb.md`, `audit.md`, `build-report.md`, `kiss-page.md`, `scorm-bridge.md`, `testing.md` and `upstream.md`.
  - **A comment conflict for the operator:** the `_setupFolders` comment in `lib/kiss.js` says a pipeline step's `KISS_BUILD` never sees the staging path, while `_pipelineEnv` and `AIKB/kiss.md` say it does, on purpose. The moved getter comment dropped the false half; the `_setupFolders` comment is left for the operator to settle.
  - **`coreLines`** was +52, not the +35 inferred: 35,801.

### Work order 3: the failure ledger

**Objective:** move the failure list and its three identity sets into `state.failures`, with
the four ledger functions in `lib/build-state.js`.

- **In scope:** `lib/build-state.js`, `lib/kiss.js`, the five satellites where they read
  `_failures`, `_carry` or the page-failure methods; tests that reach them; the matching
  `AIKB/` docs; `types/`. **Out of scope:** `_sassFailures` (work order 6).
- **Assumptions:** M: `_failures` is reassigned in five places (§ 8). M: 24 test reaches, 13 of
  them after a settle (§ 6).
- **Steps:**
  1. Add the `failures` part. Move `_failures`, `_failuresReported`, `_carriedFailures`,
     `_pageFailures`. `verify: V-gone` for those four.
  2. Move `_carry`, `_recordPageFailure`, `_clearPageFailure` to `build-state.js` as
     `carry(state, failure)`, `recordPageFailure(state, entry, error)`,
     `clearPageFailure(state, entry)`, bodies unchanged, `entry` typed as `StackEntry` (a typedef
     added here from the literal at `lib/page-registry.js:289-310`). `_recordOutputFailure`
     becomes a module-level function in `lib/kiss.js`. `verify: V-gone carry|recordPageFailure|clearPageFailure|recordOutputFailure`.
  3. Tests: the 13 post-settle reads become `kiss.report().failures` (§ 6); the rest become
     `stateOf(kiss).failures.list`. List in the handback each of the 13 that had to go to the
     state, and why. `verify: npx vitest run test/integration/watch-failure-lifecycle.test.js test/unit/asset-copy.test.js test/unit/page-registry.test.js` passes.
  4. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** an assertion on `kiss.report().failures` passes only after changing what it
  matches.
- **Single test:** `npx vitest run test/unit/build-state.test.js test/integration/watch-failure-lifecycle.test.js`
- **Corrected 2026-11-30, after the implementation (parked in `stash@{0}`, `5706ffc`, not committed; the session's measurements):**
  - **Three ledger functions, not four.** § 1 and this order's objective say four; step 2 moves three (`carry`, `recordPageFailure`, `clearPageFailure`). `recordOutputFailure` stays in `lib/kiss.js` as a module-level function.
  - **`recordOutputFailure` calls `refreshReport(kiss)` directly,** not `kiss._refreshReport()`: a module-level function reaching a `@private` method is TS2341.
  - **Four satellites read the moved members, not five:** `asset-copy.js`, `build-finish.js`, `page-registry.js` and `rebuild.js`. `staging.js` reads none.
  - **§ 6's "refreshed whenever a failure lands" is false.** A push from `page-registry.js` or from a settle step refreshes nothing, and a replay sets the report to `null`. The 13 reads moved to `kiss.report().failures` hold only because a producer that does refresh (an asset copy, a helpers reload, an output or callback failure, a scoped rebuild) runs before each read. A test added later must check that for itself.
  - **Stale mentions for work order 9, outside this order's scope:**
    - `lib/site-helpers.js:47`, `types/site-helpers.d.ts:8`;
    - `test/unit/site-helpers.test.js:59`, `test/unit/redirects.test.js:1059`;
    - the AIKB docs `assets.md`, `build-report.md`, `controller-resolver.md`, `feed.md`, `image-encode.md`, `integrity.md`, `kiss-page.md`, `llms.md`, `model-resolver.md`, `redirects.md`, `robots.md`, `site-helpers.md` and `sitemap.md`.
  - **The coupling numbers landed exactly on § 7:** 89 / 80 / 232.
  - **`coreLines`** was +95, not the −5 inferred: 35,896, above D8's ceiling of 35,803. That is the stop. See "Re-derived 2026-11-30".
  - **Codex on the parked diff (`git diff HEAD 5706ffc`): no P1/P2.** It checked every moved reader and writer, the unsettled closure, the page-identity map, carry and reset, the five list replacements and the direct refresh. Two test-precision P3s are to be fixed when this order lands:
    - the three "report() between settles" tests (`watch-failure-lifecycle.test.js` `:649`, `:657`, `:686`, `:719` in the stash) should poll `stateOf(kiss).failures.list` again and keep their report assertions, or a producer that refreshes late can pass;
    - the stylesheet-label test (`:439`) should compare the ledger's full labels, because the report truncates a view at 120 characters (`lib/build-report.js:263`).

    A pre-existing race in the repeat-render test (`:525`; the same on `main`) needs a spy on the render starting, not a different predicate.

### Work order 4: the registry and the build's queues

**Objective:** move the registrations, the stack and the four promise lists, and make
`lib/page-registry.js` take parts.

- **In scope:** `lib/build-state.js`, `lib/kiss.js`, `lib/page-registry.js`, the other
  satellites where they read a moved member; tests; `AIKB/page-registry.md`, `AIKB/kiss.md`,
  `AIKB/build-state.md`; `types/`. **Out of scope:** the results and latches (work order 5).
- **Assumptions:** M: `page-registry.js` reaches 23 distinct members. I: after this move it
  needs none that is still on the instance.
- **Steps:**
  1. Add the `registry` part and, in `build`: `stack`, `promises`, `generating`, `callbacks`,
     `assetQueue`, `idIndex`, `idNoticed`, `startedAt`, `debugWritten`; in `render`: `graph`.
     Add `freshBuild()` returning the `build` fields moved so far. Move the members by the
     table. `verify: V-gone` for `_stack`, `_promises`, `_generating`, `_callbacks`,
     `_assetQueue`, `_idIndex`, `_idNoticed`, `_registrations`, `_registrationDirectories`,
     `_registrationSeq`, `_scanned`, `_scanning`, `_scanRequested`, `_replaying`, the four
     `_…Request`, `_debugWritten`, `_graph`, `_startedAt`.
  2. `lib/page-registry.js`: every function takes `state` as a `Pick`. `scanPages` calls
     `registerPage(state, options, process.cwd())` in place of `kiss.page(options)`.
     `registerPage` calls `prepareMultiplePages` and `preparePage` directly. Type `options` as
     `PageOptions` and `origin` as the return type of `pageOrigin`. `logViewStats` reads
     `state.site.verbose`. Delete the forwarders at `lib/kiss.js:1456-1493`, `_page` among
     them. The public `page()` keeps `this._start()` as its first statement (work order 1 put
     it there, not in `_page`) and then calls `registerPage(state, options, process.cwd())`.
     `promote` reads `state.build.stack` and loses its second parameter.
     `verify: grep -c "{any}" lib/page-registry.js` prints 0;
     `grep -c "kiss\._" lib/page-registry.js` prints 0;
     `grep -c "this._start()" lib/kiss.js` still prints 12; and
     `npx vitest run test/integration/start.test.js` passes, its `.page()` and `.pages()`
     ordering cases included.
  3. Move `_drain` to `build-state.js` as `drain(state, skipCallbacks)`, body unchanged.
     `verify: V-gone drain`.
  4. Tests by the tables in § 1 and § 6. `verify: npx vitest run test/unit/page-registry.test.js test/integration/link-helper.test.js test/integration/dedupe.test.js test/integration/view-stats.test.js` passes.
  5. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** `scanPages` calling `registerPage` directly changes a test's log
  expectation.
- **Single test:** `npx vitest run test/unit/page-registry.test.js`
- **Corrected 2026-11-30, after the implementation (not committed; the implementer's measurements):**
  - **`promote(state)` reads `state.build.stack` after the swap's awaits again.** This reverses work order 2's note, which had `promote` take the stack before them. A replay that replaces the stack mid-promote is still not on a supported path, because dev does not stage (reachability inferred, as in work order 2).
  - **`SitePart` gained `handlebars` and `verbose`.** Both are in § 1's `site` row. `preparePage` needs the environment, and step 2 names `state.site.verbose`. The constructor fills both after `createBuildState`, as it fills `logger`. `markdown` was not added, because nothing moved reads it yet.
  - **`RenderPart` starts with `graph` alone,** outside `freshBuild()`, because the partials hold it.
  - **`StackEntry.order` was mistyped as `number`.** The code has always built `[registration, item]`. The typedef was corrected to `number[]` under § 7's rule, and that was the only type error.
  - **Callers the step-1 list does not name moved too:**
    - seven `kiss._stackForRecord()` calls in `lib/build-finish.js`, now `stackForRecord(stateOf(kiss))` (M: `grep -c`);
    - the replay's `kiss._page(…)` in `lib/rebuild.js`, now `registerPage(stateOf(kiss), …)`, which bypasses `_start()` as `_page` did;
    - the two `{{link}}` closures in the constructor;
    - `_checkLinks` (a work-order-5 forwarder), which reads `stateOf(this).build.stack`.
  - **One assertion changed form, and the session should rule on it (§ 9 stop: an assertion's meaning).** In `page-registry.test.js` § "fails before it is prepared", `expect(kiss._preparePage).not.toHaveBeenCalled()` and the same check on `_prepareMultiplePages` had nothing left to spy on: `registerPage` now calls the module functions directly. They became two checks:
    - the one failure's message matches the model's or the controller's own error (`/^Model not found/`, `/^Model folder empty or missing/`, `/controller broke/`);
    - `state.build.stack` is empty.

    The first check is what keeps the test discriminating. The fake state has no `render` part, so a `preparePage` that was reached would throw a `TypeError` inside the same `try`. That would still be recorded as one failure with an empty stack, so a stack check alone would pass (I: from reading the code, not run against a broken build). Also, the `reportInputs` fake in `build-finish.test.js` now gives `build.stack` and an empty `idIndex` in place of a `_stackForRecord` stub, so the real `stackForRecord` returns the stack itself.

  - **No test spies on `page`.** `scanPages` calling `registerPage` changed no log expectation.
  - **`types/asset-copy.d.ts` changed.** `copyAssetFolder` now has an inferred return type in place of `any` (M: the emitted diff). The cause is inferred: `build.assetQueue` is typed `Promise<unknown>`, where the field was `Promise<any>`.
  - **Two behaviour shifts for work order 9's upgrade note:**
    - `lib/page-registry.js` now reads the logger, `verbose` and the Handlebars environment from `site`, as captured at construction. A site that reassigned `kiss.logger`, `kiss.verbose` or `kiss.handlebars` after `new Kiss()` is no longer seen there. No test does this (M: grep of `test/` and `lib/`).
    - Pages that `.scan()` finds, and a replay's re-registrations, no longer pass through the public `page()`.
  - **The coupling numbers landed exactly on § 7:** 63 / 73 / 184.
  - **`coreLines`** was +24 against the re-derived +15 (range −5 to +35): 35,921.
  - **Stale mentions for work order 9, outside this order's scope:**
    - comments naming `_preparePage` or `_lookupPage` in `lib/build-report.js:373`, `lib/handlebars-helpers.js:231` and `lib/redirects.js:566`;
    - the same in `test/unit/build-report.test.js:15`, `test/unit/handlebars-helpers.test.js:743` and `test/unit/redirects.test.js:23`;
    - the AIKB docs of modules this order did not change that still name moved members: `aikb.md`, `assets.md`, `audit.md`, `build-report.md`, `controller-resolver.md`, `css-purge.md`, `handlebars-helpers.md`, `kiss-page.md`, `llms.md`, `model-resolver.md`, `pipeline.md`, `redirects.md`, `robots.md`, `site-helpers.md`, `testing.md`, `utils.md` and `watcher.md`;
    - outside `lib/`, `test/` and `AIKB/` (M: `git grep`, `planning/` excluded):
      - `CLAUDE.md:152`, the pipeline paragraph (`_promises`, `_stack`);
      - `CLAUDE.md:202`, the Rules line naming `Kiss._promises`. `claudeMdBytes` has 10 bytes of headroom (37,027 against 37,037);
      - `GUIDE.md:2525`;
      - `examples/9-migrated-from-v1/src/pages/smaller-changes.hbs:60`.

      None of these is running code.

### Work order 5: results, latches, the frozen request and the step list

**Objective:** move a build's results and latches into `state.build`, make
`lib/build-finish.js` take parts, and turn the settle sequence into `SETTLE_STEPS`.

- **In scope:** `lib/build-state.js`, `lib/kiss.js`, `lib/build-finish.js`, `lib/rebuild.js` and
  `lib/asset-copy.js` where they read a moved member; tests; `test/unit/build-finish.test.js`;
  `AIKB/build-finish.md`, `AIKB/kiss.md`, `AIKB/build-state.md`; `types/`. **Out of scope:** the
  order of the steps; any step's skip condition, log line or latch behaviour.
- **Assumptions:** M: the order at `lib/kiss.js:1718-1747`. M: three `currentRun()` reads in
  `build-finish.js`.
- **Steps:**
  1. Add to `build`: `finishedAt`, `report`, `pipelineResults`, `paths`, `redirectsFormats`,
     `redirectsFiles`, `redirectsUnset`, `results`, `runs`; to `render`: `bannerTexts`,
     `imageIndex`; to `assets`: `imageOutputs`. Extend `freshBuild()`. Move the members by the
     table. `verify: V-gone` for every `_…Run`, `_…Result`, `_…Path`, `_links`, `_audit`,
     `_report`, `_aikbVerdict`, `_finishedAt`, `_pipelineResults`, `_redirectsFormats`,
     `_redirectsFiles`, `_redirectsUnset`, `_bannerTexts`, `_imageIndex`, `_imageOutputs`.
  2. `lib/build-finish.js`: every function takes `state` as a `Pick` and calls its siblings
     directly. `runLinkCheck` computes `failedPages` itself (the three lines at
     `lib/kiss.js:1403-1405`). The three `currentRun()` reads become `state.site.run`; delete
     the import. `reportInputs` returns the parameter type of `buildReport`. Delete the
     forwarders at `lib/kiss.js:1384-1451`.
     `verify: grep -c "kiss\._\|currentRun\|{any}" lib/build-finish.js` prints 0.
  3. Export `SETTLE_STEPS` from `build-finish.js` as in § 3, and replace
     `lib/kiss.js:1718-1747` with the walk in § 3, keeping the comments beside each step's entry.
     `verify:` a new test in `test/unit/build-finish.test.js` asserts the ten names in order.
  4. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** a step would need the `watch` or `registry` part and § 3 does not say so;
  two steps would have to change places for a test to pass.
- **Single test:** `npx vitest run test/unit/build-finish.test.js`
- **Corrected 2026-11-30, after the implementation (not committed; the implementer's measurements):**
  - **Three members moved early, renames only.** `encodeImages` reads `_defaultAssetCopy` and `_copySources` (work order 6's), and the `links` and `audit` steps read `_rebuildInFlight` for `quiet` (work order 7's). Taking `state`, `build-finish.js` could reach them only as `state.site.api._x`, which § 1 rules out and the typecheck refuses (a `@private` member). So `_defaultAssetCopy` became `assets.defaultCopy`, `_copySources` `assets.copySources`, and `_rebuildInFlight` `watch.inFlight`. `WatchPart` opens with `inFlight` alone, as `RenderPart` opened with `graph`. Every reach was renamed one for one, in `lib/kiss.js`, `rebuild.js`, `asset-copy.js` and the tests (`rebuild.test.js`'s fakes bind a `watch` part). Work orders 6 and 7 lose those three names from their lists.
  - **The `links` and `audit` entries wrap their function:** `run: (state) => { runLinkCheck(state, { quiet: Boolean(state.watch.inFlight) }) }`, with the same shape for `runAudit`. The block body makes `run` return `Promise<unknown>|void`, which is what the walk's `r.then` check needs without a cast. Each wrapper's parameter is typed as a `Pick` that includes `watch`. The replay's post-sweep re-run in `rebuild.js` is not quiet, so it calls `runLinkCheck(stateOf(kiss))` and `runAudit(stateOf(kiss))` directly, never the step entries.
  - **The § 3 Reads column: the typecheck corrected no row beyond what § 3's own preamble says.** Every row also takes `failures`, and rows 9 and 10 take `watch`, through the wrapper. The table is left as it is.
  - **One type error:** `findRedirectChanges`'s local `dropped` was typed with `reason: string`. It was corrected to `BuildRedirects['dropped']` under § 7's rule.
  - **A behaviour shift a site can see, which § 2 intends.** The report file, the knowledge-base record and the image sweep are read from `site.run`, which is frozen at construction. A `KISS_REPORT` set in the environment after `new Kiss()` is no longer seen (M: the test below failed until it was moved). The same holds for `KISS_AIKB` and `KISS_IMAGES` (I: the same read moved, but no test sets either one late). No doc in `GUIDE.md`, `README.md`, `llms.txt`, `examples/`, `plugins/`, `src/`, `lib/` or `bin/` tells a script to set any of the three (M: `git grep "process.env.KISS_(REPORT|AIKB|IMAGES)"` found none). One test did that: `watch.test.js` "protects a build report written into the output folder" stubbed `KISS_REPORT` in a setup callback after construction. It now stubs the variable before `new Kiss()`, and its assertions are unchanged. The session should rule on this as a § 9 stop ("a test fails for a reason the steps do not predict"). § 2 predicts the shift, but the steps do not name the test.
  - **A second shift, the same kind as work order 4's:** `build-finish.js` reads `config` and `logger` from `site`, as captured at construction.
  - **Two assertions changed form, because their spy lost its target. Both keep their meaning, and the session should rule on them:**
    - `asset-copy.test.js` "records a stylesheet…": `kiss._refreshReport` was a `vi.fn()` on the fake instance. `refreshReport` is now `vi.mock`ed from `build-finish.js`, cleared in each `instance()`, and asserted `toHaveBeenCalledWith(stateOf(kiss))`.
    - `build-finish.test.js` "does nothing before a build has settled": the check that `_reportInputs` was not called became a state with only a `build` part. The test asserts that `refreshReport(state)` does not throw and that the report stays `null`. Without the guard, `reportInputs` throws on that state (M: a probe printed `state.build.stack is not iterable`), so the test still discriminates.
  - **`asset-copy.js` imports `refreshReport` from `build-finish.js`, and `rebuild.js` imports `runLinkCheck`, `runAudit` and `refreshReport` from it.** There is no cycle (M: `import('./lib/kiss.js')` exits 0).
  - **The reset list in `rebuild.js` was renamed in place, one line for one line,** and nothing was added: `finishedAt` and `results.aikb` are still not reset. `render.imageIndex` is created in `createBuildState`, outside `freshBuild()`, and reset by its own `reset()`. `assets.imageOutputs` is not in the list, as before.
  - **Coupling:** 23 / 69 / 165 (M: `node scripts/budgets.mjs --check`), against § 7's 26 / 69 / 181. They are lower by the three early moves.
  - **`coreLines`** is 35,869: −52 against the re-derived −16 (range −35 to +10), so below the range. Why is inferred, not measured. The forwarder span went as planned, and the 37 private field declarations with their comments left `lib/kiss.js`, where the table's adds did not count them. Their comments moved onto single long `@property` lines, which Prettier does not wrap.
  - **`site.directory` (§ 1) was not created.** `assets.defaultCopy.directory` carries the value, as `_defaultAssetCopy.directory` did. Work order 6 owns the split.
  - **For work order 6:** the header comment of `lib/asset-copy.js` still says a call to another method goes through `kiss._x()`, but `refreshReport` is now called directly.
  - **`build-finish.js` is a rename and nothing more (M).** `git show HEAD:lib/build-finish.js` was put through the rename map and Prettier, then diffed against the new file. The only code lines left over are the dropped imports, the `failedPages` block, the `runLinkCheck` signature and `SETTLE_STEPS`. Every log string is unchanged.
  - **Stale mentions for work order 9, outside this order's scope:**
    - comments in `lib/build-report.js` (`:285`, `:624`), `lib/redirects.js:704` and `lib/page-registry.js:318`, and the two in `types/build-report.d.ts`;
    - the AIKB docs `aikb.md`, `audit.md`, `build-report.md`, `cache-headers.md`, `css-purge.md`, `feed.md`, `image-encode.md`, `integrity.md`, `redirects.md`, `robots.md` and `security-headers.md`, which name the deleted forwarders or the moved fields.

### Work order 6: assets and render

**Objective:** move the asset bookkeeping and the render readiness, and make
`lib/asset-copy.js` take parts.

- **In scope:** `lib/build-state.js`, `lib/kiss.js`, `lib/asset-copy.js`, `lib/site-helpers.js`,
  `lib/rebuild.js` where it reads a moved member; tests; the matching `AIKB/` docs; `types/`.
  **Out of scope:** `lib/assets.js`, `lib/pipeline.js`.
- **Assumptions:** M: `asset-copy.js` reaches 14 distinct members. I: `site-helpers.js`
  importing `refreshReport` from `build-finish.js` makes no import cycle (M: `build-finish.js`
  does not import `site-helpers.js`).
- **Steps:**
  1. Move `_pipeline`, `_defaultAssetCopy`, `_copySources`, `_sassFailures`, `_assetCopies`,
     `_restorableAssets`, `_partialNames`, `_transformFailures`, `_siteHelpers`,
     `_builtinHelperNames`, `_helpersReady`, `_transformsReady`. `verify: V-gone` for those.
  2. `copyAssetFolder(state, …)` takes its `Pick`. Move `_queuePipeline` and `_pipelineEnv` to
     `asset-copy.js` as `queuePipeline(state)`, bodies unchanged. Move `_loadHelpers` to
     `site-helpers.js` as `reloadSiteHelpers(state, fresh)`, body unchanged, passing
     `state.site.api` as `kiss`. `_setupTransforms` becomes a module-level function in
     `lib/kiss.js`. `verify: grep -c "kiss\._\|{any}" lib/asset-copy.js` prints 0.
  3. Tests by the tables. `verify: npx vitest run test/unit/asset-copy.test.js test/unit/site-helpers.test.js test/integration/pipeline.test.js test/integration/pipeline-outputs.test.js test/integration/asset-hashing.test.js` passes.
  4. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** importing `lib/kiss.js` fails, or a test fails, on an import cycle.
- **Single test:** `npx vitest run test/unit/asset-copy.test.js`
- **Corrected 2026-11-30, after the implementation (not committed; the implementer's measurements):**
  - **Step 1 moved ten members, not twelve.** Work order 5 had already moved `_defaultAssetCopy` and `_copySources` (M: `grep` found no reach of either). The ten went by the § 1 table: `_pipeline`, `_sassFailures`, `_assetCopies` and `_restorableAssets` to `assets.pipeline`, `.sassFailures`, `.copies` and `.restorable`; the other six to `render`, under the same names without the `_`. All ten are created in `createBuildState`, outside `freshBuild()`. `render.transformFailures` must stay one `Map` for the life of the instance, because every registered partial holds it. No stop fired.
  - **The four moved bodies are unchanged (M).** Each old span was taken from `git show HEAD:lib/kiss.js`, put through the rename map with `sed` to stdout, stripped of its `const state = stateOf(this)` line and given the new head. It was then formatted with Prettier and diffed against the new function, also formatted. All four diffs were empty: `queuePipeline`, `pipelineEnv`, `reloadSiteHelpers` and `runTransformSetups`.
  - **No line of `rebuild.js`'s reset list was renamed.** None of the ten is in it (M: the reach grep, which finds `rebuild.js` touching them only in the replay's pipeline branch, the re-check loop, the sweep and the two readiness sites). The order reads them elsewhere in `rebuild.js`: the replay's pipeline branch, the re-check loop over `assets.sassFailures` and `assets.copies`, the sweep's `assets.restorable`, `rebuildEntries`' readiness await, and the helpers watcher.
  - **`_pipelineEnv` became `pipelineEnv(state)`, a module function in `asset-copy.js` that is not exported.** `queuePipeline` is its one caller. It still runs inside the queued run, so `writeRoot` is read per run. `queuePipeline(state)` is exported, with the same `Pick` as `copyAssetFolder`, because `kiss.js` and `rebuild.js` both call it.
  - **`_setupTransforms` is `runTransformSetups(state)`.** The name `setupTransforms` is already the import from `lib/partials.js` that the function calls. Its `Pick` uses an inline `import('./build-state.js').BuildState`, because a typedef in `lib/kiss.js` would ship in `types/kiss.d.ts`.
  - **`reloadSiteHelpers` takes `Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>`.** It needs `render` for itself and the rest for `refreshReport`'s `Pick`. `site-helpers.js` now imports `carry` and `refreshReport`. There is no cycle: `import('./lib/kiss.js')` exits 0, and nothing that `build-finish.js` imports imports `site-helpers.js` (M: `grep`).
  - **`_copyAssets` stays.** It is work order 7's (the re-derived table gives it 4 lines there), and `rebuild.js` still calls it twice. It now passes `stateOf(this)`.
  - **`site.directory` (§ 1) was still not created.** `assets.defaultCopy.directory` carries the value, and the typecheck did not force a split.
  - **One assertion changed form, and its meaning holds.** In `asset-copy.test.js` the fake instance and its `bindState` went. The test now builds a fake state with `site`, `staging`, `failures`, `assets` and `build`. `toHaveBeenCalledWith(stateOf(kiss))` became `toHaveBeenCalledWith(state)`, which is the same object the function was given. Every other test change is a rename by the table: `pipeline.test.js` (2 reads, plus the `stateOf` import), `watch-failure-lifecycle.test.js` (5 reads, 2 comments), `watch.test.js` (1 write of `render.helpersReady`) and `build-state.test.js`'s initial-state `toEqual`.
  - **A behaviour shift of the same kind as work orders 4 and 5:** the asset copy, the pipeline run, the helpers load and the transform setups read `config`, `logger` and the Handlebars environment from `site`, as captured at construction. They no longer read the instance's live properties. The registrar still receives the instance (`site.api`). The pipeline's environment, its order and its log lines are unchanged.
  - **Coupling:** 16 / 68 / 153 (M: `node scripts/budgets.mjs --check`, exit 0), down from 23 / 69 / 165.
  - **`coreLines`** is 35,827: −42 against the re-derived +19 (range +5 to +30), so below the range. The reason is inferred, not measured. The re-derived table counted adds and nothing removed. But the ten field declarations left `lib/kiss.js` as 68 lines with their comments and JSDoc (M: `git diff HEAD -U0 -- lib/kiss.js` shows the two deleted hunks, `-356,63` and `-436,5`), and those comments arrived as ten single `@property` lines. `asset-copy.js` also lost the `stateOf(kiss)` wrapping when it moved to `state.`.
  - **Stale mentions for work order 9, outside this order's scope:**
    - `AIKB/partials.md` (`:26`, `:45`, `:82`: `_transformFailures`, `_transformsReady`, `_partialNames`, `Kiss._setupTransforms`);
    - `AIKB/pipeline.md:27` (`_assetQueue`, `Kiss._queuePipeline()`);
    - `test/unit/types.test.js:101`, a comment telling the history of `_loadHelpers` displacing a JSDoc block. It is history, so it may stay.
  - **For work order 7, which deletes these members:** the moved bodies kept their comments, so `asset-copy.js` names `_settle()` and `Kiss._copyAssets`, and `site-helpers.js` names `_replay()` and `_rebuild`. Boundary check (b) in § 6 may match `Kiss._copyAssets`.
  - **New text, not moved.** `assets.restorable`'s `@property` is new, because the field had no comment. `render.helpersReady`'s adds "awaited by `generate()`. Never rejects". The comments on `helpersReady` and `pipeline` lose their sentence about where `@private` sits, because neither field has a `@private` now.
  - **For the session to rule on:** the name `runTransformSetups`, and `pipelineEnv` left unexported. The plan names neither.

### Work order 7: the watch session, the reset, and no private member left

**Objective:** make `lib/rebuild.js` take parts, replace the replay's reset list with
`resetBuild`, and remove the last private members of `Kiss`.

- **In scope:** `lib/build-state.js`, `lib/kiss.js`, `lib/rebuild.js`;
  `test/integration/watch.test.js`, `watch-failure-lifecycle.test.js`,
  `replay-equivalence.test.js`, `images.test.js`, `lifecycle.test.js`, `test/unit/rebuild.test.js`,
  `test/unit/boundary.test.js` (new), `test/helpers/state.js`;
  `AIKB/rebuild.md`, `AIKB/kiss.md`, `AIKB/build-state.md`; `types/`.
  **Out of scope:** what `handleChange` decides; the Known knowns in `AIKB/rebuild.md`.
- **Assumptions:** M: the reset list at `lib/rebuild.js:64-129`. M: 169 test reaches remain,
  71 of them `_watcher`. I: `freshBuild()` holds exactly the fields that list resets, plus
  `finishedAt` and `results.aikb` (§ 1).
- **Steps:**
  1. Add the `watch` part. Move `_watcher`, `_devServer`, `_rebuildInFlight`, `_pendingReplay`,
     `_pendingTargets`, `_pendingAssets`, `_unswept`. `verify: V-gone` for those.
  2. `lib/rebuild.js`: every function takes `state` as a `Pick` and calls its siblings directly.
     A replay's public calls go through `state.site.api` (`copyAssets`, `registerPartials`,
     `scan`, `generate`, `sitemap`, `llms`, `feed`, `robots`, `complete`); the replayed
     registrations through `registerPage(state, { ...options }, directory)`. In
     `replaySession`, leave lines 24-63 as they are (the wait, `previous`, `restore` and the
     `removePrevious` function at 50-63: do not copy or move it). Replace lines 64-129, the
     assignments from `kiss._stack = []` to `kiss._pipelineResults = []`, with three statements:
     `resetBuild(state)`; the `failures.list` filter to the carried ones; and
     `failures.reported = false`. `resetBuild` also calls
     `render.graph.clear()`, `render.imageIndex.reset()` and `assets.outputs.beginPages()`.
     Every exported function gets a JSDoc block with its `Pick` (the file has no `@param`
     today). Delete the forwarders at `lib/kiss.js:2145-2175`.
     `verify: grep -c "kiss\._\|{any}" lib/rebuild.js` prints 0, and
     `grep -c "function removePrevious\|const removePrevious" lib/rebuild.js` prints 1.
  3. Add to `test/unit/build-state.test.js`: after `resetBuild` on a state whose every `build`
     field was changed, `state.build` equals `freshBuild()` on every key but `startedAt` (a
     clock reading), `state.build` is the same object as before, and `failures`, `lifecycle`,
     `registry.seq` and `staging` are untouched. `verify:` it passes.
  4. `lib/kiss.js`: `_start`, `_settle`, `_generatePending`, `_runCallback`,
     `_writeMissingCopies`, `_setupFolders`, `_copyAssets` become module-level functions over
     the state. The eleven public methods of work order 1 step 2 each begin `start(state)`,
     `page` among them, and the constructor's microtask is the twelfth call.
     `verify: grep -cE "^\s+_[a-zA-Z]+\(|this\._" lib/kiss.js` prints 0, and
     `grep -c "start(state)" lib/kiss.js` prints 13 (twelve calls and the definition). The
     mid-branch idiom ends here: `grep -rln "stateOf(\|bindState(" lib` prints `lib/kiss.js`
     and `lib/build-state.js` only.
  5. Tests by § 6. `test/helpers/state.js` gains `watcherReady(kiss)` and
     `rebuildSettled(kiss)`, used for the 65 `._watcher.ready` reads and the drain loops.
     Write `test/unit/boundary.test.js` as § 6 specifies.
     `verify: npx vitest run test/unit/boundary.test.js test/unit/rebuild.test.js test/integration/watch.test.js test/integration/watch-failure-lifecycle.test.js test/integration/replay-equivalence.test.js` passes.
  6. `verify: node scripts/budgets.mjs` prints `privateReach` 0 and `testPrivateReach` 0;
     `npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** a watch test needs a real wait changed (a timeout, a `sleep`); a
  watch-only misbehaviour appears that a restart clears (CLAUDE.md § Rules: that call is the
  operator's, before investigating).
- **Single test:** `npx vitest run test/unit/rebuild.test.js test/unit/boundary.test.js`
- **Corrected 2026-11-30, after the implementation (not committed; the implementer's measurements):**
  - **The reset span became three statements, and nothing was added or dropped.** The span (`git show HEAD:lib/rebuild.js`, lines 72-137) made 34 `build` assignments (M: `grep -c`) and three method calls (`assets.outputs.beginPages()`, `render.graph.clear()`, `render.imageIndex.reset()`). Every assignment's field is a `freshBuild()` key, and `resetBuild` makes the three calls. `freshBuild()` also resets `finishedAt` and `results.aikb`, which the span did not, as § 1 accepts. The failure filter and `failures.reported = false` stay in `replaySession`. The order changed only among independent calls: `imageIndex.reset()` now runs before the failure filter, not after it.
  - **`Object.assign` replaces the nested `paths`, `results` and `runs` objects, where the span wrote into them.** A grep of `lib/` and `test/` for a local, a destructure or a spread of `state.build`, `.paths`, `.results` or `.runs` found none. The only locals that hold a `build` array are `const pages = state.build.stack` and similar lines in `build-finish.js` and `page-registry.js`. The span replaced those arrays too, so their behaviour is unchanged.
  - **The two `kiss._copyAssets(…, true)` calls are now `copyAssetFolder(state, sourceDir, targetDir, true)`.** The sweep's restoration loop passed `(copy.sourceDir, copy.targetDir, true)`. The queue's asset batch passed `(assets.defaultCopy.sourceDir, assets.defaultCopy.targetDir, true)`. Neither passed a directory, and `_copyAssets` forwarded `undefined` for it, as the direct call does.
  - **`_copyAssets` is gone, not moved.** Its only body was `copyAssetFolder(stateOf(this), …)`. `start()` and the public `copyAssets()` call `copyAssetFolder` directly.
  - **`start()` reaches `close()` and `watch()` through `state.site.api`.** § 1 lists three uses of `site.api` and these are neither. They moved one for one from `this.close()` and `this.watch(…)`. The session should rule on it. `runCallback` calls the callback with `state.site.api` as `this`, which § 1 names.
  - **The replay's public calls go through `state.site.api`, and `handleChange`'s `registerPartials()` does too.**
  - **Five of `rebuild.js`'s ten exports take the whole `BuildState`, not a `Pick`:** `requestReplay`, `requestRebuild`, `runRebuildQueue`, `handleChange` and `startWatching`. Each reaches `runRebuildQueue`, which reads `lifecycle` and calls `replaySession`, so the union of their parts is all nine. § 6 (c) allows the whole type. `replaySession` takes a `Pick` of the eight parts other than `lifecycle`, and `tsc` accepts it.
  - **`handleChange` destructures `{ config, logger }` from `state.site`.** This is a new local, and both are fixed at configure. `start()` and `setupFolders()` do the same.
  - **`RegistryPart.requests` callbacks were typed `Function`.** Calling the public `sitemap`, `llms`, `feed` and `robots` through `site.api` gave four TS2345 errors. Each callback is now typed with its public signature, under § 7's rule.
  - **`runCallback`'s `arg` is `{unknown}`, not `{any}`,** so `anyAnnotations` stays at 68.
  - **Assertions that changed form; each keeps its meaning:**
    - **`watch.test.js`, five `vi.spyOn(kiss, '_reload')`:** these instances are not in dev mode. `spyReload()` sets `watch.devServer` to `{ refresh: vi.fn(), close }` after the first build, and the same call assertions are made on `refresh`. This follows § 6. A side effect: with a server set, a later `complete()` no longer calls `released()`. That touches only the run state's live set, and `close()` in `afterEach` still runs.
    - **`watch.test.js`, three `vi.spyOn(kiss, '_rebuild')`:** `spyRender()` spies on each stack entry's `page.generate` after the first build. "Not called" became zero renders. `toHaveBeenCalledTimes(1)` became one render per stack entry, plus a check that the stack is not empty.
    - **`watch.test.js` "scopes a page edit when src and pages are spelt differently":** the two replaced methods became `lifecycle.closing = true` and a read of the pending slot. `[['scoped', 1]]` became `pendingReplay` false and `pendingTargets` equal to the one stack entry.
    - **`replay-equivalence.test.js`:** the wrapped `_replay` counter became a check of `build.stack`'s identity before and after each step. `resetBuild` is the only writer of `build.stack` (M: grep). "0 replays" is now "same array", and "≥ 1 replay" is now "replaced".
    - **`unit/rebuild.test.js`:** the fake instances became fake states.
      - The queue's `toBe('queued')`, which checked a stub's return, is now `toBe(inFlight)`: a run already in flight is what `runRebuildQueue` hands back.
      - `handleChange`'s `toHaveBeenCalledTimes(2)` became two calls, with `pendingReplay` reset between them and asserted after each. `toHaveBeenCalledTimes(1)` became `pendingReplay` true, which cannot count past one.
      - **Weakened, then restored by the session:** "`_requestRebuild` not called", next to a replay, became `pendingTargets.size === 0`. `requestReplay` clears that set itself, so it could not see a scoped request made before the replay. The committed test records every `pendingTargets.add` instead, and fails on a planted `requestRebuild` before the replay. It still cannot see a scoped request made after the replay is pending, which `requestRebuild` drops by design.
      - **After Codex (`f51b51b`), the session:** an idle-queue case was added, because every queue case held a run in flight, and returning `inFlight` without starting a run passed them all (it now fails). `boundary.test.js` (c) takes only the block comment directly above a function, and only a `/**` one: it had borrowed an earlier function's JSDoc across a plain `/* */`. And `finishBuild`'s `results.aikb = await …` is split into an await and then an assignment. `a.b = await x` fixes `a` before the await, and `resetBuild` now replaces `results`. Codex reproduced the lost verdict in a probe; reachability under `.watch()` is inferred.
  - **No wait changed.** No timeout and no `sleep` changed. `watcherReady(kiss)` is `kiss._watcher.ready` read at the call. `rebuildSettled(kiss)` is the same `while (watch.inFlight) await watch.inFlight` loop. It replaced that loop in `asset-hashing.test.js` and `images.test.js`. `watch.test.js` and `watch-failure-lifecycle.test.js` keep their own local loops of the same shape.
  - **Test files outside the named scope, by rename only.** For `testPrivateReach` 0 these needed the rename: `asset-hashing`, `feed`, `generate-false`, `link-helper`, `llms`, `markdown-copies`, `pipeline-outputs`, `pipeline` and `redirects` (`last()._replay()`, a receiver the budget's regex does not count). `partial-transforms.test.js` called `rebuildEntries(kiss, …)` directly and failed on the new signature until it passed `stateOf(kiss)`. `test/unit/build-state.test.js` gained the `watch` fields and the `resetBuild` test. `test/helpers/state.js` no longer re-exports `bindState`, because no test imports it from there.
  - **Comments outside the named scope, rewritten because they name a removed member:** `lib/build-finish.js:924` (`_replay()`), `lib/watcher.js:184` (`_handleChange`), and the three in `asset-copy.js` and the two in `site-helpers.js` that the session listed. Those four modules changed, so their docs were brought level for this order's names only: `AIKB/asset-copy.md`, `site-helpers.md`, `build-finish.md` and `watcher.md`.
  - **What `boundary.test.js` does not cover:** an exported arrow function (`export const f = (state) => …`) and an optional-chained reach (`x?._y`). Neither exists in the seven satellites today (M: grep).
  - **`boundary.test.js` (d) reads a parameter list's top-level names.** `loadSiteHelpers`' destructured `{ kiss, … }` option is the registrar's argument (§ 1), so it is not counted as a parameter named `kiss`. A scratch probe confirmed that (c) and (d) fail on a removed `@param` and on a planted `kiss` parameter. At `HEAD` the class has 21 `_` members and `rebuild.js` has 39 `._` reaches and 10 `kiss` exports, so (a), (b) and (d) would fail there (M: `git show HEAD:… | grep -c`). `red-first.mjs` was not run, because it makes a git worktree and this order ran no state-changing git command.
  - **Coupling:** 0 / 68 / 0 (M: `node scripts/budgets.mjs --check`, exit 0). That is D2's 0 / 70 / 0.
  - **`coreLines`** is 35,790: −37 against the re-derived −76 (range −95 to −50), so above the range. M by `git diff --numstat -- lib`: `build-state.js` +30, `kiss.js` −49, `rebuild.js` −18. The table's +12 for `rebuild.js`'s `@param` blocks came in at +48 JSDoc lines. `kiss.js`'s six new module functions brought +31 JSDoc lines, against the eight one-line `@private` markers they replaced.
  - **Behaviour a site could see, of the same kind as work orders 4 to 6:** the start, the folder setup, the settle, the callbacks and the whole watch session read `config` and `logger` from `site`, as captured at construction, where they read the instance's live `kiss.config` and `kiss.logger`. A site that reassigned either after `new Kiss()` is no longer seen there. Mutating the logger object still is.
  - **The suite:** three full runs before `npm run types` failed only on the four stale `types/` files and on `partial-transforms.test.js` (the direct caller above). Neither was a flake. After both were fixed: three full runs, each 5,335 passed and 10 skipped, and no flake. One more full run after the last change (`replaySession`'s `Pick`): the same.
  - **Stale mentions for work order 9, outside this order's scope:**
    - the AIKB docs `assets.md`, `config.md`, `dependency-graph.md`, `handlebars-helpers.md`, `kiss-page.md`, `page-registry.md`, `partials.md`, `robots.md`, `run-preload.md`, `run-state.md`, `staging.md` and `testing.md` still name a member removed here (M: `git grep`);
    - `scripts/bench.mjs:712` names `Kiss._reload` in a comment.

### Work order 8: one pass over each written page

**Objective:** one function describes a written page for the link scan, the audit, the packager
and the integrity check.

- **In scope:** `lib/kiss-page.js`, `lib/packages.js`, `lib/integrity.js`, `lib/build-finish.js`
  (the `packages` and `integrity` steps); `test/unit/kiss-page.test.js`,
  `test/unit/packages.test.js`, `test/unit/integrity.test.js`; `AIKB/kiss-page.md`,
  `AIKB/packages.md`, `AIKB/integrity.md`, `AIKB/build-finish.md`. **Out of scope:**
  `lib/links.js`, `lib/audit.js`, any extraction rule.
- **Assumptions:** M: the six readers in § 5. I: `html.toWellFormed()` equals the string read
  back from disk.
- **Steps:**
  1. `lib/kiss-page.js`: add `describeOutput` (§ 5) and two fields, `references` and
     `integrity`, each with the null rule § 5 gives it (they are **not** simply `null` when
     `hash` is). Call it at lines 336-337 and 450-453, and clear the two new fields at 350-353.
     `verify:` a new unit test: an `.html` page with `package: 'a'` has `references`; one
     without a package has `null`; a `package: 'a'` page with `ext: 'json'` has `null`; a dev
     page has `integrity` `null`; after `replaceInOutput` all four facts describe the new
     bytes; and for a page whose output holds a lone surrogate, `references` and `integrity`
     equal what the two extractors return for the file read back with `fs.readFile(…, 'utf8')`.
  2. `writePackages` takes `references`, a `Map` from a member's build-relative path to its
     parked value, in its context; `referencesOf` returns from it before it reads a file.
     `writeLearningPackages` builds the map from the stack.
     `verify: npx vitest run test/unit/packages.test.js test/integration/packages.test.js` passes.
  3. Build `examples/13-course-packages` from the base and from the branch in two scratch copies
     outside the repository. `verify:` `diff -rq` of the two `public` folders prints nothing.
  4. (D4) `lib/integrity.js`: export `extractIntegrity(html)`, returning the `{ ref, integrity }`
     pairs of lines 124-131; `checkIntegrity` takes `pages: { buildTo, refs }[]`.
     `verify: npx vitest run test/unit/integrity.test.js` passes.
  5. (D4) `checkPageIntegrity` passes `entry.page.integrity` and no longer reads a page from
     disk; its filter on `hash` and `.html` stays.
     `verify: grep -c "readFileSync(entry.page.outputPath" lib/build-finish.js` prints 0.
  6. `verify: npx vitest run` passes in full; V-types; V-budget; V-guard.
- **Stop and ask:** step 3 prints any difference.
- **Single test:** `npx vitest run test/unit/kiss-page.test.js test/unit/packages.test.js test/unit/integrity.test.js`
- **Corrected 2026-11-30, after the implementation (not committed; the implementer's measurements):**
  - **Not `html.toWellFormed()`.** `tsconfig.check.json` targets `ES2022` with no `lib`, and `@types/node` does not declare it: a probe under the same options gave TS2550. § 7 forbids a cast and the tsconfig is out of scope, so `references` and `integrity` are taken from `Buffer.from(html, 'utf8').toString('utf8')`, the round trip itself, which makes § 5's inferred equality unnecessary. A scratch probe of `describeOutput` against `fs.readFile(…, 'utf8')` of the written file gave the same `references` and `integrity` for a BOM, CRLF, a lone high and a lone low surrogate, a surrogate pair and a NUL (M); for the two lone surrogates the rendered string would have differed.
  - **The null rules, as built.** `describeOutput(html, outputPath, { packaged, integrity })` is a module export. Both are `null` unless the output path ends `.html`/`.htm` (`/\.html?$/i`, the check's and the packager's own test). `references` needs `packaged` (`typeof options.package === 'string'`), `integrity` needs `integrity` (`!this._dev`). The "`null` when `hash` is" half is the clear at the top of `generate()`, where both are cleared beside `links` and `audit`. `KissPage._wants()` gives both write sites the same flags. `replaceInOutput` runs the same call over the bytes it wrote.
  - **The map key.** `writeLearningPackages` keys each parked value by `path.posix.relative` of the posix-spelled resolved write root and output path, the form `writePackages`' `relOf` uses, and stores no `null`. A planted log in a scratch copy of the branch showed all three member pages of example 13 taken from the map.
  - **Step 3:** `diff -rq` of the two `public` folders printed nothing (exit 0), the four zips included; the two build logs differ only in their timing lines. Each copy resolved `kiss-ssg` to its own `lib/kiss.js` (M: `import.meta.resolve`).
  - **One assertion changed form:** `integrity.test.js`'s `run` passes `refs: extractIntegrity(html)` where it passed `html`; each expectation is unchanged.
  - **`coreLines`** is 35,893: +100 against the re-derived +50 (range +35 to +70), so above the range (M: `git diff --numstat -- lib`: `kiss-page.js` +61, `integrity.js` +18, `build-finish.js` +12, `packages.js` +9). The reason is inferred: the two field comments and `describeOutput`'s JSDoc restate the null rules (about 25 lines), and `extractIntegrity` brought its own JSDoc and loop while `checkIntegrity` kept a loop of its own.
  - **Where a parked fact could differ from the old read (I, not measured):** a page file that something other than `generate()` or `replaceInOutput()` rewrites before the settle (a `generate()` callback, a pipeline step writing into the build folder); and a page file deleted before the settle, where `readFileSync` threw and the check now passes (the packager still reads each member's bytes for the zip, so it still fails there).

### Work order 9: the close-out checks

**Objective:** prove the targets, the bench and the report, and bring the documents level.

- **In scope:** `AIKB/*.md`, `CLAUDE.md` ("Pipeline in one paragraph" only), comments in
  `lib/`, `GUIDE.md` (one sentence, under D12; an Amendment to the session's scope, which the
  session records before this step). **Out of scope:** behaviour.
- **Steps:**
  1. `verify: node scripts/budgets.mjs --check` exits 0 and prints `privateReach` 0,
     `testPrivateReach` 0, `anyAnnotations` 70 or fewer, `coreLines` 35,703 or fewer,
     `claudeMdBytes` 37,037 or fewer. _Amended 2026-11-30: `coreLines` 37,000 or fewer (see
     "Amended 2026-11-30" at the end)._
  2. `verify: grep -rn "kiss\._[A-Za-z]" lib AIKB` prints nothing outside quoted history.
  3. Rewrite "Pipeline in one paragraph" around § 3's stage names, no longer than it is.
     `verify:` V-budget.
  4. `node scripts/bench.mjs --pages=4000 --scenario=scan --json=<temp file>`, then
     `node scripts/budgets.mjs --bench <temp file>`, without `--check`: the gate fails at 2.6,
     which is inside the roadmap's 10%. `verify:` the `msPerPage` row reads 2.7 or less.
  5. On two fleet sites the session names, capture `kiss-ssg check` JSON from the base and the
     branch (the recipe in the fleet memory). Compare the **whole** reports, deeply, after
     normalising only: `duration`, `pipeline[].duration`, and the scratch folder each run was
     made in (replace each run's own root with one token). `diffReports` is not the check: it
     compares page hashes and nothing else (M: `lib/check.js:617-640`), so a change in
     `failures`, `links`, `audit`, `redirects` or a pipeline step's `ok` passes it. Run it as
     well, as a second reading. `verify:` the two normalised reports are deep-equal, and every
     key that was normalised is listed in the handback.
  6. (D12) In `GUIDE.md`, rewrite the sentence at line 2525 that says code reading `_stack`
     "works today by accident": from 2.19 the instance has no `_` members, and such code reads
     `undefined`; `kiss.report().pages` is the supported list. Hand the session one line for the
     2.19.0 `### Upgrading` note saying the same. `verify: grep -c "works today by accident" GUIDE.md`
     prints 0, and `node docs` exits 0.
  7. _Added 2026-11-30 (the operator, at the pulse):_ `GUIDE.md:1753` and `:2239` say the default
     asset copy runs "at construction". Since work order 1 it runs at the first call on the
     instance, or when the tick ends: rewrite the two sentences to say so. And the comment in
     `lib/kiss.js`'s folder preparation (the one ending "a pipeline step's KISS_BUILD) sees this
     path") drops its `KISS_BUILD` clause: `_pipelineEnv` sets `KISS_BUILD` to `writeRoot()`, the
     staging folder while one is active, on purpose. `verify: grep -c "at construction" GUIDE.md`
     is two less than before, and `node docs` exits 0.
  8. _Added 2026-11-30 (the operator, after Codex on work order 8):_ every settle check reads a
     page as kiss wrote it. In `GUIDE.md`, where the integrity check or learning packages are
     described, one sentence: the check and the zip see the page as kiss wrote it, so a page's
     HTML is shaped in its templates, partials, helpers or controller, not by rewriting the file
     in a `generate()` callback. `verify: node docs` exits 0.
  9. _Added 2026-11-30 (the session):_ hand the session the 2.19.0 `### Upgrading` lines owed,
     listed in the session file's Amendments (seven so far), checked against the code as it
     stands.
- **Stop and ask:** any number misses its target. The session takes it to the operator.
- **Single test:** `npx vitest run test/aikb.test.js test/unit/boundary.test.js`
- **Corrected 2026-11-30, after the implementation (steps 2, 3, 6, 7, 8 and 9; not committed; the implementer's measurements):**
  - **Step 2 covered more than its grep.** `grep -rn "kiss\._[A-Za-z]"` misses a bare `_failures` or `_promises` and every `Kiss._x`, so the sweep used `\b_[a-z][A-Za-z]+\b` over `lib`, `AIKB`, `test`, `CLAUDE.md` and `scripts/bench.mjs` and read each hit. 34 AIKB docs, comments in 8 `lib/` files, 7 comment lines in 5 test files and `scripts/bench.mjs:712` (`git diff --name-only` per folder) now name state paths (`build.stack`, `failures.list`, `build.runs.purge`, …) or module functions (`preparePage`, `runAudit(state)`, `writeRoot(state)`, the `SETTLE_STEPS` step names). Left as quoted history: `AIKB/build-state.md:129` (`kiss._stagingDir`, the example of what a site loses), `AIKB/kiss.md:44` and `AIKB/rebuild.md:23` (the old `_page` forwarder), `AIKB/upstream.md:601` and `:610` (the TypeScript 7 observation of 2026-11-16, `private _assetManifest`), and `test/unit/types.test.js:101` (the `_loadHelpers` incident). `KissPage`'s and other classes' privates, cookie names (`_log`, `_closed`) and host files (`_redirects`, `_headers`) were never in scope.
  - **Two doc claims were wrong beyond the names**, fixed in the docs: `replaceInOutput` re-derives all four facts and the hash through `describeOutput`, not only hash, links and audit (`lib/build-finish.js` above `purgeAssets`, `AIKB/css-purge.md`); and `findRedirectChanges`' "nothing to say" test also needs `dropped.length === 0` (`AIKB/redirects.md`).
  - **Step 3:** `claudeMdBytes` 37,027 → 37,025 (`node scripts/budgets.mjs --check`, exit 0), the "Never push an unhandled promise" rule included (now `build.promises`, same length).
  - **Step 6:** `report().pages` carries `view`, `buildTo`, `ok`, `hash`, `id`, `canonical`, `markdown` and `skipped`, no options, and `report()` is `null` until a build settles (`lib/build-report.js`, `lib/kiss.js` `report()`); the sentence says so and keeps `.sitemap()` as the way to enumerate pages. Code that read `this._stack[…]` throws rather than reading `undefined`, because `this._stack` itself is `undefined`.
  - **Step 7:** `grep -c "at construction" GUIDE.md` 2 → 0. Both sentences now say the default copy runs when the build starts, at the first call on the instance or when the tick that made it ends; `data[0]` is still that copy (`test/integration/start.test.js`). The folder-setup comment in `lib/kiss.js` no longer names `KISS_BUILD`.
  - **Step 9:** of the seven upgrade lines, line 2 is false as listed. `state.site` is filled in the constructor (`lib/kiss.js:639-681`), so replacing `config`, `logger`, `verbose` or `handlebars` "before the first call" is not seen either; and the reads are mixed, because `registerPartials()` (`:827-831`), `complete()`'s log lines (`:957`, `:1060`, `:1084`) and `recordOutputFailure` (`:151`) still read `this.config`/`this.logger` live. The line handed back says: mutate them, do not replace them.
  - **Step 8** is one sentence, in the integrity paragraph, linking to Learning packages: a package's file list is taken from the parked `references`, but the zip still reads each member's bytes from disk (`lib/packages.js`), so "the zip sees the page as kiss wrote it" would have been loose.

## 10. Departures from the roadmap

Where the code contradicts the roadmap, the code wins.

1. **"Starting a build is an explicit call the command makes."** The command's preload does
   hold every instance (M: `lib/run-preload.js:77`), but the call that matters must come before
   the script's first registration, inside the script's own synchronous run, to keep `data[0]`
   the default asset copy. So that call is the engine's own, at the first use. Only the
   fallback for a script that calls nothing could be the command's (D1's third choice).
2. **"Construction stops doing I/O."** Under D1 as recommended it stops spawning, copying,
   binding and watching. It still creates and empties the folders, which `GUIDE.md:244`
   documents and three tests encode, and it still reads partials and imports the site's helpers,
   which is the register stage.
3. **"The design absorbs `lib/run-state.js`."** The request is absorbed. The two sets are not:
   they are shared between copies of the package by design (§ 2).
4. **"Named stages in a fixed order."** The integrity check (verify) runs before the packages
   (finalise), because a package must not be written for a build that then fails
   (M: `lib/kiss.js:1734-1743`). The stage is a label; the order is the list's. This is the
   operator's to decide (D10), not only a departure.
5. **"One pass … used by the link scan, the audit and the packager."** The link scan and the
   audit already read the page once, at write. The pass adds the packager's read of its HTML
   member pages and the integrity check, a reader the roadmap did not name. Three reads stay:
   the packager's of stylesheets, non-page HTML and non-HTML members; the CSS purge's of every
   page; and `writeMarkdownCopy`'s of a late copy (§ 5). The three reading rules stay separate
   (D3).
6. **"About 86 private fields."** 91 declarations today (M, § 1).
7. **The budgets' 3.0 targets** are met early for two numbers: `privateReach` 0 (target 0) and
   `testPrivateReach` 0 (target 30 or fewer). `anyAnnotations` reaches 70 against 20: the other
   61 are in modules this phase does not touch (M: `grep -c "{any}" lib/*.js`).

## 11. Claims marked inferred, in one place

1. The fleet's routers are byte-identical under the split start (their first call is in the
   constructor's tick; the fleet check measures it after work order 2).
2. `kiss-ssg dev` and `check` are covered by the suite's command tests, not separately probed.
3. The private-method form of `start` in work order 1 is equivalent to the prototype's.
4. Timing differences of `start` are not visible in any build folder.
5. No script changes directory between `new Kiss()` and its first call in dev.
6. `html.toWellFormed()` equals the string read back from disk (work order 8 tests it).
7. Each work order removes exactly the names § 7 assigns it.
8. Every number in § 7's `coreLines` table but the four marked M, and so D8's +65, −25 and −85.
9. The pass does not slow the bench.
10. No fleet site uses learning packages.
11. A mixed-version process loses only the failure count in the unsettled message.
12. `freshBuild()`'s field list equals the replay's reset list plus two.
13. `AIKB/build-state.md` can take its template headings from `AIKB/staging.md`.
14. The characterisation tests of work order 0 pass on the base (only (c) is measured).
15. `page-registry.js` needs no member still on the instance after work order 4.
16. A report failure's `view` equals the ledger's for pseudo-views such as `<sass: …>`.
17. The Reads column of § 3's step table is complete.
18. `site-helpers.js` importing from `build-finish.js` makes no import cycle.
19. The four satellites other than `staging.js` type without errors a typedef cannot settle.
20. Work order 1's `directory` parameter keeps today's result (it was not in the prototype).
21. `run-dev.test.js` and `check.test.js` exercise the start under each command.
22. Work orders 1 to 5 as one commit would net about −25 lines.
23. The preload making the fallback call (D1's third choice) changes nothing that is built.
24. Both orderings D11 would change (a hand-registered partial, a helper after an `await`).
25. `stagedPath` with a directory returns today's result when the directory has not changed
    (it becomes absolute where it translates; work order 1 step 3 says what to do if a test
    pins the relative form).
26. `rebuild.js` and `build-finish.js` gain about 30 and 20 lines of `@param` blocks.

## Revised 2026-11-29 (after Codex and the critique)

Two independent reviews: Codex (five P2, no P1) and a fresh-context adversarial critique. Each
finding was re-derived from `lib/` before it was accepted. `b70b2db` changed `lib/utils.js`
since the first draft; this document cites no line of that file (M: `grep -n "utils.js"` over
it finds none), and `coreLines` is 35,703 now, which § 0 and § 7 use.

| Finding                                                            | Verdict          | Evidence                                                                                                                                                | What changed                                                                                                                                                                                                            |
| ------------------------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C2, A1: work order 4 deleted `_page`, which held the start guard   | Accepted         | `lib/kiss.js:1490-1503`: `page()` only forwards to `_page`; the microtask runs after the script's synchronous registrations                             | The guard is in the public `page()` from work order 1 (§ 4, WO1 step 2). WO4 step 2 keeps it and re-runs the ordering tests. WO0 (a) covers `.copyAssets()`, `.page()` and `.pages()`. WO7 step 4 counts the call sites |
| C3: the delayed copy's staging translation uses the current cwd    | Accepted         | `lib/kiss.js:990` stores the target as written; `lib/staging.js:148-154` resolves it and joins a relative staging folder                                | § 4's directory hazard rewritten. WO1 step 3 gives `stagedPath` the construction directory, with `lib/staging.js` in scope. WO0 gains (b2), `'atomic'` and `check`, asserting the published folder is untouched         |
| C4: not every settle step skips a failed build                     | Accepted         | `lib/build-finish.js:310-312`, `495-506`, `528-531`, `863-868` have no failure guard; `576`, `613`, `660`, `765`, `958`, `391` have one                 | § 3: the false sentence is gone and a table gives each step's dev, failure and other guards                                                                                                                             |
| C5: work orders 1 to 4 as one commit is +20, not −15               | Accepted         | § 7's own table                                                                                                                                         | D8's alternative is work orders 1 to 5, −25 after the line table was corrected for A2                                                                                                                                   |
| C1: `diffReports` cannot see a changed report                      | Accepted         | `lib/check.js:617-640` compares page hashes by path and nothing else                                                                                    | WO9 step 5 requires a deep comparison of the whole reports, normalising only timings and the scratch root, with `diffReports` as a second reading                                                                       |
| Codex minor: the null rule; `verbose` missing from the map         | Accepted         | `lib/page-registry.js:715` reads `kiss.verbose`                                                                                                         | § 5 states the null rule per field and WO8 step 1 tests it. `site.verbose` is in § 1's map and WO4 step 2                                                                                                               |
| A2: an untyped `state` is `any`, so a rename passes                | Accepted         | `tsconfig.check.json` has `"strict": false`; `grep -c "@param" lib/rebuild.js` prints 0 for ten exports, `build-finish.js` 5 for sixteen                | § 6: `boundary.test.js` gains (c), (d) and (e) and covers `site-helpers.js`. § 7 says both causes and counts the new JSDoc lines (work orders 5 and 7: −45 and −85, sum −85)                                            |
| A3: the reason for departure 1 was wrong; a third D1 choice exists | Accepted in part | `lib/run-preload.js:77`: the preload reaches every live instance. But `lib/kiss.js:249-252` needs the default copy queued before the first registration | § 4 and § 10.1 give the true reason (the moment, not the reach). § 0 adds the third choice: the preload may make the fallback call, never the first-use call. Not recommended; its cost is stated                       |
| A4: readers missing from § 5; non-HTML members; lone surrogates    | Accepted         | `lib/css-purge.js:388-398`, `lib/kiss-page.js:310-311`, `lib/packages.js:396-404`, `537-539`                                                            | § 5 lists six readers and says which keep their read. `references` is for HTML members only. `references` and `integrity` are taken from `html.toWellFormed()`. D4's wording corrected                                  |
| A5: red-first's exit code and base                                 | Accepted         | `scripts/red-first.mjs:122-124`: 0 failed, 1 passed, 2 could not run; it resolves the base branch                                                       | WO0 step 2 says "exits 1" and names `main`                                                                                                                                                                              |
| A6: WO0 (b) could fail on the base                                 | Accepted         | `lib/staging.js:44-46`: the write root stays relative, so the base writes this script's pages under the sibling                                         | (b) asserts only where the default asset files land                                                                                                                                                                     |
| A7: `removePrevious` is outside the range WO7 replaces             | Accepted         | `lib/rebuild.js:50-63`                                                                                                                                  | WO7 step 2 reworded, with a grep that the function exists once                                                                                                                                                          |
| A8: Reads column omits `build` for steps 2, 5 and 6                | Accepted         | Each latches on `build.runs` (`lib/build-finish.js:529`, `658`, `763`)                                                                                  | § 3's table and the sentence under it                                                                                                                                                                                   |
| A9: two public statements become false                             | Accepted         | `GUIDE.md:2525`; `lib/kiss.js:733-737`                                                                                                                  | WO1 step 1 rewrites the JSDoc. WO9 step 6 rewrites the GUIDE sentence and hands over an upgrade-note line. That is site-visible for a site reading a private field, so it is D12                                        |
| A10: work order 3 has no headroom after a re-record at 2           | Accepted         | § 7: work order 3 is −5, inferred                                                                                                                       | D8 and V-budget say the stop at work order 3 is expected, and give the operator's two ways out                                                                                                                          |
| Missing decision (i): the two numbers at zero                      | Accepted         | `scripts/budgets.mjs:45-52`, `65-66` count by variable name                                                                                             | D9                                                                                                                                                                                                                      |
| Missing decision (ii): the stage order                             | Accepted         | `lib/kiss.js:1734-1747`                                                                                                                                 | D10, with the cost of making the stages contiguous                                                                                                                                                                      |
| Missing decision (iii): the constructor still reads                | Accepted         | `lib/kiss.js:894-904`                                                                                                                                   | D11, with the two orderings it would change                                                                                                                                                                             |

**Rejected, in part.** A3 proposed that the command's preload start the live instances. That is
rejected as the mechanism for the first-use call and kept only as a choice for the fallback: a
preload has no point at which it can run between `new Kiss()` and the script's next synchronous
statement, and the default copy must be queued before that statement registers a page. Nothing
else was rejected.

**Found while revising, not raised by either review.** After work order 7 a site that reads
`kiss._stack` gets `undefined`. `GUIDE.md` calls that use unsupported, and no fleet build
script, example or `docs.js` does it (M, D12), but it is a site-visible change and the plan had
not said so. It is now D12 and a line of the upgrade note.

## Re-derived 2026-11-30: the `coreLines` budget, after work orders 1–3

Phase 3 has stopped on `coreLines`. This section costs the ways on. It does not choose: the
choice is the operator's. Every number is marked **M** (measured, with its source), **D**
(arithmetic over measured numbers) or **I** (inferred).

### Where it stands

- Committed: work orders 0, 1 and 2 (`c1f3098`, `96f3a26`, `ac19ef1`). At HEAD `coreLines` is
  35,801 against a baseline of 35,704; `privateReach` 95, `anyAnnotations` 82,
  `testPrivateReach` 256 (M: `node scripts/budgets.mjs --check`, the session).
- Work order 3 is implemented and verified, and parked uncommitted in `stash@{0}` (`5706ffc`)
  at 35,896 (M, the session). Its coupling numbers are exactly § 7's: 89 / 80 / 232.
- The bars: 35,803 or fewer at every commit, and 35,703 or fewer at the close (D8, approved).
- Measured against § 7: work order 1 was +48 (plan +30), work order 2 +52 (plan +35), work
  order 3 +95 (plan −5). The three together are +195 against a planned +60 (D).

### Why the estimates ran low

The plan treated a moved field as free: a declaration leaves `lib/kiss.js` and a property
arrives in `lib/build-state.js`. Four costs were missing or too small.

1. **Each part has a frame.** A typedef header and footer, the part's literal in
   `createBuildState`, and an import line where one did not exist. Work order 3 paid 7 lines
   for the `FailuresPart` typedef, 6 for the literal and 6 for a multi-line import, for four
   fields (M, the session). Five parts or sub-parts are still to come.
2. **Types the code never had.** `StackEntry` was 13 lines (M). It is the state being typed,
   which is the point, and it is new text.
3. **Prettier wraps the longer names.** `stateOf(kiss).failures.list` is 16 characters longer
   than `kiss._failures`, and a one-line `push({ view, buildTo, error })` near the margin
   becomes five lines. Work order 3 took about +54 this way (M, the session). Only 17 come back
   when the satellites take `state` directly (M, the session's in-memory format), so 37 are
   permanent (D): `state.failures.list` is still 5 characters longer.
4. **`@param` blocks for functions that have none.** § 7 counted these after the critique, and
   they are still to come: `lib/rebuild.js` has no `@param` for ten exports, `build-finish.js`
   five for sixteen (M: `grep -c "@param"`).

One thing was measured for this section. A script read the five orchestrator files from the
stash, renamed every member still to move to its § 1 path, and formatted the result in memory
with the repository's Prettier config (it wrote nothing):

| File               | Lines in the stash | Mid-branch idiom (`stateOf(kiss).`) | End state (`state.`, direct calls) |
| ------------------ | ------------------ | ----------------------------------- | ---------------------------------- |
| `rebuild.js`       | 685                | +44                                 | +22                                |
| `build-finish.js`  | 1,161              | +18                                 | −7                                 |
| `page-registry.js` | 771                | +3                                  | −1                                 |
| `asset-copy.js`    | 261                | +3                                  | −2                                 |
| `kiss.js`          | 2,170              | +7                                  | +7                                 |
| Total              |                    | **+75**                             | **+19**                            |

All M. The end-state column already includes the 17 lines that come back from work order 3.
So the renames still to do cost 36 lines of wrapping for good (D: 19 + 17), on top of work
order 3's 37, about 73 in all (D). Wrapping is a real cost, and it is not most of the overrun.

### The line table, re-derived for work orders 3 to 9

Removals are measured spans in the stash's `lib/kiss.js` and `lib/rebuild.js`. Additions are
inferred from what work orders 1 to 3 actually cost.

| Work order | Adds (I unless marked)                                                                                          | Removes                                                                                                    | Net              | Running total |
| ---------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------- | ------------- |
| 3          |                                                                                                                 |                                                                                                            | +95 (M)          | 35,896 (M)    |
| 4          | `registry` and `build` frames and `freshBuild` +25; mid-branch wrapping +25; state locals +5                    | the page-registry forwarders: a 43-line span (M), 3 lines of calls stay                                    | +15 (−5 to +35)  | 35,911 (I)    |
| 5          | `paths`, `results`, `runs` frames +20; `@param` blocks +12; `SETTLE_STEPS` and its typedef +18; state locals +5 | the build-finish forwarders: a 74-line span (M), 3 lines move into `runLinkCheck`                          | −16 (−35 to +10) | 35,895 (I)    |
| 6          | `assets` and `render` fields +10; imports for the two moved functions +6; wrapping +3                           | nothing                                                                                                    | +19 (+5 to +30)  | 35,914 (I)    |
| 7          | `watch` frame and `resetBuild` +13; `@param` blocks for `rebuild.js` +12; `rebuild.js`'s end-state wrapping +12 | the rebuild forwarders, a 38-line span (M), `_copyAssets` 4, the reset list 63 (M), eight `@private` lines | −76 (−95 to −50) | 35,838 (I)    |
| 8          | `describeOutput`, two fields with their comments, `extractIntegrity`, the references map: +58                   | the page re-read in `checkPageIntegrity`, about 8                                                          | +50 (+35 to +70) | 35,888 (I)    |
| 9          | comments only                                                                                                   |                                                                                                            | 0 (−5 to +5)     | 35,888 (I)    |

**Projected close: about 35,880, in a range of 35,810 to 35,980** (I, from the M anchors
35,896, the three forwarder spans, the reset list and the +19 of wrapping). That is 177 lines
over the baseline of 35,704, or 0.5% (D), in a range of 106 to 276. The peak on the way is
about 35,915 after work order 6, and could reach 35,960 (I).

So neither bar holds on the approved route. The interim ceiling is passed now, and the close
bar is missed by more than any trimming in this plan recovers.

### The choices

**(a) A higher interim ceiling, with the 35,703 close kept.**

- Lines: the ceiling would need to be about 35,960 (I). The close is projected 177 over the
  bar it keeps (D), and 106 over at the bottom of the range.
- Risk: it moves the stop to the close, when all the work is done and the only ways out are
  (b) or deleting lines unrelated to the phase.
- Scope: none now.
- What the operator would sign: a re-record at about 35,960, knowing the close bar is not
  expected to be met. This section's arithmetic says (a) alone is not a way on.

**(b) A signed higher close.**

- Lines: one number for the interim ceiling and the close, **35,980**, the top of the range.
  Expected at the close: about 35,880 (I). The close then records the actual number, so the
  baseline falls back to what the code is.
- Risk: the range is inferred. If a work order pushes past 35,980 the branch stops again, with
  a measured reason. No behaviour risk: nothing about the work changes.
- Scope: the plan as approved, unchanged. D2's 0 / 70 / 0 stays reachable.
- What the operator would sign: "`coreLines` may stand at up to 35,980 on this branch and at
  its close (+276, 0.8%). The growth is the typed build state: nine part typedefs, their
  literals, `Pick` annotations on functions that had none, and the page facts of work order 8."
  One re-record commit now at the stash's 35,896 would unpark work order 3; whether the session
  re-records per work order or once more at the peak is part of the same signature.

**(c) A line-negative piece first: the forwarders.**

- It exists and it is independent in `lib/`. The 30 forwarding methods in three groups, and
  `_copyAssets`, only pass `this` to a module function that still takes `kiss`. They can go
  before any more fields move: each satellite calls its sibling directly (`refreshReport(kiss)`
  for `kiss._refreshReport()`), and `lib/kiss.js` calls the module functions it already imports.
- Lines: the three spans are 74, 43 and 38 lines, plus 4 (M, the stash's `lib/kiss.js`). About
  6 lines of real calls stay. Net **about −150** (D from M, ±10 I).
- What it buys: HEAD 35,801 − 150 = about 35,651 (D). Work order 3 then lands at about 35,746
  (D), under the ceiling. Work order 4 no longer has its forwarders to remove, so it is about
  +55 and lands near 35,801 (I), at the ceiling with no margin. Work order 5 passes it.
- What it does not buy: the close. The same lines are removed either way, so the projection is
  unchanged at about 35,880. (c) reorders the cost; it does not reduce it.
- Risk: it is not independent in `test/`. Sixty-eight test reaches call or patch these methods,
  and eight `vi.spyOn` sites (§ 6). Their replacements were written for work orders 2 to 7 and
  would all land in one slice, the two watch suites included, before the state they are meant
  to read exists for most of them. Mid-branch they would read private fields instead
  (`kiss._pendingReplay`), then be rewritten again. That is the largest test diff of the phase,
  done twice (I).
- Scope: a work order the approved plan does not have, so an Amendment.
- What the operator would sign: the Amendment, and still (a) or (b) from work order 5 on.

**(d) D2's stop: end Phase 3 early and finish in a second branch.**

- _After work order 5:_ about 35,895 (I). Above the ceiling and 191 above the close bar (D),
  with the coupling numbers at 26 / 69 / 181 and `rebuild.js` still on the instance. It breaks
  both bars and stops halfway, so it needs a signed number as (b) does, for less.
- _After work order 3:_ 35,896 (M), 89 / 80 / 232. Same problem.
- _Now, at work order 2, with work order 3 left in the stash:_ 35,801 (M). Under the ceiling,
  but 98 over the close bar (D), so it too needs a signed close, at 35,801.
- _(c) and then stop:_ about 35,651 (D), under both bars with no new signature. The branch
  would close with the start split, the state's frame, staging on its parts and no forwarders.
  The coupling numbers would be near 65 / 82 / 188 (I: about 30 forwarder names leave
  `privateReach` and 68 reaches leave the tests). They fall, which is the amendment's exit;
  they do not reach D2's 0 / 70 / 0, so D2 would be re-decided. Work orders 3 to 9 move to a
  second branch, which opens with the same budget question and this section's numbers.
- Risk: (c)'s test risk, and a boundary half-drawn across two releases. `boundary.test.js`
  cannot land until the second branch.
- What the operator would sign: a changed D2, and the split.

**(e) Anything that keeps both bars on the approved route.** Honestly: no.

- _A shorter idiom._ Destructuring a part at the top of a function (`const { failures } =
state`, then `failures.list`) removes most of the permanent wrapping, about 73 lines (D), and
  is safe because parts keep their identity (§ 1). It costs a line in each function that uses
  it, and a function that calls a sibling still needs the whole `state`. Net saving perhaps 40
  to 60 lines (I), and it changes the idiom work orders 2 and 3 already use.
- _Leave work order 8 for another branch._ Saves about 50 (I), and drops the roadmap's
  one-pass bullet from this phase.
- _Shorten the satellites' header comments_, which describe the patching design and become
  false: about 15 (I).
- Together: about 115 (I), giving a close near 35,765 in a range of 35,695 to 35,865 (I). Only
  the bottom of that range meets 35,703. It is not a plan to sign against.

### Whether `coreLines` measures what Phase 3 is for

This is an argument for the operator, not a decision.

- The roadmap's `coreLines` target is 15,000 for 3.0, from 35,704. That fall comes from
  Phase 5 moving feature modules out of the core package, and from Phase 4's comment clean-up.
  No phase before the split was expected to move it by more than its own noise, and Phase 3's
  exit line does not name it: "the private-field, `{any}` and test-reach budgets are met; fleet
  check identical; bench within budget."
- What Phase 3 adds is declaration. Ninety-one fields that were untyped members of a class
  become nine typed parts, and functions the type checker could not read gain a `Pick` that
  says what they touch. That text did not exist, and a boundary cannot be declared in fewer
  lines than it takes to write down. The counter on those lines is `coreLines`.
- The gate is still doing its job. It caught a plan whose line estimates were wrong by 135
  lines over three work orders (D), before the fourth. The no-growth rule exists to make growth
  a signed act with a reason, and this is that act: the reason is the typed state, the size is
  about 0.5%, and the lines are typedefs and annotations, not behaviour.
- The other reading is also fair: a refactor that claims to simplify and ends larger should
  have to say why, and "types cost lines" is true of every future phase too. If the operator
  wants the budget to keep biting, the place to recover lines is the comment narrative
  (12,665 of the review's 33,569 lines were comments), which is Phase 4's work and out of this
  branch's scope.

### Recommendation (the designer's; not a decision)

**(b):** sign a single ceiling of 35,980 for the rest of the branch and its close, unpark work
order 3 with a re-record at 35,896, and carry on with the plan as approved. Reasons: it is the
only choice under which D2's targets and the approved work orders stand; (a) defers the same
signature to a worse moment; (c) costs the phase's riskiest test rewrite twice and leaves the
close where it was; (d) trades a finished boundary for a number the roadmap did not ask this
phase to move. If the operator will not raise the close, the choice that keeps both bars is
(c) and then the stop in (d), at about 35,651, with D2 re-decided.

Whichever is chosen, two cheap things are worth adding, and neither is needed for the
signature: the destructuring idiom where a single wrap is avoided by it (I: 40 to 60 lines),
and a measured line count in each work order's handback against this table, so the next wrong
estimate shows after one work order, not three.

### Numbers marked inferred in this section

1. Every "Adds" figure in the re-derived table, and so each work order's net and range.
2. The running totals after work orders 4 to 9: 35,911, 35,895, 35,914, 35,838, 35,888.
3. The projected close, about 35,880, and its range of 35,810 to 35,980.
4. The peak, about 35,915, possibly 35,960.
5. The ±10 on the forwarders' net of −150 (the spans are measured; the lines that stay are
   estimated).
6. Work order 4 at about +55 and 35,801 if the forwarders have already gone.
7. The coupling numbers after "(c) and then stop": near 65 / 82 / 188.
8. The savings in (e): 40 to 60, 50 and 15 lines, and the close near 35,765 they give.
9. That (c)'s test rewrites would be done twice.

## Approved 2026-11-29 (the operator)

The operator approved the revised plan at `62f57d6` and took every recommendation:

- **D1:** split start. Folder preparation stays in the constructor, and everything else starts at
  first use, with a microtask fallback.
- **D2:** 0 / 70 / 0, the whole phase on this branch. These are the branch's exit bar for
  `privateReach`, `anyAnnotations` and `testPrivateReach`.
- **D3:** one call and one record, with the reading rules unchanged.
- **D4:** integrity joins the pass.
- **D5:** the live and unsettled sets stay process-wide.
- **D6:** `types/kiss.d.ts` loses its `private` lines.
- **D7:** the first engine slice is work orders 1 and 2. The fleet check and Codex follow work
  order 2.
- **D8:** one signed re-record after work order 2, with a ceiling of 35,803. The close comes in
  at 35,703 or fewer, and a stop at work order 3 is expected.
- **D9:** the two coupling budgets stay as defined, and `boundary.test.js` carries the claim.
- **D10:** today's stage order, with the stages as labels.
- **D11:** partials, the helpers import and transform setup stay in the constructor.
- **D12:** accepted, with the `GUIDE.md:2525` edit and an upgrade-note line. The version is
  2.19.0, with an `### Upgrading` note.

Work order 0 may start. No `lib/` work order starts until learna-kiss and medulla pass
`kiss-ssg check` on 2.18.1 (the session's criterion).

## Amended 2026-11-30: `coreLines` signed at 37,000 (the operator)

The operator signed a ceiling of 37,000: "I'm happy to increase the budget to 37000". At the
pulse that followed, the operator settled its life: it holds for this branch only, and
`/branch-close`'s re-record writes the actual `coreLines` with the coupling budgets, so 37,000
does not carry to `main`. It was re-recorded in its own commit (`b32e8cf`). This replaces D8's two
bars (35,803 at every commit, 35,703 or fewer at the close), the V-budget allowance for work
orders 1 and 2, and work order 9 step 1's `coreLines 35,703 or fewer`, which now reads
**`coreLines` 37,000 or fewer**. V-budget is `node scripts/budgets.mjs --check` exits 0, in every
work order. Nothing else in D2 or D8 changes: `privateReach`, `anyAnnotations` and
`testPrivateReach` may not grow, and their exit bar is still 0 / 70 / 0.

### The session's notes for work orders 4 to 9 (not the operator's)

The ceiling no longer catches an order that runs well over its estimate, so each work order's
handback gives its measured `coreLines` net beside the re-derived table's, and the session's
pulse keeps the running table. Work order 3 landed as `3c12193` at 35,897: the parked diff's
35,896 (M), plus one line that is inferred to be `162a987`'s (a drive-case fix in
`lib/site-helpers.js`, committed after the stash; `git diff 5706ffc 3c12193 --stat -- lib`
shows that file alone, +2 −1).

- `lib/kiss.js` line numbers in § 9 predate work orders 1 to 3. Find a member by name.
- `freshBuild()` is not wired into the replay until work order 7, so a field that work orders
  4 to 6 move keeps its line in `rebuild.js`'s reset list, renamed one for one. The fleet check
  cannot see a replay: `replay-equivalence.test.js` and the watch tests are the gate there.
- `promote` reading `state.build.stack` (work order 4 step 2) reads the stack after the swap's
  awaits again, which reverses what work order 2's note recorded. Record that in work order 4's
  Corrected note.
- A test that spies on the public `page()` and sees `scanPages` stop calling it is a stop for
  work order 4, not an assertion to adjust. This is an addition: the order's own stop names only
  a changed log expectation.
