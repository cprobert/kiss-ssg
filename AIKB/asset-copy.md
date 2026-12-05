# asset-copy.js

## Responsibility

The build's asset copies as the engine runs them: one queued `copyAssets` run (`lib/assets.js`)
per registration, and the bookkeeping around it — the `<sass: …>` failures each copy owns, the
registrations a replay re-runs, and the copies a released page claim can restore — and the
`config.assets.pipeline` run queued ahead of them. `lib/assets.js` is the copy itself and knows
nothing of the state; this module is what ties a copy to a build.

Each function takes the build state as a `Pick` of the parts it reads (`AIKB/build-state.md`), and
`lib/kiss.js` and `lib/rebuild.js` call `copyAssetFolder(state, …)` directly. The bookkeeping is in
`state.assets`: `sassFailures`, `copies` and `restorable`, beside the asset manifest, the output
registry, the default copy (`defaultCopy`), every source folder asked for (`copySources`, resolved
at the call, which `kiss-ssg images` reads) and the pipeline (`pipeline`). The config and logger
are `state.site`'s, as captured at construction. The staging folder, the failure list and the
queue are read through `stagedPath(state, …)`, `state.failures.list` and `state.build.assetQueue`
and `.promises`; a failure is marked with `carry(state, …)` from `lib/build-state.js`, and the
report is refreshed by calling `refreshReport(state)` from `lib/build-finish.js` directly.

## Public interface

- `copyAssetFolder(state, sourceDir, targetDir, watch = false, directory = process.cwd())` → the
  queued run (a promise of `lib/assets.js`'s result). The public `.copyAssets()`, the default
  copy (`start()` in `lib/kiss.js`) and the watch re-copies (`lib/rebuild.js`, with `watch` set:
  the queue's asset batch and the sweep's restoration) all call it. `watch` keeps the run
  off `build.promises`; `directory` is what relative paths resolve against (below).
- `queuePipeline(state)` → chains one run of the `config.assets.pipeline` steps onto
  `build.assetQueue` and pushes it onto `build.generating`; nothing when no pipeline was created or
  no step is configured. Called by `start()` in `lib/kiss.js` before the default copy, and by the replay
  (`lib/rebuild.js`) when a step is configured. Each run reads its environment through the
  module's own `pipelineEnv(state)` at the moment it runs (below).
- `assetCopyKey(sourceDir, targetDir)` → a copy's identity: the canonicalised `(source, target)`
  pair joined by `\u0000`, or `null` when either half is missing (`folders.assets: null`). Also
  imported by the replay (`replaySession`, `lib/rebuild.js`), which re-runs a registered copy by
  this key.
- `canonical(path)` → `path` canonicalised through `realpathSync.native` as far as it exists, with
  the rest re-appended.

## Depends on

`fs-extra` (`realpathSync.native`), `node:path`, `./utils.js` (`posixPath`), `./assets.js`
(`copyAssets`, `assetCopyOwner`), `./build-state.js` (`carry`), `./staging.js` (`stagedPath`,
`writeRoot`), `./build-finish.js` (`refreshReport`).

## Depended on by

`lib/kiss.js` — the public `copyAssets()` and `start()` call `copyAssetFolder`; `start()` calls
`queuePipeline`. `lib/rebuild.js` — the replay calls `queuePipeline` and uses `assetCopyKey`, and
the queue's asset batch and the sweep's restoration call `copyAssetFolder` with `watch` set.

## Non-obvious behavior

- **Copies run one after another, in registration order**, chained on `build.assetQueue`: one copy's
  target can be a subdirectory of another's source (a site copying into its own assets folder), and
  concurrent `fs.copy` walks racing there fail with `ENOENT`. A registration's run is pushed onto
  `build.promises`; a watch re-copy (`watch: true`) is tracked by the rebuild queue instead, and
  `generate()` / `drain()` await the `build.assetQueue` slot as well as registration work.
- **Paths are resolved at registration, in the caller's working directory**, and the queued run
  copies against those. Re-resolving the raw arguments when the queue drained copied a different
  `./vendor` once anything had moved the working directory in between — measured: neither
  directory got the output. The `<sass: …>` label is computed at the same moment, project-relative
  when the source is inside the project and absolute when it is not; it is display only, never
  identity. The fifth argument, `directory` (default `process.cwd()`), is what "the caller's working
  directory" means: the default copy, which `start()` queues at the first public call, passes
  `assets.defaultCopy.directory`, the directory at construction, so a script that changes directory
  between `new Kiss()` and its first call still copies its own assets into its own build folder.
  The source, the target, the label and both `stagedPath` translations use it; an explicit
  `.copyAssets()` passes nothing.
- **A copy owns its Sass failures by object identity**, through `assets.sassFailures`, a `Map` keyed on
  `assetCopyKey`. Two asset roots can each hold `css/theme.scss`, and a prefix match on the view
  string let a parent root's copy clear a nested root's unresolved failure (measured: a stylesheet
  that could not be written at all, on a build reporting `ok: true`). Each run clears exactly the
  set it recorded last time before recording this time, which is also what lets a deleted or
  renamed broken stylesheet lose its entry. Failures are `carry()`-marked: a replay keeps
  them, because an asset re-copy is the only thing that can re-check one.
- **A source folder that is not there is an `<assets: …>` failure**, owned and cleared the same way
  as a Sass failure, so the copy that finds the folder clears it. `copyAssets` returns
  `missing: true` and this module decides; the only decision is "fail", because the derived
  `config.folders.assets` copy never gets here (the constructor creates that folder,
  `foldersToEnsure`), and an explicit `.copyAssets()` naming a missing folder is an author's
  mistake. Until 2.16 that call did nothing and logged "Copied assets"
  (`test/integration/assets-missing.test.js`). The failure also logs its message,
  `.copyAssets(): no such folder: …`, as it is recorded: `kiss-ssg build`'s verdict names
  only what failed and leaves why to the log above it, and until 2026-12-05 this was the
  one cause that reached nothing but the report.
- **The key is computed after the copy has run**, not at registration: canonicalising needs the
  path to exist, and two spellings of a destination that does not exist yet could not canonicalise
  and each kept its own key — a failure stranded under the one nothing would reach again.
  `canonical` walks up to the deepest existing ancestor for the same reason: a plain `realpath`
  with a `resolve` fallback keys one copy two ways across the folder's creation (reproduced through
  a symlinked parent, and on Windows with a case-different one).
- **The registration (`assets.copies`) exists exactly while a failure does**, because a replay
  re-runs a copy only to re-check one; both maps are pruned together on a clean run, so a
  long-lived process copying into a fresh destination each run does not grow them for ever.
- **`report()` is refreshed after every copy** (`refreshReport(state)`): an asset re-copy changes
  `failures.list` and settles no build, so nothing else would.
- `assets.restorable` records a copy whose owner still has a producer in the output registry, so a
  replay's orphan sweep can restore an asset a released page claim had overwritten.
- **A pipeline step's environment is read per run, not captured once.** `pipelineEnv(state)` gives
  `KISS_BUILD` (`writeRoot(state)`), `KISS_ASSETS` and `KISS_DEV`, and `queuePipeline` calls it
  inside the queued run: a staged build's write root becomes the real folder the moment
  `complete()` promotes it, and `KISS_BUILD` names the staging folder while one is active, on
  purpose, so a tool's output lands in the build being staged. Ordering, outputs and failures are
  in `AIKB/kiss.md` (the `config.assets.pipeline` bullets) and `AIKB/pipeline.md`.
