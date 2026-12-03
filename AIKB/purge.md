# purge.js

## Responsibility

The CSS purge as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-03 move): how `config.assets.purge` is resolved, and the settle step that purges the stylesheets it names against the pages this build wrote. `lib/css-purge.js` does the work; this file says where in a build it runs.

Not here, and still core's: the key's place and its default (`DEFAULT_ASSETS.purge` in `lib/config.js`), where the step runs (`SETTLE_ORDER`, `lib/extensions.js`), the integrity check that reads the purged bytes (`lib/build-finish.js`), and `kiss-ssg css` (`lib/css-audit.js`), which imports `lib/css-purge.js` itself, because commands are a reserved slot.

## Public interface

- `purge`, an `Extension` (`AIKB/extensions.md`):
  - `config`: `{ key: 'assets.purge', resolve }`, a dotted key. `resolve` calls `css-purge.js`'s `resolvePurge` unchanged: `null` (the default) and `false` purge nothing, and anything but an object with a non-empty `files` list of strings, a `safelist` of strings and RegExps and a boolean `scripts` throws, with the messages it always had.
  - `steps`: `purge`, a `finalise` step, `purgeAssets(state, context)`.
  - `state`: `build: () => ({ run: null, result: null })` at `state.build.extensions.purge`. No instance state.
- Typedef `PurgeBuildState`, referenced from `lib/build-state.js`.

## Depends on

`./css-purge.js` (`purgeStylesheets`, `resolvePurge`), a leaf. Core's `writeRoot` arrives in the step's `context`, never as an import.

## Depended on by

`lib/extensions.js`, its one importer. `test/integration/css-purge.test.js` drives it through a build; `test/unit/extensions.test.js` holds its state shape.

## Non-obvious behavior

- **The step skips** when `assets.purge` is unset or `false`, in dev (a scoped re-render would need the whole site's classes, and dev keeps the full CSS while it is edited), and when the build has already failed. A purge that throws fails the build as `<purge>`: the site asked for it by name, and a purge that silently did nothing ships the whole file.
- **A re-hashed stylesheet is followed by every page that linked the old name** (`KissPage.replaceInOutput`), which re-derives each page's hash and facts, so every later step and the report see the purged file.
- **`Purged <name>: <before> KB → <after> KB (<n>% removed)`** is logged once per stylesheet, word for word as before the move. `scripts/fleet-check.mjs` reads that line to say a site reached the purge, and fails a run whose two sides reached different features.
- **Its latch is per build** and is read off `state.build` each time, never captured before an await, as it was when the step lived in `build-finish.js`. `result` has no reader in `lib/`; the report carries no purge section.
- **It runs first of every settle step** (`SETTLE_ORDER`): every page is written, and nothing that reads a stylesheet's name (the links, the audit, the cache headers, the report) has run yet.
