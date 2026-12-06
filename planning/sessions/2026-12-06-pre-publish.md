---
branch: fix/pre-publish
base: main
status: open
opened: 2026-12-06
scope: lib/**, bin/**, types/**, test/**, AIKB/**, GUIDE.md, llms.txt, README.md, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/**, .claude/skills/docs-sweep/**, scripts/gates.mjs, scripts/bench.mjs, planning/**
---

# Session — 2026-12-06: Fix the known problems before publishing 2.22

## Intent (captured at /branch-open)

**Objective:** Fix every known problem left after PR #118 before `/kiss-publish` ships 2.20.0 to 2.22.x, in the operator's words "Why publish known problems?":

- the redirect stale-warning gap;
- the intermittent Linux failure of the relative-folders watch test;
- a moved-names section in the docs-sweep scanner;
- issues #109 and #110.

**Success criteria:**

- [ ] **#110:** `.pages()` over an empty models folder builds zero pages instead of failing the build, and says so in one log line. A missing folder still fails, as it does now. A test pins both cases and failed before the fix. `GUIDE.md` says it.
- [ ] **#109:** a page whose markup `html-minifier-terser` cannot parse is written unminified, with a warning that names the page and the parse error, instead of failing. Both of the issue's patterns are pinned (`<div class="a" "b">` and a tag opened twice), and the test failed before the fix. `GUIDE.md` says it.
- [ ] **The redirect stale warning:** under `cleanBuild: false`, a redirect host file an earlier build wrote and this build did not (`redirects.firebase.json` and its siblings) gets the same stale warning the cache and security header files get. The pin that recorded the gap is changed to the fixed behaviour, seen failing first.
- [ ] **The watch test:** the failing assertion of "dispatches every kind of edit under the relative folder defaults" is read, either by making the gates log show it or by reproducing it. The cause is fixed in the test or the engine. Its Known knowns entry in `AIKB/rebuild.md` is removed or rewritten to match what was found.
- [ ] **The moved-names section:** `.claude/skills/docs-sweep/scripts/scope.mjs` lists every function the branch removed from a `lib/` file, with where it lives now, and every doc line that names it beside its old file. A unit test pins it, and the docs-sweep skill reads its output.
- [ ] **Fleet:** every site is identical, main against the branch, with each `Reached:` line read. Where a fix changes a site's output (an empty fan-out, an unparsable page), the difference is explained.
- [ ] **Codex at the close.** Gates before every push, and `gh pr checks` read after it.

**Non-goals / out of scope:**

- The three Phase 5 exceptions: that is roadmap work, not a defect.
- The other intermittent dev-server process tests (`run-dev`): only the watch test is in scope, unless reading its failure shows they share a cause.
- An `allowEmpty` option or a per-page switch to turn minifying off. Each issue asked for "either"; the default behaviour fixes both issues without a new key, which the feature freeze favours.
- Publishing: `/kiss-publish` is the operator's act, after this merges.

**Impact surface:** public API. Two things a site can see now pass where they failed (#109, #110), and a stale warning is new. The proposed bump is 2.22.1, a patch with a note a site should check; the operator decides at the close.

**Expected shape:** planned for the three engine fixes and the scanner; emergent for the watch test, whose cause is unknown.

**Assumptions:**

- Measured, 2026-12-06: `lib/model-resolver.js:116` throws `Model folder empty or missing: …` for both cases, so #110 separates "empty" from "missing" there.
- Measured, 2026-12-06: page HTML is minified in `lib/kiss-page.js` through a lazily imported `html-minifier-terser` (`:24`).
- Measured, 2026-12-06: `lib/host-writers.js` has `staleHeaders` for the cache and security files (`:267`, `:335`) and nothing for the redirect files. Pinned as observed in the phase-4-exit log, slice 1.
- Measured, 2026-12-06: the watch test failed on Ubuntu on `a500d65`, `dec16e6` and `3e8c4a6`, each in under 400 ms. The gates log ends before Vitest's summary.
- Inferred: no fleet site has an empty models folder under `.pages()` or a page the minifier rejects, since all ten build today. So the fleet should be identical, which makes it evidence of no regression, not of the fixes.

**Delegation convention:** one session implements. Fresh-context agents do the changelog check and any critique. Agents never commit.

**Independent review:** Codex at the close only. This was the operator's choice, against the recommendation of a run after the first engine slice as well. Reason, the operator's word: "Credit".

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-06, why CI never shows the watch test's assertion, and a shipped defect of the same cause; the scope widens to `bin/**`, `scripts/gates.mjs` and `scripts/bench.mjs`.** The watch test did not fail on Linux (WSL Ubuntu, Node 22.23.4): 30 isolated runs, then 7 full-suite runs, 3 of them pinned to two cores. What did reproduce is the missing assertion. Through a pipe, Node's `process.exit()` drops whatever is still queued for stdout. Measured: 300,001 bytes printed then `process.exit(0)` delivers exactly 65,536 bytes, three runs in three, and with `process.exitCode` all of it. With one forced failure, `scripts/gates.mjs` through a pipe delivered 113,918 bytes, with no `fix:` line and no "gate(s) failed". CI's real failure output is larger, so the assertion falls past the cut. The same pattern is in `bin/kiss-ssg.js`: `css`, `speed`, `images`, `session`, `base`, `issue` and the `init` and `upgrade` paths print and then `process.exit()`, so `kiss-ssg css public --json | jq` on Linux is cut at 64 KB. `check`, `aikb` and `build` already set `process.exitCode`. The fix is one helper in `lib/logger.js`, which owns output, that waits for stdout and stderr to drain and then exits. `bin/`, `gates.mjs` and `bench.mjs` call it. The watch test's own cause then waits for its next failure, which will now print in full.
- **2026-12-06, Dependabot alert #19 joins the branch (within its theme: no known problem ships).** `minimatch` 11.0.6 to 11.0.9 has a low-severity cache-key bypass; this repo's lockfile held 11.0.8, reached through `glob` 14 (a runtime dependency) and `eslint`. `npm update minimatch` moved the lockfile to 11.0.10, the patched version; `npm` reports 0 vulnerabilities. A consuming site was already resolving 11.0.10 on a fresh install, since kiss's lockfile does not ship and `glob`'s range takes the newest; one whose own lockfile holds 11.0.8 moves only on its own update, which the changelog note says.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-12-06, pulse 1 (opened after #110 `d9d6609`, #109 `c2e777a` and the stale warning `208f5dd`; written after the advisor's fixes `8ebb5dc`, the minimatch Amendment `174f5b5`, the scanner `897d6e4` and the exit fix `e857462`).**
  - **Trajectory:** 0 commits behind `origin/main`. `scope-check` exit 0 after the Amendment widened it to `bin/**`, `scripts/gates.mjs` and `scripts/bench.mjs`.
  - **Criteria:**
    - #110: met. Empty folder → no pages, one `info` line; missing → `Model folder not found`. Red-first `test/integration/lifecycle.test.js` failed at main (d0c7296).
    - #109: met after the look. The page is written unminified with `<buildTo> (<view>) is written unminified: …`. The fan-out pin failed on the view-only wording, and red-first `test/integration/minify-page.test.js` failed at main. GUIDE says which tag to fix and drops a false claim that a bad inline script fails the build (measured: it minifies).
    - The stale warning: met. Red-first `test/unit/host-writers.test.js` failed at main. The hosting pin's red-first PASSED at main, because the script swaps the test file and not the fixture, so it proves nothing; its evidence is the failing run on the branch before the fix. Real-engine pins: a site-owned `src/assets/_redirects` built twice into one kept folder is never named (passes at main, a guard), and an earlier build's `_redirects` is named once the aliases are gone (failed at main).
    - The watch test: partly met. The assertion was never read because `process.exit()` cut CI's piped gates output, now measured and fixed (Amendment). The test itself did not fail on Linux: 30 isolated runs, 7 full-suite runs, 3 of them on two cores. Its cause waits on the next red leg, which will now print in full, with `rebuilds` in the assertion's message.
    - The moved-names section: met. `moved-names.mjs` with 5 unit tests (red-first failed at main). Run on the phase 4 exit tree before its fixes, it lists three of the five stale lines a review found; the other two named no function, which the skill says.
    - Fleet: identical, ten sites, main (d0c7296) against `72d6381`, two at `174f5b5`. It compares reports, summary lines and file hashes, not log lines, and builds fresh clones, so it cannot see a warning or a `cleanBuild: false` folder: the real-engine pins carry those. No `.env` copy left.
    - Codex: at the close (the operator's choice, "Credit"). No independent review has read the engine slices yet.
  - **CI:** green on `72d6381`, `988660f`, `174f5b5` and `897d6e4`; `76d4436` pending.
  - **Eyeball: looked, by the advisor.** The look went to the operator first, naming the #109 warning and GUIDE's paragraph; the operator answered "Can't look: advisor". It was not fine, and every finding was fixed in `8ebb5dc`: the warning named the view, not the page; nothing said what to do; `AIKB/kiss-page.md:30` still said minify errors rethrow. It also asked for the real-engine stale pins, and for `5fc2334` to be read: it only raised `waitFor`'s timeout from 5 s to 10 s, which cannot explain a failure in under 400 ms.
  - **Also done:** four Vite dev servers of the operator's other projects were stopped, the operator's choice, after timing tests failed under their load (CPU 69% → 22%).
  - **Open items:**
    - Asked at the close: the changelog's 2.22.1 entry, a patch with a note (the open proposed it). It must say that piped command output was cut at 64 KB on Linux.
    - Done at the close: Codex over the branch.
    - Out, named: `scripts/check-staged-format.mjs` still ends with a bare `process.exit(1)` after a short file list. It is outside the scope, and the pre-commit hook's output is small.
  - **Version:** 2.22.1, a patch, the operator's choice as recommended.
  - **Offer:** widening into `bin/` for the exit fix. The operator answered "Keep".
  - **Decision: ready to close** once CI is green on `76d4436`.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
