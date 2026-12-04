# build-state.js

## Responsibility

The build state: what one `Kiss` knows about its build, held outside the instance in typed parts
grouped by who writes each. The design is `planning/plans/2026-11-29-phase-3-build-state.md` § 1,
whose member table says where every field of the old class goes. Since work order 7 every field
has moved: `Kiss` keeps no private member.

The state holds nine parts:

- **`site`**, fixed at configure and read by everything: `config`, `logger`, `handlebars` and
  `verbose` (the same values as `kiss.config`, `kiss.logger`, `kiss.handlebars` and
  `kiss.verbose`), `api` (the public instance), `run` (the frozen `RunRequest` the build was made
  under), `checkMode`, `ownsFolder`, `keepFolder`, `helpersExplicit` and `imageCacheDir`.
- **`lifecycle`**, written by `lib/kiss.js`: `started`, `closing`, `drainDepth`,
  `generateRequested`.
- **`extensions`**, each built-in extension's state for the instance, by name
  (`freshExtensionInstanceState()`, `lib/extensions.js`), written by its own steps and never reset
  by a replay: `images.outputs`, the variants the last encode wrote, so the next removes the ones
  no page asks for now; `packages.devNoticed`, the once-per-instance dev notice.
- **`staging`**, written by `lib/staging.js` (`stagingDir` and `oldDir` first set by the folder
  setup in `lib/kiss.js`): `stagingDir`, `oldDir`, `buildTarget`, `settled`, `promotedFrom`.
- **`failures`**, pushed by every producer (`kiss.js`, `page-registry.js`, `asset-copy.js`,
  `site-helpers.js`, the settle steps in `build-finish.js`), filtered by a replay (`rebuild.js`)
  and by the ledger functions here: `list` (the build's failures,
  `{ view, buildTo, error }`), `reported` (the once-per-build latch `complete()` sets), `carried`
  (a `WeakSet` of the entries a whole-site replay keeps) and `byPage` (a `WeakMap` from a stack
  entry to the failure its last render recorded).
- **`registry`**, written by `lib/page-registry.js` (`requests` by `lib/kiss.js`, `replaying` by
  `lib/rebuild.js`): `registrations` (every page registration as
  passed), `directories`, `scanned`, `scanning`, `scanRequested`, `replaying`, `seq` and
  `requests` (the standing `.sitemap()`, `.llms()`, `.feed()` and `.robots()` requests a replay
  re-issues).
