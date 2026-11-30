# build-state.js

## Responsibility

The build state: what one `Kiss` knows about its build, held outside the instance in typed parts
grouped by who writes each. The design is `planning/plans/2026-11-29-phase-3-build-state.md` § 1,
whose member table says where every field of the old class goes. The state is moving in part by
part over Phase 3's work orders; until work order 7, fields not yet moved are still private fields
on `Kiss`.

Today the state holds five parts:

- **`site`**, fixed at configure and read by everything: `config` and `logger` (the same values as
  `kiss.config` and `kiss.logger`), `api` (the public instance), `run` (the frozen `RunRequest`
  the build was made under), `checkMode`, `ownsFolder`, `keepFolder`, `helpersExplicit` and
  `imageCacheDir`.
- **`lifecycle`**, written by `lib/kiss.js`: `started`, `closing`, `drainDepth`,
  `generateRequested`, `packagesDevNoticed`.
- **`staging`**, written by `lib/staging.js`: `stagingDir`, `oldDir`, `buildTarget`, `settled`,
  `promotedFrom`.
- **`failures`**, written through the ledger functions here: `list` (the build's failures,
  `{ view, buildTo, error }`), `reported` (the once-per-build latch `complete()` sets), `carried`
  (a `WeakSet` of the entries a whole-site replay keeps) and `byPage` (a `WeakMap` from a stack
  entry to the failure its last render recorded).
- **`assets`**, written by `lib/asset-copy.js`: `outputs` (the `OutputRegistry`) and `manifest`
  (the asset manifest).

The meaning of each field is on its `@property` in the typedefs.

## Public interface

- `createBuildState({ config, api, run })` → a `BuildState` with every field at its initial value.
  `run` is stored as `Object.freeze({ ...run })`: a copy, because `currentRun()` can return the
  process's own request object. `logger`, `outputs` and `manifest` start `null` and are filled in
  by the `Kiss` constructor, because the logger is a `stagingLogger` built over this state and the
  output registry takes that logger.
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
  `AssetsPart` and `StackEntry` (one registered page, as `preparePage` builds it). A
  satellite takes the parts it needs typed as a `Pick`
  (`@param {Pick<BuildState, 'site'|'staging'>} state`), and `npm run typecheck` refuses a read
  of a part the function did not declare.

## Depends on

Nothing at run time. Its typedefs import types from `lib/config.js`, `lib/logger.js`,
`lib/kiss.js`, `lib/kiss-page.js`, `lib/run-state.js`, `lib/output-registry.js` and
`lib/asset-manifest.js`.

## Depended on by

`lib/kiss.js` (creates, binds and reads the state), `lib/staging.js` (the typedef, for its
`Pick` parameters), and the satellites still taking `kiss` (`lib/asset-copy.js`,
`lib/build-finish.js`, `lib/page-registry.js`, `lib/rebuild.js`), which read moved fields through
`stateOf(kiss)`. Tests reach it through `test/helpers/state.js`.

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
  write into the same objects, so a closure holding `state` never holds a dead one.
- **The mid-branch idiom.** Until work order 7 a satellite that still takes `kiss` reads a moved
  member through `stateOf(kiss)` at the point of use, never hoisted, and its unit tests bind a fake
  instance to a fake state holding only the parts it reads (`bindState(fake, { … })`). `stateOf`
  hands back the whole state, so once a function takes `state` itself it declares its `Pick` and
  `stateOf` leaves it (`test/unit/boundary.test.js`, work order 7).
- **What the run state needs is not here.** `unsettledMessage` (`lib/run-state.js`) reads the
  folder and the failure count from a function the constructor defines at
  `Symbol.for('kiss-ssg.unsettled')`, not from this module: the run state is shared between copies
  of kiss-ssg, and a `WeakMap` is per copy.
