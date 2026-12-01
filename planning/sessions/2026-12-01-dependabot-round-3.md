---
branch: chore/dependabot-round-3
base: main
status: open
opened: 2026-12-01
scope: package.json, package-lock.json, scripts/fleet-check.mjs, test/unit/fleet-check.test.js, CHANGELOG.md, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, planning/**, CLAUDE.md, .claude/skills/**
---

# Session — 2026-12-01: Dependabot round 3 (terser, vitest)

## Intent (captured at /branch-open)

**Objective:** take Dependabot PR #103's bumps (terser 5.51.2 → 5.51.4, a runtime dependency that minifies a site's copied JavaScript; vitest and @vitest/coverage-v8 5.1.0 → 5.1.1, dev only) onto `main` with evidence that no site's output moves, and carry the two unpushed consolidation commits (`4b41898`, `4a17a57`) into the same pull request.

**Success criteria:**

- [ ] `package.json` and `package-lock.json` carry the three bumps, and nothing else moves in the lockfile beyond their own trees
- [ ] `npm run gates` green, and CI green on all four legs (Ubuntu and Windows, the Node floor and 24)
- [ ] fleet: a1k9training (ships JavaScript, minified outside dev) built from `main` and from this branch, identical, or each difference explained
- [ ] a `CHANGELOG.md` entry and the version bump `/branch-close` proposes
- [ ] Dependabot closes #103 once its bumps are on `main`

**Non-goals / out of scope:** publishing (2.19.1 stays unreleased until 2.20, the operator's choice); any other dependency; Phase 4.

**Impact surface:** engine internals — terser runs in every non-dev build that copies JavaScript; nothing in the API changes.

**Expected shape:** planned — two prior rounds set the route.

**Assumptions:**

- terser is used only by `lib/asset-minify.js` (measured: `grep terser lib/*.js`, 2026-12-01).
- #103 is mergeable and its CI passed, but on two legs: it predates Node 24 in CI (measured: `gh pr view 103`, 2026-12-01).
- a1k9training ships one JavaScript file from `src/assets` (measured: `git ls-files`, 2026-12-01).
- The two consolidation commits change only `CLAUDE.md`, one ritual step, `retired.md`, four log stamps and `planning/budgets.json` (measured: `git show --stat`, 2026-12-01).

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-01 — vitest to 5.1.2, not #103's 5.1.1.** vitest and @vitest/coverage-v8 5.1.2 were published on 2026-11-25, after #103; dev-only, a patch apart, so this round takes the newest, as Dependabot would now, and #103 closes as superseded. `@vitest/coverage-v8` 5.1.2 pins `vitest` to exactly 5.1.2, so `npm update` left both at 5.1.0 ("up to date"); `npm install -D vitest@5.1.2 @vitest/coverage-v8@5.1.2` moved the pair and set their ranges to `^5.1.2`. Of every package the lockfile moved, terser alone is not marked `dev` (measured, a script over both lockfiles); `npm audit --omit=dev`: 0 vulnerabilities.
- **2026-12-01 — corrections to the entry above, found by the advisor's read at the first pulse.** (1) "Published after #103" is false: both vitest packages' 5.1.2 were published on 2026-11-25 and #103 opened on 2026-11-27, and Dependabot still chose 5.1.1; `dependabot.yml` sets no cooldown, so why is not established. The operator, told this, chose to keep 5.1.2 (reason: "the newest patch is fine": dev-only, gates green on it). (2) "pins vitest exactly, so `npm update` left both" is not established: a dry run naming both packages still said "up to date". (3) The Intent's assumption that terser is used only by `lib/asset-minify.js` is wrong: `html-minifier-terser` (`lib/kiss-page.js`, `minifyJS: true`) runs it over each page's inline scripts too (`npm ls terser --all`: both, deduped to 5.51.4). The fleet check covered both routes on a1k9training: its `site.js` went from 12,441 to 5,457 bytes, and one page carries an inline `<script>`; both builds identical. `8db43e2`'s message was corrected before any push (now `c501afd`).
- **2026-12-01 — cross-spawn, the critical in the full audit (the operator's choice: fix it here).** `npm audit` (not only `--omit=dev`) reported 1 critical, cross-spawn 7.0.6 (command injection on Windows when spawning batch files, GHSA-ghv9-86vm-4v8m), pulled in by eslint, dev-only; `main`'s lockfile has it too. `npm audit fix` moved cross-spawn alone to 7.1.2 (dev); `npm audit`: 0 vulnerabilities. Node floor: vite 8.4.0 and rolldown 1.3.4 need `^20.19.0 || >=22.12.0`, vitest 5.1.2 `^22.12.0 || …`, all inside `.nvmrc`'s 22.23.4; the floor itself runs at CI on the PR.
- **2026-12-01 — the stragglers, cleaned up here (the operator's choice: "this is the cleanup branch, so let's clean up properly").** (1) `scripts/fleet-check.mjs` deletes every `.env` it copied into its kept out-folder (`site/` and `site-pristine/`) when it finishes: a CMS fleet run left three copies per site to delete by hand, three times on 2026-11-30. (2) Issue #90's "did you mean `<name>.json`?" message joins the roadmap's Phase 4 beside its convention half, so it cannot drift. Scope widened to `scripts/fleet-check.mjs` and its test. Outside this repository, at the same choice: the five merged sites' checkouts moved to their base and pulled; the 16 `kiss-fleet-*` folders and the scratch site builds deleted from Temp (no `.env` in any, checked).
- **2026-12-01 — the terser floor raised to `^5.51.4` (the operator's choice), from the changelog check.** The fresh-context agent (Step 4a) marked the draft's "moves from 5.51.2 to 5.51.4" WIDER: Dependabot moved terser in this repository's lockfile only, `package.json` still asked for `^5.51.2`, and a site never sees kiss-ssg's lockfile, so upgrading would have moved no site. It also marked "outside `--dev`" WIDER (both routes key on the config's `dev`, `lib/assets.js:278`, `lib/kiss-page.js:457`; "dev mode (`kiss-ssg dev`)" is exact), and "a real site" honest but better as "one real site (20 pages, 571 files)"; it held the omission of the dev-only bumps and "Nothing for a site to change". The range is now `^5.51.4`, the version the fleet check built with, and the entry was rewritten to all three verdicts. Gates green; `npm audit`: 0.
- **2026-12-01 — the glob floor raised to `^14.0.6`, the same class as terser's.** A Dependabot alert on a1k9training (medium, glob `>= 13.0.5, <= 14.0.5`: `ignore` patterns lack the brace-expansion limit the pattern has; fixed in 14.0.6) traced to the glob kiss-ssg brings into a site: kiss-ssg asked for `^14.0.4`, so each site's own lockfile decided, and k9-solutions, medulla, metacarpus and pro-plumbing resolved 14.0.4, learna-kiss 14.0.5 (measured, `npm ls glob` in each, 2026-12-01). kiss-ssg itself already resolved 14.0.6. The range is now `^14.0.6`; the changelog entry says so; the fleet check is re-run.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-12-01** — first pulse, after the bumps and the cross-spawn fix (`c501afd`, `c7e8a86`); 0 commits behind `origin/main`; `scope-check` exit 0; no `lib/` or `bin/` change, so no draft PR and no independent review owed. **Criterion 1 (lockfile):** met: terser is the only moved package not marked `dev` (a script over both lockfiles); `npm audit`: 0 vulnerabilities, full tree. **Criterion 2 (gates, CI):** partial: `npm run gates` green after each change; CI waits for the PR. **Criterion 3 (fleet):** met: a1k9training, `main` (`4a17a57`) against `8db43e2`, identical (20 pages, 571 files, whole reports equal), with both terser routes exercised (`site.js` 12,441 → 5,457 bytes; one page's inline script). **Criterion 4 (changelog, version):** not yet; version decided: **patch 2.19.2** (the operator's choice; stays unreleased with 2.19.1 until 2.20). **Criterion 5 (#103 closes):** not yet, after the merge. Close's finders: the docs-sweep trigger (`package.json`) is ranges only, `files` and `engines` untouched, no doc stale; the corpse rows are the long-standing ones, none from this branch; `budgets --check` exit 0. **Eyeball: looked, by the advisor** — the operator could not look now. Not fine as written: the Amendment's reason for 5.1.2 was false (5.1.2 predates #103), the terser assumption missed `html-minifier-terser`, and a causal claim was inferred; all corrected (Amendments, `c501afd`'s message), and the full audit's cross-spawn critical fixed at the operator's choice. **Offer: keep** (vitest 5.1.2), re-asked once the false premise was found: keep, reason pending. **Open items:** the operator's reason for keeping 5.1.2 (asked); CI on all four legs (at the close's PR); local `main` two commits ahead of `origin/main`, carried by this branch, needs resetting after the merge (command given to the operator). Decision: ready for `/branch-close` once the reason is answered or recorded as none given.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
