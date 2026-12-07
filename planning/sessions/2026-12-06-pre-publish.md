---
branch: fix/pre-publish
base: main
status: closed
opened: 2026-12-06
consolidated: 2026-12-07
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
- **2026-12-06, after the close: Copilot's review of `e9fa65c`, four findings, all fixed (the operator: "There's a PR review for you").**
  1. The moved-names file match skipped a sentence ending on the file (`lib/build-finish.js.`): the lookahead now refuses only a word character, or a dot followed by one.
  2. A whole-module rename showed as a rename with no removed line, so every moved function was missed: the scanner's diff now runs with `--no-renames`.
  3. The repository's own `.claude/skills/` were not searched, though SKILL.md said the skills were.
  4. `llms.txt` still said HTML is minified in every production build. Its `.generate()` line now names the unparsable fallback, paid for by two cuts within the cap: "(staged, discarded)" on the `check` line, and the four repeated `(options, callback)` on the sitemap line. `llmsTxtChars` went 15,978 → 15,967.

  An integration pin (a `git mv` of a whole module, a repository skill, a sentence end) and a unit pin failed before the fix. Codex and the changelog check had both passed this code.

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

# Session Reflection — 2026-12-06: Fix the known problems before publishing 2.22

_A Claude Code session is supervised collaboration: Claude generates, the human directs and judges. The session's quality is set by how actively the human supervised it. This reflection reads that supervision, as CPD for both._

**What we shipped:** 2.22.1 on PR #120 (`f5490ea`):

- #110 (`d9d6609`);
- #109 (`c2e777a`, `8ebb5dc`);
- the redirect stale warning (`208f5dd`);
- the moved-names scanner (`897d6e4`);
- piped command output no longer cut at 64 KB on Linux (`e857462`);
- `minimatch` 11.0.10 (`174f5b5`).

The watch test's cause is still unknown, but its next failure will print in full.

## Reflect — what the session was

The operator opened this branch on a principle: "Why publish known problems?" The brief was planned for four items and emergent for the watch test, and the emergent one paid most. Chasing why the watch test's assertion was never visible led to a measured Node behaviour, `process.exit()` dropping piped output past 64 KB on Linux. That was also a shipped defect in eleven `kiss-ssg` commands, which no issue had reported. Two items joined mid-branch, both as Amendments within the theme: Dependabot alert #19, surfaced by a push, and the `bin/` exit fix.

## Evaluate — how the human supervised the AI

**Problem framing: strong, and principled.**

- The operator turned "Left open for later" into "fix before publishing".
- They took #109 and #110 into the branch when asked, applying their own principle consistently.
- They chose Codex at the close only, with a reason ("Credit"). It was recorded, and the close's reviews covered the branch.

**Verification & ownership: mixed again.**

- The pulse's eyeball went to the advisor, the operator answered "Can't look: advisor". The advisor's look earned its keep:
  - the #109 warning named the view, which every `.pages()` record shares, not the page;
  - nothing told the reader what to do;
  - the stale warning had no real-engine pin for a site's own `_redirects`.
- Claude's own checks caught two of its own slips:
  - the first moved-names version matched `cache-headers.js` inside `cache-headers.json`;
  - a GUIDE example guessed `public/about.html` until a real build printed `./public/about.html`.
- The fresh-context changelog check again found nothing false and four sentences too wide. "A tag opened twice" was wrong about `<p><p>`, which parses; that wording had passed every review until then, GUIDE included.

**Pushback & steering: the operator steered on environment, not code.** Stopping four Vite dev servers ("Stop all four") ended a run of timing-test failures under load: CPU went from 69% to 22%. Claude asked rather than killing them, per CLAUDE.md, and the operator chose more than the recommendation.

**Where supervision was intended vs actual.** The open promised Codex at the close, and the operator ran their own `/codex:review` before it as well. No independent reviewer read the engine slices between their landing and the close, by the operator's choice. The fleet, the security review and the two Codex passes all came back clean.

**Competency level: Active supervisor.** The evidence:

- the operator set the principle;
- they widened the branch when the evidence warranted it ("Keep" on `bin/`);
- they removed an environmental cause when one was named.

The look again went to the advisor.

## Feedback — recommendations for next session

- **Claude — when a test is flaky only in CI, first make its failure readable, then reproduce.** Twelve runs across two days were rerun green with no assertion read. The cause turned out to be the log, not the test, and one forced failure through a pipe on Linux showed it in a minute. Check whether the CI log is complete before chasing the test.
- **Process — a fixture-driven pin needs its red evidence from the branch, not from `red-first`.** `scripts/red-first.mjs` swaps in only the test file, so `hosting-pin.test.js` "passed at main" and proved nothing. Either teach `red-first.mjs` to carry named fixtures, or note in the pulse which run was the red one, as this branch did.
- **Claude — measure an example's text from a real build before it goes into GUIDE.** `./public/about.html`, not `public/about.html`: one probe build settled it.
- **Operator — your machine's other dev servers load the gates' timing tests.** Before `/branch-close` or a long gate run, a glance at `Get-Process node` saves a round of reruns.
- **Both — read the next red Ubuntu leg's watch-test assertion.** The fix to read it has landed; the cause is still open (`AIKB/rebuild.md`, Known knowns).

## Verdict — did we achieve the objective?

Brief: fix every known problem left after #118 before `/kiss-publish`. **Met, with the watch test's cause carried as a readable open item, not a hidden one.**

- [x] #110: empty folder → no pages and one line; missing → `Model folder not found`. Red-first failed at main.
- [x] #109: unminified with a warning naming the output path and view; both patterns, plus a fan-out, pinned. Red-first failed at main.
- [x] The redirect stale warning: unit and real-engine pins. One guard passes at main; the "aliases gone" pin failed at main.
- [~] The watch test: the assertion is now readable; 64 KB truncation measured and fixed, and the assertions carry `rebuilds`. The test's own cause is unreproduced in 37 Linux runs and stays in the Known knowns.
- [x] The moved-names scanner: 5 unit tests; it lists three of the five stale lines a review later found on the phase 4 exit tree.
- [x] Fleet: identical, ten sites (main against `72d6381` and `174f5b5`).
- [x] Codex at the close: the operator's whole-branch `/codex:review` at `970a836` and the close's run over `970a836..f5490ea`, both with no findings. Security review: nothing at confidence 8. The gates ran before every push, and CI was green on every pushed head read.

**Measurable impact:**

- Two reported issues are closed.
- Every `kiss-ssg` command delivers its whole output through a pipe.
- A known Dependabot alert is cleared.
- The docs-sweep catches a lesson that a rule in CLAUDE.md could not.

**Open:**

- The watch test's cause, on its next failure.
- Out: `scripts/check-staged-format.mjs`'s bare `process.exit(1)` after a short list.
