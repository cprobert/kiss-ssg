# host-adapters.js

## Responsibility

Which hosts and formats exist, and which file each one writes: the tables that the config's checks, the host writers and the audit read, in one leaf. Pure data and pure functions over it, no I/O and no state. The tables moved here from `lib/config.js` and the three host modules outright in the contract plan's move 3 (2026-12-04, M2), because the `exports` map has one entry and no site can import them; nothing a site can name moved with them (`test/integration/hosting-pin.test.js` holds the site-facing types' emitted text).

## Public interface

- `HOST_FORMATS` — the redirect formats: `netlify` (`_redirects`), `firebase` (`redirects.firebase.json`), `vercel` (`redirects.vercel.json`) and `htaccess` (`redirects.htaccess`), each `{ file, render }` with its renderer from `lib/redirects.js`. `'none'` has no row on purpose: the writer reads a missing row as "no host file". It is the single table of which redirect formats exist.
- `resolveRedirectFormats(format)` → the host encodings to emit, as a list: `[]` for `undefined`, `null` and `'none'`; a bare string or function as a list of one; an array kept in order with duplicates collapsed and every `'none'` dropped.
- `CACHE_HEADER_FORMATS` — `netlify` and `cloudflare` (both `_headers`), `firebase` (`cache-headers.firebase.json`), each `{ file, kind }`. The single table of which cache-header formats exist.
- `resolveCacheHeaderFormats(format)` → the formats to run: `'none'` dropped, a bare name or function as a list of one, `netlify` and `cloudflare` together writing `_headers` once.
- `HOST_NO_CACHE_HEADERS` — the hosts kiss has no cache-header encoding for yet (`vercel`), which the writer reports as `uncovered`. Not `github-pages`, whose headers cannot be configured at all: a fact, and silent.
- `SECURITY_HEADER_FORMATS` — the security headers' encoding per host: `netlify` and `cloudflare` (`_headers`), `firebase` (`security-headers.firebase.json`).
- `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES` — the accepted format names, derived from the two tables' keys plus `'none'`, never repeated: a name accepted in one place and unknown in the other would validate and write nothing. `test/unit/host-writers.test.js` asserts every accepted redirect name writes a host file.
- `HOSTS` — `host` → `{ redirects, cacheHeaders }`: the format each concern takes when the site names that host and leaves the concern unset. `null` in a cell means kiss has no encoding for that concern on that host yet (the writer warns); `'none'` means the host cannot be configured (silent). The five hosts are `netlify`, `cloudflare`, `firebase`, `vercel` and `github-pages`; `htaccess` is a redirects format and not a host.

## Depends on

`./redirects.js`, for the four host renderers `HOST_FORMATS` dispatches to. Nothing else.

## Depended on by

- `lib/config.js`: `HOSTS`, `REDIRECT_FORMATS` and `CACHE_HEADER_FORMAT_NAMES`, for the `host`, `redirects.format` and `cacheHeaders.format` checks and the formats `host` implies. It imports them and never re-exports them, so `types/host-adapters.d.ts` stays out of the public type closure.
- `lib/host-writers.js`: every table and both resolvers, for the dispatch.

## Non-obvious behavior

- **A table is the one list of names, and every other list is derived from it.** `REDIRECT_FORMATS` is `HOST_FORMATS`' keys plus `'none'`, and `CACHE_HEADER_FORMAT_NAMES` is `CACHE_HEADER_FORMATS`' keys plus `'none'`, so the names in the config's messages and the names the writer can dispatch cannot drift apart. The order of a table's keys is the order a message lists them in.
- **`cloudflare` is a host and a cache-header format but not a redirects format.** Cloudflare Pages reads Netlify's `_redirects`, so `HOSTS.cloudflare.redirects` is `'netlify'` and the report names the format that ran, `netlify`.
