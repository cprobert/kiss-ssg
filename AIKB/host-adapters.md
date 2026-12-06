# host-adapters.js

## Responsibility

Which hosts and formats exist, and which file each one writes: one **adapter** per host, and per format that is not a host, from which every table the config's checks (`lib/hosting.js`), the host writers and the audit read is derived. Pure data and pure functions over it, no I/O and no state. A host that reuses an encoding kiss already writes is one adapter, plus its name in the site-facing unions in `lib/config.js` (`KissHost`, `RedirectFormat`, `CacheHeaderFormat`); a new kind of file also needs its renderer and the writer's branch for it in `lib/host-writers.js`, which knows `headers-file` and Firebase's fragments by name. The tables moved here from `lib/config.js` and the three host modules outright in the contract plan's move 3 (2026-12-04, M2), because the `exports` map has one entry and no site can import them; nothing a site can name moved with them (`test/integration/hosting-pin.test.js` holds the site-facing types' emitted text), and `test/unit/host-adapters.test.js` holds every derived table to the value it had as a literal.

## The adapters

`ADAPTERS` (exported for `test/unit/host-adapters.test.js`, which checks each adapter says everything a table needs, since nothing checks one at load) has six, in the order every derived table and every config message lists names: `netlify`, `cloudflare`, `firebase`, `vercel`, `htaccess` and `github-pages`. Each says, per concern (`redirects`, `cacheHeaders`, `securityHeaders`):

- **an object** when kiss writes it, carrying the **format name** the report and the messages use, apart from the adapter's own name: `cloudflare`'s redirects are `{ format: 'netlify' }`, because Cloudflare Pages reads Netlify's `_redirects`. Only an adapter whose concern names its own format (`format === name`) adds a row to that concern's format table;
- **`'none'`** when the host cannot be configured at all (`github-pages`): a fact, and silent;
- **`null`** when kiss has no encoding there yet (`vercel`'s cache and security headers): the writer reports it as `uncovered` and the build warns;
- **absent** on an adapter that is not a host (`htaccess`, `host: false`), which is a redirects format and nothing else.

## Public interface

- `HOST_FORMATS` — the redirect formats: `netlify` (`_redirects`), `firebase` (`redirects.firebase.json`), `vercel` (`redirects.vercel.json`) and `htaccess` (`redirects.htaccess`), each `{ file, render }` with its renderer from `lib/redirects.js`. `'none'` has no row on purpose: the writer reads a missing row as "no host file". It is the single table of which redirect formats exist.
- `resolveRedirectFormats(format)` → the host encodings to emit, as a list: `[]` for `undefined`, `null` and `'none'`; a bare string or function as a list of one; an array kept in order with duplicates collapsed and every `'none'` dropped.
- `CACHE_HEADER_FORMATS` — `netlify` and `cloudflare` (both `_headers`), `firebase` (`cache-headers.firebase.json`), each `{ file, kind }`. The single table of which cache-header formats exist.
- `resolveCacheHeaderFormats(format)` → the formats to run: `'none'` dropped, a bare name or function as a list of one, `netlify` and `cloudflare` together writing `_headers` once.
- `HOST_NO_CACHE_HEADERS` and `HOST_NO_SECURITY_HEADERS` — the hosts whose cell is `null` for that concern (`vercel` for both), which the writers report as `uncovered`. Not `github-pages`, whose headers cannot be configured at all: a fact, and silent.
- `SECURITY_HEADER_FORMATS` — the security headers' encoding per host that has one: `netlify` and `cloudflare` (`_headers`), `firebase` (`security-headers.firebase.json`). Built field by field (`file`, `kind`), so a cell's other fields stay out of it.
- `SECURITY_HEADER_NOTICES` — by format, what a person still has to do with the file once it is written, from the cell's `notice`: `firebase`'s "merge security-headers.firebase.json into firebase.json…" sentence, which the hosting extension's step logs as a notice. It moved here from a literal `formats.includes('firebase')` in the step (the contract plan's move 3, slice 5c), with its sentence and its place in the log unchanged.
- `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES` — the accepted format names, derived from the two tables' keys plus `'none'`, never repeated: a name accepted in one place and unknown in the other would validate and write nothing. `test/unit/host-writers.test.js` asserts every accepted redirect name writes a host file.
- `HOSTS` — `host` → `{ redirects, cacheHeaders }`: the format each concern takes when the site names that host and leaves the concern unset. `null` in a cell means kiss has no encoding for that concern on that host yet (the writer warns); `'none'` means the host cannot be configured (silent). The five hosts are `netlify`, `cloudflare`, `firebase`, `vercel` and `github-pages`; `htaccess` is a redirects format and not a host.

## Depends on

`./redirects.js`, for the four host renderers `HOST_FORMATS` dispatches to. Nothing else.

## Depended on by

- `lib/hosting.js`: `HOSTS`, `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES`, for the `host`, `redirects.format` and `cacheHeaders.format` checks and the formats `host` implies. `lib/config.js`, which had them until the plan's slice 4, imports no host module, so `types/host-adapters.d.ts` stays out of the public type closure.
- `lib/host-writers.js`: every table and both resolvers, for the dispatch.

## Non-obvious behavior

- **The adapters are the one list of names, and every table is derived from them.** `HOST_FORMATS`, `CACHE_HEADER_FORMATS`, `SECURITY_HEADER_FORMATS`, `HOSTS` and the two uncovered sets are built from `ADAPTERS`; `REDIRECT_FORMATS` is `HOST_FORMATS`' keys plus `'none'`, and `CACHE_HEADER_FORMAT_NAMES` is `CACHE_HEADER_FORMATS`' keys plus `'none'`. So the names in the config's messages and the names the writers can dispatch cannot drift apart, and the order of the adapters is the order a message lists them in.
- **`cloudflare` is a host and a cache-header format but not a redirects format.** Its redirects reuse Netlify's encoding, so `HOSTS.cloudflare.redirects` is `'netlify'`, the report names the format that ran (`netlify`), and `'cloudflare'` is refused as a `redirects.format`.
- **Two hosts that share a file write it once.** `netlify` and `cloudflare` both write `_headers`: `resolveCacheHeaderFormats` drops the second, and the security writer skips a host whose file another already wrote (`test/integration/hosting-pin.test.js`, the `security netlify+cloudflare` build).
