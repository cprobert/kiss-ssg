# hosting.js

## Responsibility

Hosting as a built-in extension (the contract plan's move 3, 2026-12-04): how the four hosting keys, `host`, `redirects`, `cacheHeaders` and `securityHeaders`, are resolved, and the formats `host` implies for a concern the site left unset. `lib/host-adapters.js` says which hosts and formats exist; this module checks a site's config against it. The settle steps that write the host files are still `lib/build-finish.js`' (`writeAliasRedirects`, `writeHostCacheHeaders`) until the plan's slice 5 moves them here.

Not here, and core's: the keys' places and their defaults (`DEFAULT_REDIRECTS`, `DEFAULT_CACHE_HEADERS` and `securityHeaders: false` in `lib/config.js`), where each resolver is called, and the site-facing type unions (`KissHost`, `RedirectFormat`, `CacheHeaderFormat`, in `lib/config.js`).

## Public interface

- `hosting` — the extension (`lib/extensions.js` registers it), with a `config` slot of four keys:
  - `host`: `null` for `undefined` and `null`; otherwise a list with each host once, in the order given. A name not in `HOSTS` throws with every host listed: `htaccess` is refused, being a redirects format and not a host.
  - `redirects` and `cacheHeaders`: anything but an object, `undefined` or `null` refused, then the block merged one level deep over `tools.defaults` (keys whose value is `undefined` dropped first, `tools.withoutUndefined`), its `format` checked, then, when `format` is `null` and `tools.resolved.host` is set, the formats that host implies.
  - `securityHeaders`: the merged value, `true` or `false`, anything else refused.

Nothing a site can name: the extension is internal, like every other in the registry.

## Depends on

`./host-adapters.js` (`HOSTS`, `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES`, the names each message lists) and `./validation.js` (`schemaOf`, `validateSync` and `throwFirst`, the way every extension's config check is run). `lib/config.js` only for its types: `defaults`, `withoutUndefined` and the resolved config arrive as the resolvers' tools.

## Depended on by

`lib/extensions.js`, which registers it, and through `resolveExtensionConfig`, `lib/config.js`'s `resolveConfig`.

## Non-obvious behavior

- **Each key resolves where its check always ran, so the throw order holds.** `resolveConfig` calls `host` inside the config literal, before `audit`, and `redirects`, `cacheHeaders` and `securityHeaders` after `fetch` and before `assets.minify`. `test/unit/hosting-config-messages.test.js` holds every sentence and which key wins when two are bad, each side of both places.
- **A format the site set is never replaced, and an implied one is never checked.** `null` is "unset" and follows `host`; `'none'`, `[]` and a writer function are the site's and stay, the same value it gave. Implied formats come from `HOSTS`, so a check could only ever pass them. A derived `[]` (`vercel`'s cache headers) or `['none']` (`github-pages`) is a decision, so the writers' "set a format" warning stays silent.
- **`host: []` is a statement, not an omission.** An empty list is truthy, so both blocks follow it to `[]`: no host files, and no warning.
- **A block that is not an object is refused** (`config.redirects must be an object like { format: 'netlify' } (received "netlify")`), `false` and an array included; `undefined` and `null` are the default. Until 2026-12-04 it was spread: `redirects: 'netlify'` spread as the string's characters, left `format` `null` and wrote no host file, silently, the fault `packages: 'scorm12'` had (the operator's choice at the branch's fourth pulse; no fleet site passed one, measured).
- **`securityHeaders: null` is refused.** It is a value given; only `undefined` takes the default `false`, which the resolver receives already merged.
- **`securityHeaders` reads `host`, not `cacheHeaders.format`**, but in the writer (`lib/host-writers.js`), not here: this module only checks the boolean.
