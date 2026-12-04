# web-scripts.js

## Responsibility

What kiss knows about third-party scripts on the web, shared by the consent manager and the launch-readiness audit, which neither owns: how a browser runs a `<script>`, which hosts store or track, what marks a page as serving Google's publisher ads, and whether a URL is on a list of hosts. Moved out of `lib/consent.js` at move 2 (`planning/plans/2026-12-02-extension-contract.md`, 2026-12-04) so that `lib/audit.js` imports no consent module.

## Public interface

- `scriptKind(type, language)` → `'classic' | 'module' | null`: how a browser runs a `<script>` with these attribute values, the HTML spec's rule as Chromium applies it.
- `matchesHost(url, list)` → `boolean`: whether a URL is on one of `list`'s hosts, and under its `path` when it has one; a `*.` host matches any subdomain.
- `TRACKER_ORIGINS`: the hosts whose scripts or frames store or track, for `consent-missing` on a site with no consent manager.
- `ADS_CMP_SIGNATURES`: `{ hosts, inline, attribute }`, what marks a page as serving Google's publisher ads.

## Depends on

Nothing. A leaf.

## Depended on by

`lib/consent.js`, which re-exports all four, so `lib/consent-gate.js` and every other consent caller import them from there unchanged; `lib/audit.js`, for the per-page read (`extractOrigins`' tracker flag, `inert`, `extractSpeed`, `extractConsent`); `lib/consent-audit.js`, for the contributed consent checks (`ADS_CMP_SIGNATURES`, `matchesHost`). `test/unit/web-scripts.test.js`; `test/unit/consent.test.js` tests them through the re-export.

## Non-obvious behavior

- **`scriptKind` is the one answer for the gate, the wiring check and the audit**, so none of them lets through a type the others would catch. Its rule was measured against Chromium 156 (`AIKB/upstream.md`).
- **The re-export keeps `lib/consent.js`'s public surface as it was**: `types/consent.d.ts` re-exports from `./web-scripts.js`, so `web-scripts.d.ts` is part of the public type closure.
