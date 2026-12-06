# cache-headers.js

## Responsibility

Cache headers for the files kiss content-hashed: say, in the encoding the site's host reads, that each one can be cached for a year (`public, max-age=31536000, immutable`). Pure functions, the shape of `lib/redirects.js`; the writer is `lib/host-writers.js`' `writeCacheHeaders` (`AIKB/host-writers.md`). The module holds no state, knows nothing about `Kiss`, and decides nothing about when it runs: the hosting extension's `cacheHeaders` step, `writeHostCacheHeaders` in `lib/hosting.js` (`AIKB/hosting.md`), does that.

**Only hashed files, and never HTML.** A hashed file's bytes are its name, so a year is simply true for it. An unhashed file's right lifetime is the owner's decision: a photograph replaced under its old name would stay stale for a year. That is what the fleet's hand-written rules got wrong on two sites (measured, `planning/research/2026-11-04-static-site-performance.md` § Measured). HTML gets no rule on any host, because a page answers at several URLs (`/about`, `/about.html`, `/courses/index.html`) and a rule written for one misses the others. Netlify's own HTML default (`max-age=0, must-revalidate`) is already right.

**The list first, then the encodings.** `cache-headers.json` (`{ version, rules: [{ path, headers }] }`) is written whenever a hashed file exists, whatever the format says, like `redirects.json`. `cacheHeaders.format` then picks the host files, and `config.host` sets it when the site did not (`lib/hosting.js`, from `lib/host-adapters.js` `HOSTS`).

## Public interface

- `IMMUTABLE` — the one `Cache-Control` value written.
- `CONSENT_HASH_LENGTH` — `10`, the hex characters in `kiss-consent.<hash>.js`, for the public renderer's consent pattern. `lib/consent-client.js` owns the length (`CLIENT_HASH_LENGTH`) and its own copy of the pattern (`CLIENT_FILE_PATTERN`), which the consent extension declares; `test/unit/consent-manager.test.js` holds the two equal.
- `BLOCK_START` / `BLOCK_END` — the two marker lines around kiss's block in `_headers`.
- `cacheHeaderRules(files)` → `[{ path, headers: { 'Cache-Control': IMMUTABLE } }]`.
- `renderCacheHeadersJson(rules)` → the list, pretty-printed and newline-terminated.
- `renderHeadersBlock(rules)` → kiss's block for a `_headers` file (Netlify, Cloudflare Pages), between the markers.
- `mergeHeadersFile(existing, block, markers?)` → the site's file with the block appended. A block an earlier build left is replaced, never repeated. `existing` of `null` returns the block alone. `markers` defaults to the cache block's; the security headers pass their own.
- `removeHeadersBlock(existing, markers?)` → the file with kiss's block, and the blank line before it, taken out: the inverse of `mergeHeadersFile`, which uses it.
- `renderFirebaseCacheHeaders({ consent })` → a fragment to merge into `firebase.json`: `{ headers: [{ regex, headers: [{ key, value }] }] }`, one pattern for kiss's hash shape (`.<8 hex>.css|js`) and one for the consent client. The pattern (`FIREBASE_HASHED`) matches kiss's hash shape before `.css`, `.js`, `.avif`, `.webp`, `.jpg` and `.png`, so an `{{image}}` variant is `immutable` there too, and an unhashed `photo.deadbeef.jpg` is a lookalike the build warns about.
- `renderFirebasePatterns(patterns)` → the same fragment, with one rule per given pattern after kiss's hash shape: what the writer renders from each extension's declared `immutableFiles`. Internal; `renderFirebaseCacheHeaders({ consent })` is it with the consent pattern or none, so a site's output is unchanged.
- `firebaseLookalikes(built, hashed)` → the files in the build the hash pattern matches that kiss did not hash.
- The `CacheHeaderRule` typedef.

The writer (`writeCacheHeaders`, `hashedFiles`, `staleHeaders`) is `lib/host-writers.js`' and the format table (`CACHE_HEADER_FORMATS`, `resolveCacheHeaderFormats`) is `lib/host-adapters.js`', since the contract plan's move 3 (`AIKB/host-writers.md`, `AIKB/host-adapters.md`).

## Depends on

`./asset-manifest.js` (`HASH_LENGTH`). Nothing else: every function here is pure.

## Depended on by

- `lib/host-writers.js`, which writes these encodings: the hosting extension's `cacheHeaders` step (`lib/hosting.js`) runs it in `complete()`'s settle path, after the consent client and before the integrity check and the packages. It is latched on `build.extensions.hosting.runs.cacheHeaders` and reset per build by a replay's `resetBuild`. Its result becomes `report().cacheHeaders`, appended after `consent` (`AIKB/build-report.md`).
- `lib/security-headers.js`' writer, through `mergeHeadersFile`.
- `lib/kiss.js` re-exports `renderCacheHeadersJson`, `renderHeadersBlock` and `renderFirebaseCacheHeaders`, so a custom writer composes an encoding rather than reimplementing one: the redirect renderers' reason (`AIKB/redirects.md`).

## Non-obvious behavior

- **Whatever `_headers` holds is merged into, never replaced:** the site's copied lines, a security block, or a block another `Kiss` instance sharing a kept folder left. Only kiss's cache block is replaced. The file is claimed only when nothing else claimed it this build (Codex review, 2026-11-06).
- **A site's own `_headers` is kept and appended to, a deliberate exception to "kiss never merges".** Sites keep security headers (CSP, `X-Frame-Options`) in `src/assets/_headers`. Overwriting it, the way generated output beats a copied asset everywhere else (`lib/output-registry.js`), would remove them silently. Unlike `firebase.json`, this file is build output rebuilt on every deploy, so appending to it touches no source. The merged file is **not** claimed as generated: it stays the asset copy's, so no collision is reported for a write that lost nothing. The operator's decision, 2026-11-04 (`planning/plans/2026-11-04-kiss-performance.md`).
- **Firebase gets patterns, every other host gets exact paths.** The Firebase fragment is merged into `firebase.json` by hand, once. Exact paths in it would go stale at the next stylesheet edit, because the hash changes. `_headers` is rebuilt on every deploy, so exact paths there never go stale and never match a file they should not.
- **A pattern can match a file kiss did not hash**, such as a vendored `lib.deadbeef.js`. That file would be cached for a year. The writer reports such files as `lookalikes`, and the build **warns** rather than fails: the operator's decision at the 2026-11-04 pulse, "It's an optimisation rather than a critical issue".
- **Not written in dev, nor on a failed build** (the hosting extension's step). A watch re-copy renames a stylesheet without settling a build, so a file written once per settle would name the old hash until the next one. A failed build publishes nothing.
- **`'github-pages'` is silent and `'vercel'` warns.** GitHub Pages cannot be configured (it sends `max-age=600` on everything, measured), so the host implies `'none'`: a fact, not a gap. Vercel has a header encoding kiss has not written yet, so the build names it. The difference is one cell in `HOSTS`, `'none'` against `null`.
- **Host behaviour that is not yet measured** and that GUIDE.md therefore does not state: whether `_headers` or `netlify.toml` wins on Netlify when both set `Cache-Control` for a path; whether Firebase applies `regex` header rules, and in what order against `**` globs. Both are measured on deploy previews before the docs say more (`planning/plans/2026-11-04-kiss-performance.md` § Must measure).
