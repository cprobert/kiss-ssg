# responsive-images.js

## Responsibility

Responsive image encoding as a built-in extension (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-03 move): how `config.assets.images` is resolved, the settle step that encodes (or copies from the committed cache) the variants this build's `{{image}}` calls named, that step's per-build state, and the variants the last encode wrote. `lib/images.js`, `lib/image-encode.js` and `lib/images-sweep.js` do the work; this file says where in a build it runs.

Here too: `{{image}}` (`helpers`) and `imageMarkup` (`provides`), which the registry builds once and hands every extension's helpers, so the consent extension's `{{embed}}` draws its poster with it without importing this file. Not here: the index `{{image}}` records into (`state.render.imageIndex`, core state, which core's cache headers and watch rebuild read too), the encode cache folder resolved at construction (`state.site.imageCacheDir`, `lib/kiss.js`) and the check that it overlaps no site folder (`assertImageCacheIsSafe`, `lib/config.js`), the key's place and its default (`DEFAULT_ASSETS.images`), the report's `images` section (`lib/build-report.js`, which reads this extension's `result`), and `kiss-ssg images` (`lib/images-sweep.js` through `bin/`, because commands are a reserved slot).

## Public interface

- `images`, an `Extension` (`AIKB/extensions.md`):
  - `config`: `{ key: 'assets.images', resolve }`, a dotted key. `resolve` calls `images.js`'s `resolveImages` unchanged: the recipe merged over `DEFAULT_IMAGES`, one level deeper than the rest of `assets`, with the messages it always had.
  - `provides`: `imageMarkup`, built once per helper environment by `makeImageMarkup(hbs, context)` from `context.images` (or, for a caller with no build, an `images` that locates nothing): `imageMarkup(asked, hash, options, label)` → the markup, its every message starting with `label`. It throws in a build and warns in dev.
  - `helpers`: returns `image`, which calls `context.provided.imageMarkup(…, 'image')`.
  - `steps`: `images`, a `finalise` step, `encodeImages(state, context)`.
  - `state`: `build: () => ({ run: null, result: null })` at `state.build.extensions.images`; `instance: () => ({ outputs: new Set() })` at `state.extensions.images`.
  - `report`: `{ key: 'images', collect }`, the step's `result`.
- Typedefs `ImagesBuildState` and `ImagesInstanceState`, referenced from `lib/build-state.js`.

## Depends on

`fs-extra`; `./image-header.js` (`RASTER_EXTENSION`, `readImageHeader`), `./images.js` (`resolveImages`, `createImageIndex`, `fileDigest`, `imageArguments`, `pictureHtml`, `plainImgHtml`, `planImage`), `./image-encode.js` (`encodeVariants`) and `./images-sweep.js` (`sweepLine`), all leaves. Core's `writeRoot` arrives in the step's `context`, never as an import. The step reads core state as packages' does: `state.render.imageIndex`, `state.site.imageCacheDir`, `state.site.run`, `state.assets.outputs`, `state.assets.defaultCopy` and `state.assets.copySources`.

## Depended on by

`lib/extensions.js`, its one importer; `lib/build-finish.js`'s `reportInputs` takes the report's `images` through this extension's `report.collect` (`state.build.extensions.images.result`); `lib/build-report.js` keeps the mapping. `test/integration/images.test.js` drives it through a build; `test/unit/responsive-images.test.js` holds its slots.

## Non-obvious behavior

- **It runs straight after the purge** (`SETTLE_ORDER`) and before the redirects, the cache headers (which mark the variants `immutable`), the packages (which pack them, since they are claimed outputs), the link scan and the audit.
- **The step skips** in dev (where `{{image}}` names no variant) and on a failed build. Each written variant is claimed as `images` in the output registry; a variant the previous encode of this instance wrote (`extensions.images.outputs`) that no page asks for now is removed and released. A source that cannot be encoded is a `failures.list` entry `<images: img/x.jpg>` whose message names the pages that asked for it (`pagesUsing`); any other throw is `<images>`.
- **The result** is `build.extensions.images.result` (`{ requested, encoded, cached, cache }`, `null` when no variant was asked for), logged as `Images: N variants, H from the cache, M encoded`, and a build with misses warns once: `N image variants were encoded that are not in the committed cache. Run \`npx kiss-ssg images <script>\` and commit <cache>`(not under`kiss-ssg images`itself, and not with`cache: false`). These words are unchanged by the move: `scripts/fleet-check.mjs` reads the counts.
- **Under `KISS_IMAGES`** (`site.run.images`, `lib/images-sweep.js` `sweepRequest`) it also appends one `sweepLine` to that file, with no variant asked for too, so the sweep sees every instance (the default copy's source from `assets.defaultCopy`, every copied source from `assets.copySources`); `KISS_IMAGES_REFRESH` makes it ignore the cache. It never prunes the cache.
- **The cache folder is `site.imageCacheDir`**, resolved in the constructor where `resolveConfig` checked it, never against the working directory at the settle: a script that changed directory before `complete()` otherwise wrote and reported the other folder's cache, and the sweep emptied it against this site's pages (measured; Codex adversarial review, 2026-11-05). A render after such a `chdir` also fails `{{image}}`, which reads its source relative to the working directory: that fails loudly and is not changed here.
- **Its latch and result are per build**, read off `state.build` each time, never captured before an await, as when the step lived in `build-finish.js`. **Its outputs are per instance**: a replay keeps them, which is what lets the replay's encode remove the variants no page asks for now.