- **`render`**, written by `lib/kiss.js` (setup), `lib/site-helpers.js` (the site's helpers) and
  `lib/rebuild.js` (a helpers reload), and through the references `lib/partials.js` and the
  helpers hold: `graph` (the dependency graph, partial → page), `imageIndex` (what this build's
  `{{image}}` calls asked for; the consent banners' texts moved to the consent extension's
  instance state, `extensions.consent.bannerTexts`, in 2.21.2),
  `partialNames` (what the last `registerPartials()` pass registered), `transformFailures` (the
  extensions whose transform `setup` failed, a `Map` every partial holds), `siteHelpers` (the
  `{ name, prior }` pairs the site's registrar last registered), `builtinHelperNames` (kiss's own
  helper names, snapshotted before the registrar runs), and the two readiness promises
  `generate()` and a scoped re-render await, `helpersReady` and `transformsReady`.
- **`assets`**, written by `lib/asset-copy.js` (`outputs`, `manifest` and `defaultCopy` filled by
  the constructor, `pipeline` by the start): `outputs` (the `OutputRegistry`), `manifest`
  (the asset manifest), `defaultCopy` (the
  default asset copy, `folders.assets` → `folders.build`, with its directory of construction),
  `copySources` (every source folder this instance has copied), `pipeline` (the
  `config.assets.pipeline` runner, created at the start), `sassFailures` (the failures each copy
  owns), `copies` (the copies with an outstanding failure, which a replay re-runs) and
  `restorable` (the copies a released page claim can restore).
- **`build`**, one build's work and results: `stack`, `promises`, `generating`, `callbacks`,
  `assetQueue`, `idIndex`, `idNoticed`, `startedAt`, `debugWritten`, `finishedAt`, `report`,
  `pipelineResults`, `paths` (`sitemap`, `llms`, `feed`, `redirects`, `redirectsJson`),
  `redirectsFormats`, `redirectsFiles` (core fields the hosting extension's redirects step
  writes, read into the report's `redirects`), `results` (`links`, `audit`, `robots`,
  `redirects`, `aikb`) and `extensions` (each
  built-in extension's state for this build, by name, from `freshExtensionBuildState()`:
  `purge.run` and `purge.result`, the purge step's latch and what it purged; `images.run` and
  `images.result`, the image encode's latch and the report's `images`; `hosting.runs` (the
  redirects and cache-header writers' latches), `hosting.cacheHeaders` (the report's
  `cacheHeaders`) and `hosting.redirectsUnset` (read by `host-unset`); `packages.run`, the
  step's latch, and `packages.result`, the report's `packages`; and consent's latches and
  client name).
- **`watch`**, written by `lib/rebuild.js` (and by `lib/kiss.js`'s start and `close()`, for the
  server): `watcher`, `devServer`, `inFlight` (the rebuild queue's in-flight slot), the pending
  slot (`pendingReplay`, `pendingTargets`, `pendingAssets`) and `unswept` (the paths a replay
  that threw before re-queuing could not sweep).

The meaning of each field is on its `@property` in the typedefs.

## Public interface

- `createBuildState({ config, api, run })` → a `BuildState` with every field at its initial value.
  `run` is stored as `Object.freeze({ ...run })`: a copy, because `currentRun()` can return the
  process's own request object. `logger`, `handlebars`, `outputs`, `manifest` and `defaultCopy`
  start `null`, and `verbose` `false`, and are filled in by the `Kiss` constructor, because the
  logger is a `stagingLogger` built over this state and the output registry takes that logger.
  `render.imageIndex` is created here, outside `freshBuild()`, because the `{{image}}` helper
  holds it; a replay calls its `reset()`. `render.transformFailures` is created here for the same
  reason: every registered partial holds the one `Map`. `render.helpersReady` and
  `transformsReady` start resolved and are replaced by the constructor; `assets.pipeline` starts
  `null` and is created by `start(state)`: at the first call that does build work, or from the
  constructor's queued microtask if none came first (never, if `close()` came first).
- `freshBuild()` → the `build` part at its initial values: new arrays, a new `Set`, new `paths`,
  `results` and `runs` objects with every field `null`, a resolved `assetQueue` and `startedAt`
  now. `createBuildState` and `resetBuild` use it.
- `resetBuild(state)` — takes `Pick<BuildState, 'build'|'render'|'assets'>`. A replay's new
  build: `Object.assign(state.build, freshBuild())`, then `assets.outputs.beginPages()`,
  `render.graph.clear()` and `render.imageIndex.reset()`. A field added to `BuildPart` is reset by
  construction. It replaced the hand-written reset list in `lib/rebuild.js` (34 `build` assignments and the
  three method calls), which never reset
  `finishedAt` or `results.aikb`; both are now reset, which is safe because both are read only
  through `reportInputs` and `finishBuild` sets both before it sets `report`. The failure filter
  and `failures.reported = false` stay in `replaySession`: `failures` is not the build's part.
- `drain(state, skipCallbacks = false)` — takes `Pick<BuildState, 'build'>`. Waits until every
  queued promise has settled (`build.assetQueue`, `promises`, `generating` and, unless
  `skipCallbacks`, `callbacks`), re-checking because settled work can queue more, and because an
  asset copy replaces `assetQueue` rather than pushing. `skipCallbacks` is for a `complete()`
  called from inside a callback, which would otherwise wait on itself.
- `bindState(kiss, state)` and `stateOf(kiss)`: a module-level `WeakMap` from the instance to its
  state. The constructor creates the state and binds it before anything reads it; `stateOf` of an
  unbound object is `undefined`.
- The failure ledger, each taking `Pick<BuildState, 'failures'>`: `carry(state, failure)` marks a
  failure as one a replay keeps and returns it, so a producer pushes it in one expression;
  `recordPageFailure(state, entry, error)` pushes a page's failure and records it under its stack
  entry; `clearPageFailure(state, entry)` drops the failure that entry's last render recorded, if
  any. The fourth recorder, `recordOutputFailure`, is a module function in `lib/kiss.js`, because
  it also logs and refreshes the report.
- The typedefs `BuildState`, `SitePart`, `LifecyclePart`, `StagingPart`, `FailuresPart`,
  `RegistryPart`, `RenderPart`, `AssetsPart`, `BuildPart`, `WatchPart` and `StackEntry` (one registered page,
  as `preparePage` builds it). A
  satellite takes the parts it needs typed as a `Pick`
  (`@param {Pick<BuildState, 'site'|'staging'>} state`), and `npm run typecheck` refuses a read
  of a part the function did not declare.

## Depends on

`lib/dependency-graph.js` and `lib/images.js` (`createImageIndex`) at run time, for the
`render.graph` and `render.imageIndex` a new state starts with, and `lib/extensions.js`
(`freshExtensionBuildState`, `freshExtensionInstanceState`) for `build.extensions` and
`extensions`. Its typedefs import types from
`lib/config.js`, `lib/logger.js`, `handlebars`, `lib/kiss.js`, `lib/kiss-page.js`,
`lib/robots.js`, `lib/run-state.js`, `lib/output-registry.js`, `lib/asset-manifest.js`,
`lib/build-report.js`, `lib/pipeline.js`, `lib/packages.js`, `lib/css-purge.js` and
`lib/site-helpers.js`.

## Depended on by

`lib/kiss.js` (creates, binds and reads the state; `drain`), and `lib/staging.js`,
`lib/page-registry.js`, `lib/build-finish.js`, `lib/asset-copy.js`, `lib/site-helpers.js` and
`lib/rebuild.js` (the typedefs, for their `Pick` parameters; `carry`, the page-failure functions
and `resetBuild`). Only `lib/kiss.js` and this module call `stateOf` or `bindState`. Tests reach
the state through `test/helpers/state.js` (`stateOf`, and `watcherReady(kiss)` and
`rebuildSettled(kiss)` for the watch tests), and import `drain` and `resetBuild` from it directly.

## Non-obvious behavior

- **Not public API.** `package.json`'s `exports` names `.` and `./package.json` only, so
  `stateOf` cannot be imported by a site. A site that read a moved private field (`kiss._stagingDir`)
  now gets `undefined` (the plan's D12; the upgrade note is work order 9's).
- **`failures.list` is reassigned, never held.** `clearPageFailure`, a replay, the helpers load,
  `registerPartials()` and an asset copy each replace the array with a filtered one, so every
  reader reads `state.failures.list` at the point of use. `kiss.report().failures` is the copy a
  test or consumer reads after a settle; `kiss.report()` is `null` before the first settle and from
  the start of a replay until it settles.
- **One state for the life of the instance.** Nothing replaces a part: a replay and the watcher
  write into the same objects, so a closure holding `state` never holds a dead one. A replay
  replaces the arrays and the nested `paths`, `results` and `runs` objects inside `build`
  (`resetBuild`), so a reader reads `state.build.stack` or `state.build.results.links` at the
  point of use, never a held array or object. `render.graph` is cleared in place (`clear()`), never
  replaced, because the partials hold it; `render.imageIndex` is reset in place (`reset()`) for
  the same reason, because the `{{image}}` helper holds it. The images extension's
  `extensions.images.outputs` (instance state, `lib/responsive-images.js`) is replaced by each
  encode and kept by a replay: it is what lets the next encode remove the variants no page asks
  for now.
- **`registry` is not reset by a replay.** The registrations are what a replay re-issues, and
  `seq` keeps counting across builds; the four `requests` are re-recorded by the replay's own
  calls.
- **No satellite calls `stateOf`.** It hands back the whole state, which would give a function
  parts its `Pick` did not declare. Every satellite function takes `state`, and its unit tests
  pass a fake state holding only the parts it reads. `test/unit/boundary.test.js` holds this, and
  that `Kiss` has no own `_` property.
- **What the run state needs is not here.** `unsettledMessage` (`lib/run-state.js`) reads the
  folder and the failure count from a function the constructor defines at
  `Symbol.for('kiss-ssg.unsettled')`, not from this module: the run state is shared between copies
  of kiss-ssg, and a `WeakMap` is per copy.
