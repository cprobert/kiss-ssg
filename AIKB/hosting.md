# hosting.js

## Responsibility

Hosting as a built-in extension (the contract plan's move 3, 2026-12-04): how the four hosting keys, `host`, `redirects`, `cacheHeaders` and `securityHeaders`, are resolved, and the formats `host` implies for a concern the site left unset. Since the plan's slice 5, also the two settle steps that write the host files (`redirects`, and `cacheHeaders` with the security headers in the same run), the `cacheHeaders` report section, and the audit's `host-unset`, contributed. `lib/host-adapters.js` says which hosts and formats exist and `lib/host-writers.js` writes the files; this module checks a site's config against the first and says when the second runs.

Not here, and core's: the keys' places and their defaults (`DEFAULT_REDIRECTS`, `DEFAULT_CACHE_HEADERS` and `securityHeaders: false` in `lib/config.js`), where each resolver is called, and the site-facing type unions (`KissHost`, `RedirectFormat`, `CacheHeaderFormat`, in `lib/config.js`); where the steps run (`SETTLE_ORDER`, `lib/extensions.js`); and the report's `redirects` section, which `lib/build-finish.js`' `findRedirectChanges` assembles once per build from core fields the redirects step writes (`paths.redirects`, `paths.redirectsJson`, `redirectsFormats`, `redirectsFiles`), because its rename findings read the previous `last-build.json` before `finishBuild` replaces it.

## Public interface

- `hosting` — the extension (`lib/extensions.js` registers it), with a `config` slot of four keys:
  - `host`: `null` for `undefined` and `null`; otherwise a list with each host once, in the order given. A name not in `HOSTS` throws with every host listed: `htaccess` is refused, being a redirects format and not a host.
  - `redirects` and `cacheHeaders`: anything but an object, `undefined` or `null` refused, then the block merged one level deep over `tools.defaults` (keys whose value is `undefined` dropped first, `tools.withoutUndefined`), its `format` checked, then, when `format` is `null` and `tools.resolved.host` is set, the formats that host implies.
  - `securityHeaders`: the merged value, `true` or `false`, anything else refused.
- Its `steps`: `redirects` (`writeAliasRedirects`) and `cacheHeaders` (`writeHostCacheHeaders`), both `finalise`, moved unchanged from `lib/build-finish.js` with `warnStale`.
  - **`redirects`** runs `writeRedirects` with `writeConfig(state)` from the step context, in dev too. It records `redirectsFormats`, `redirectsFiles`, `paths.redirects` (the first host file) and `paths.redirectsJson` on core's build state, and its own `redirectsUnset`. It warns once when a build has aliases and no format chosen, and a rejection fails the build (`<redirects>`).
  - **`cacheHeaders`** runs `writeCacheHeaders` then `writeSecurityHeaders` in one latched run, with `state.site.config` and `writeRoot`. It is skipped in dev and on a build that has already failed. The cache result becomes its own `cacheHeaders`. It warns once per host with no encoding (`vercel`) and once per Firebase lookalike; for the security headers it logs a notice per header left to the site's `_headers`, a warning when no host is set or the host has no encoding, and each written format's notice from its adapter (`SECURITY_HEADER_NOTICES`: Firebase's merge notice). A failed write fails the build (`<cache-headers>`, `<security-headers>`). The files other extensions declare (`immutableFiles` from the step context: the consent client) are handed to the writer as `immutable`, so this step reads no other extension's state; the Firebase fragment gets one rule per declared pattern.
  - `warnStale` warns about kiss's redirect and header output in a kept folder (`cleanBuild: false`) that the run did not write, and never deletes it: another `Kiss` instance may share the folder. The redirects step calls it before its `none` return, so a site whose aliases are gone still hears about the files an earlier build left (2.22.1; until then only the headers were checked).
- Its build `state`: `runs` (`redirects` and `cacheHeaders`, each writer's promise, the latch that stops the nested `complete()` pattern writing twice), `cacheHeaders` (the report section) and `redirectsUnset`. Reset with the build, so a replay writes the files again.
- Its `report`: the `cacheHeaders` key, `null` when the writer wrote nothing or did not run.
- Its `auditChecks`: `host-unset`, from its own build state, which the audit hands every contribution as `extensions`. One finding naming the concerns (`cache headers`, `redirects`) that had something for a host to read and no host file chosen.

Nothing a site can name: the extension is internal, like every other in the registry.

## Depends on

`./host-adapters.js` (`HOSTS`, `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES`, the names each message lists; `SECURITY_HEADER_NOTICES`), `./host-writers.js` (`writeRedirects`, `writeCacheHeaders`, `writeSecurityHeaders`) and `./validation.js` (`schemaOf`, `validateSync` and `throwFirst`, the way every extension's config check is run). `lib/config.js`, `lib/build-state.js`, `lib/extensions.js` and `lib/audit.js` only for their types: the resolvers' tools, the step context (`writeRoot`, `writeConfig`) and the contribution's context bring what it needs of core.

## Depended on by

`lib/extensions.js`, which registers it, and through it `lib/config.js`'s `resolveConfig` (`resolveExtensionConfig`), `lib/build-finish.js`' `SETTLE_STEPS` and `reportInputs` (`collectReportSection('cacheHeaders')`), and the audit extension's step (`auditContributions`).

## Non-obvious behavior

- **Each key resolves where its check always ran, so the throw order holds.** `resolveConfig` calls `host` inside the config literal, before `audit`, and `redirects`, `cacheHeaders` and `securityHeaders` after `fetch` and before `assets.minify`. `test/unit/hosting-config-messages.test.js` holds every sentence and which key wins when two are bad, each side of both places.
- **A format the site set is never replaced, and an implied one is never checked.** `null` is "unset" and follows `host`; `'none'`, `[]` and a writer function are the site's and stay, the same value it gave. Implied formats come from `HOSTS`, so a check could only ever pass them. A derived `[]` (`vercel`'s cache headers) or `['none']` (`github-pages`) is a decision, so the writers' "set a format" warning stays silent.
- **`host: []` is a statement, not an omission.** An empty list is truthy, so both blocks follow it to `[]`: no host files, and no warning.
- **A block that is not an object is refused** (`config.redirects must be an object like { format: 'netlify' }, or { format: 'none' } for no host file (received "netlify")`; the way out is named because `false`, which used to read as the default, is the likeliest wrong value), `false` and an array included; `undefined` and `null` are the default. Until 2026-12-04 it was spread: `redirects: 'netlify'` spread as the string's characters, left `format` `null` and wrote no host file, silently, the fault `packages: 'scorm12'` had (the operator's choice at the branch's fourth pulse; no fleet site passed one, measured).
- **`securityHeaders: null` is refused.** It is a value given; only `undefined` takes the default `false`, which the resolver receives already merged.
- **`securityHeaders` reads `host`, not `cacheHeaders.format`**, but in the writer (`lib/host-writers.js`), not here: this module only checks the boolean.
- **The two steps take their config differently, on purpose.** The redirects writer gets `writeConfig(state)`, the config with `folders.build` at the write root; the cache and security writers get `state.site.config` with `writeRoot(state)` as their own `root`. The asymmetry predates the move and is kept as it was.
- **`host-unset` is recorded only when the cache writer wrote something.** `cacheHeaders` stays `null` when there was nothing hashed, so `unset` is read off a result that exists; the redirects' `redirectsUnset` is set on every run. The detail is the concerns sorted and joined, as before the move. Its id stays in `CHECKS`, and findings are sorted by `CHECKS`, so the contribution changed no finding's place.
