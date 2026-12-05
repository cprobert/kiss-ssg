---
branch: feat/finish-phase-4
base: main
status: closed
opened: 2026-12-04
consolidated: 2026-12-05
scope: lib/**, test/**, types/**, AIKB/**, scripts/**, planning/**, examples/**, src/**, plugins/kiss-ssg/skills/**, CHANGELOG.md, CLAUDE.md, GUIDE.md, llms.txt, README.md, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, .claude/skills/branch-pulse/**, CONTRIBUTING.md
---

# Session — 2026-12-04: Finish Phase 4

## Intent (captured at /branch-open)

**Objective:** Finish Phase 4 of the roadmap on one branch, so `main` meets its exit as settled on 2026-12-04 (`460d4ac`) and is publishable. The branch takes Dependabot #18 first, then four moves: the contract written down, audit checks as contributions, redirects, cache headers and security headers as host adapters, and model schemas.

**Success criteria:**

- [ ] **Slice 0, Dependabot #18:** `ws` is at 8.23.0 or later in `package-lock.json`, taking PR #107's bump, and the alert closes on merge. `npm audit` is clean. The fleet is identical, and the entry says whether any site runs a `ws` below the floor.
- [ ] **The core row, first commit:** Phase 5's `@kiss-ssg/core` row names `integrity.js` and `aikb.js` (the operator, at this open).
- [ ] **Design first, every move:** each move has a dated section in `planning/plans/2026-12-02-extension-contract.md` and a fresh-context adversarial critique before its code. The findings are logged in that section.
- [ ] **The contract is written down:** `AIKB/extensions.md` states the contract as built: every slot, its shape and its rules, and the validation interface that config and model schemas share. Commands, agent lines and dependencies are named as reserved to Phase 5.
- [ ] **Audit checks are contributions:** core's audit reaches consent only through the contract. `lib/audit.js` imports no consent module, and the consent checks are contributed by the consent extension.
- [ ] **Host adapters:** redirects, cache headers and security headers are behind the contract. `lib/config.js`, `lib/build-finish.js` and `lib/kiss.js` reach them only through it, except the public renderer exports, which stay as they are. `lib/cache-headers.js` no longer reads the consent extension's state directly.
- [ ] **Model schemas:** a page may name a schema for its model, checked through the shared validation interface. A bad record fails with its file and field. Any Standard Schema implementation is accepted, and no schema library becomes a dependency. GUIDE, one `llms.txt` index line (paid for by a cut: the file is at 15983 of 16000), README, types and the skill that would use it are updated, with a row in `test/unit/skill-coverage.test.js`.
- [ ] **Clean room for schemas:** a fresh sub-agent, given only the packed tarball and the docs a user reads, adds a schema to a site in an empty folder and reaches a passing `kiss-ssg check`. It reports every place it had to guess.
- [ ] **The exit test holds:** `lib/kiss.js` imports no module outside Phase 5's core row, and every feature is reachable only through the contract, bar the two exceptions the amendment carries (the image index, and the packages report bits).
- [ ] **Fleet identical at each move:** all ten sites, from the base and the branch. First, the `Reached:` line learns to show redirects and cache headers, so a verdict says whether a site reached the moved code. The measured reach today: a1k9training and oxford-medical write redirects, five sites set a host, pro-plumbing turns cache headers off, and no site sets security headers.
- [ ] **Nothing a site sees changes, for the three moves:** report JSON, build output and the public exports are unchanged. Examples are identical from the base and the branch.
- [ ] **Independent review:** Codex at each move's first slice and at the close, under the operator's stop rule.
- [ ] **Operator's own look:** at least one look per move, the operator's own (phone if away from the desk).
- [ ] **Gates green:** `npm run gates` at the close, and CI green on the PR's four legs.

**Non-goals / out of scope:**

- Phase 5's package split, and the two exceptions carried to it.
- Specifying the reserved slots (commands, agent lines, dependencies).
- Issues #109 (the minifier and malformed markup) and #110 (an empty models folder): both were reported 2026-12-02, and neither is Phase 4.
- `/kiss-publish`, which stays the operator's act after merge.
- Moving the site's index files, which are core by the amendment.

**Impact surface:** public API — model schemas add a page option and a validation rule a site can see; the other three moves are engine internals with nothing a site sees changed. Proposed bump at the close: a minor, 2.22.0, with an `### Upgrading` note.

**Expected shape:** between — the four moves are known and ordered; each move's design is found at its own critique, as the earlier moves were.

**Assumptions:**

- `ws` is a runtime dependency at a vulnerable version, and PR #107 is open (measured: `gh api …/dependabot/alerts/18`, `gh pr view 107`, 2026-12-04).
- `lib/kiss.js` re-exports five redirect renderers and three cache-header renderers as public API (measured: its import block, 2026-12-04).
- The contract's slots are `config`, `provides`, `helpers`, `pageChecks`, `pageFacts`, `steps`, `report` and `pageOptions`. `pageOptions` validates a page option at registration. No slot validates a config value or a model record (measured: `lib/extensions.js` typedefs, 2026-12-04). So the shared validation interface is design work, not transcription (inferred).
- `llms.txt` is 15983 characters against a 16,000 cap (measured: its length and `test/aikb.test.js:95`, 2026-12-04).
- No consuming site sets security headers (measured, by a grep of each fleet router and site config, 2026-12-04). Packages-site's config was not read this way. So the security-header move's fleet evidence is identity without reach, plus tests (inferred).
- Audit's consent checks and cache headers' consent reach are the only cross-feature reaches these moves must close (inferred from the consent log's open list, not re-measured).

**Delegation convention:** one session implements. Fresh-context agents do the design critiques, the changelog check and the clean room, and report without committing. No agent commits; the operator's diff review is the checkpoint.

**Independent review:** Codex, at each move's first `lib/` slice and at the close. The operator's stop rule applies: act on any P1/P2 until a round has none. The threat model: a regression a site can observe (output, report, errors, public exports, a config that stopped resolving), or an engine correctness defect in the branch's diff. Findings outside the diff are recorded, not chased.

**Contract:** `planning/plans/2026-12-02-extension-contract.md`, amended in place with a dated section per move.

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-04, slice 0: the `ws` floor reaches the sites (the operator's choice).** All ten fleet sites lock `ws` 8.21.3 to 8.22.1 through `livereload`'s `^8.4.3`, so PR #107's lockfile bump alone would have fixed this repository and no site. kiss now declares `ws ^8.23.1` itself (`0476cc7`), and `runtimeDeps` is re-recorded from 21 to 22 (`c6c830b`). Measured on k9-solutions' lockfile with a packed tarball: from `main`, `ws` stays 8.21.3 and npm audit flags it; from the branch, it resolves to 8.23.1 with 0 vulnerabilities.
- **2026-12-04, scope widened to `.claude/skills/branch-pulse/**`.** The fleet tool's `Reached:` line learns redirects and cache headers, and the pulse skill's fleet paragraph lists the features that line names, so it moves with it.
- **2026-12-04, move 2 widened: the audit itself becomes an extension (the operator's choice).** Phase 5 gives the audit its own package, so by the exit the audit is a feature reachable only through the contract, not only the consent checks inside it. The criterion "audit checks are contributions" is met by more than it names: `lib/launch-audit.js` holds the audit's config, per-page read, step and two report sections, and consent contributes its eight checks.
- **2026-12-04, a third exception carried to Phase 5 (the operator's choice).** The audit's one per-page read still extracts the consent manager's markup, and the consent extension reads it off `page.audit`. Neither is an import; splitting the read would move consent's facts and add a second read per page. The roadmap's exit names it (`fd8306d`), so the exit-test criterion reads "bar the three exceptions".
- **2026-12-04, scope widened to `CONTRIBUTING.md`.** Its audit-check checklist names where a check is decided, which move 2 changed for a contributed check.
- **2026-12-04, the branch closes after move 2 (the operator's choice, against Claude's recommendation to finish here).** The operator's reason: "Review it in two parts" — the PR was already 75 files and +3,286 lines. This branch delivers slice 0, the core row, move 1 (the contract written down, the shared validation interface) and move 2 (the audit as an extension, consent's checks contributed), plus move 3's critiqued design. Move 3 (hosting) and move 4 (model schemas) become the next branch, which starts from the design already in the contract plan. The criteria for moves 3 and 4, the schemas clean room and the exit test are this branch's **out** items. Version: patch 2.21.3, the operator's choice (the proposal).
- **2026-12-04, the look criterion, settled at the close.** Every pulse-time look on moves 1 and 2 went to the advisor at the operator's choice; at the close the operator kept the criterion and looked: the written contract, `## The contract` in `AIKB/extensions.md`, "Looked: it's right".

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-12-04, pulse 1** (after slice 0 and move 1's first two slices, at `3859f04`).
  - **Slice 0, Dependabot #18: met.** The evidence is the probe and the gates:
    - k9-solutions' own lockfile, installing a packed tarball, resolves `ws` 8.23.1 from the branch and keeps 8.21.3 from `main`, with npm audit at 0 against 1 flagged;
    - `npm run gates` passed test, lint, typecheck, pack and budgets. Format failed only on an uncommitted plan edit made during the run, fixed before its commit.
    - `test/integration/run-dev.test.js:244` connects a WebSocket client to the livereload server on 8.23.1.
  - **Slice 0's fleet run** (base `main` 460d4ac). The branch side moved from `c6c830b` to `e25ad96` during the run, because it packs `HEAD` per site; every ref carries the floor and none changed `lib/`. Each verdict:
    - `Fleet check: a1k9training, main (460d4ac, 2.21.2) against HEAD (c6c830b, 2.21.2): identical.` `- Reached: base 20 page(s); purge (1 stylesheet(s)), {{image}} (447 variant(s), all from the cache: no encode); branch the same.`
    - `Fleet check: k9-solutions … identical.` `- Reached: 11 page(s); {{image}} (36 variant(s), all from the cache: no encode)` both sides.
    - `Fleet check: pro-plumbing … identical.` `- Reached: 7 page(s); none` both sides.
    - `Fleet check: swan-love … identical.` `- Reached: 11 page(s); none` both sides.
    - `Fleet check: oxford-medical … identical.` `- Reached: 402 page(s); none` both sides.
    - `Fleet check: diploma-msc … identical.` `- Reached: 673 page(s); purge (1 stylesheet(s))` both sides.
    - `Fleet check: learna-kiss … identical.` `- Reached: 151 page(s); none` both sides.
    - `Fleet check: medulla … identical.` `- Reached: 1148 page(s); none` both sides.
    - `Fleet check: metacarpus … identical.` `- Reached: 101 page(s); none` both sides.
    - `Fleet check: packages-site … identical.` `- Reached: 48 page(s); packages (96)` both sides.

    No build loads `ws`, which runs only in the dev server, so "identical" has no reach for this slice. Which `ws` each side installed is not compared. The ten `.env` copies were deleted from the temp folder.

  - **The core row: met** (`2fbc9fc`).
  - **Design first, move 1: met.** The design is in `2925a6a`; the critique found 2 blockers, 5 majors and 3 minors; your three choices were all the recommendations.
  - **Contract written down: not yet.** `lib/validation.js` landed (`97bfb10`), with its doc fixed after the look (`3859f04`). The pins came first: the 18 config sentences in 21 cases, passing on the base (`e25ad96`).
  - **Audit, host adapters, schemas, clean room, exit test: not yet.**
  - **Fleet reach line: partial.** `f3691e3`; its new test, red-first: `- red-first: test/unit/fleet-check.test.js failed at main (460d4ac), 2026-12-04`. Not yet run on a real site.
  - **Checks run:** `npm test` passed, 5496, after `npm run types` emitted the declaration the module's commit had skipped (`4b78a9b`). The coverage check is clean: both new modules have tests. Scope clean; 0 commits behind `origin/main`.
  - **Codex** over `main...HEAD`: "No actionable defects … The validation module is not yet integrated into runtime callers." It ran no tests.
  - **Draft PR:** you said yes. The secrets scan was clean, and #116 is open as a draft.
  - **Eyeball: looked, by the advisor**, at your request, on `AIKB/validation.md`. Both decisions are stated right; three sentences were wider than `lib/` held, fixed in `3859f04`. This does not meet the "operator's own look" criterion, so the next look goes to you first.
  - **Offer:** the two message shapes (config verbatim, model `source: path: message`). Your answer: keep.
  - **Open items:**
    - Done here: a1k9training through the new reach line, running now, to confirm it names redirects and cache headers.
    - Done here, before slice 3: the plan section records that each resolver runs its schema through `validateSync` itself, rather than the registry running a `ConfigKey.schema`. Tests and `responsive-images.js:166` call `resolvePurge` and `resolveImages` directly and would lose the checks otherwise.
  - **Decision: continue** with move 1, slice 3.

- **2026-12-04, pulse 2** (after move 1, at `73206d3`).
  - **The open items from pulse 1: done.**
    - a1k9training through the new reach line: `- Reached: base 20 page(s); purge (1 stylesheet(s)), {{image}} (447 variant(s), all from the cache: no encode), redirects (16 rule(s)), cache headers (2 file(s))`, the same on the branch.
    - The plan records that each resolver runs its own schema (`ee914db`).
  - **Contract written down: met.**
    - `AIKB/extensions.md` has a `## The contract` section (`be74abd`), narrowed by the look (`73206d3`).
    - The shared validation interface is `lib/validation.js`. `assets.purge`, `assets.images` and `packages` check through it (`e5ca329`), and the 18 sentences are unchanged: `extension-config-messages.test.js` passes before and after.
    - `coreLines` was re-recorded twice in commits of their own (`7c8a17a`, `bba3c81`).
  - **Fleet for slice 3**, base `main` 460d4ac, branch pinned at `bba3c81` (all `identical`):

    | Site           | Pages | Reached                                                                     |
    | -------------- | ----- | --------------------------------------------------------------------------- |
    | a1k9training   | 20    | purge (1), `{{image}}` (447, all cached), redirects (16), cache headers (2) |
    | k9-solutions   | 11    | `{{image}}` (36, all cached), cache headers (2)                             |
    | pro-plumbing   | 7     | cache headers (1)                                                           |
    | swan-love      | 11    | none                                                                        |
    | oxford-medical | 402   | redirects (380)                                                             |
    | diploma-msc    | 673   | purge (1), cache headers (2)                                                |
    | learna-kiss    | 151   | cache headers (2)                                                           |
    | medulla        | 1148  | cache headers (2)                                                           |
    | metacarpus     | 101   | none                                                                        |
    | packages-site  | 48    | packages (96)                                                               |
    - Every site's config passes through the three resolvers. Purge, images and packages take their non-default paths on the sites the reach column names.
    - "Identical" shows that valid configs resolve the same. No site reaches a refusal sentence, so the 21 pins are the evidence for those.
    - Every site locks kiss 2.19.x, which neither side runs: not compared.
    - The `.env` copies are deleted.

  - **Codex** over `3859f04..bba3c81`: "No actionable regressions were found; tests were not run." The doc-only commits after `bba3c81` are unreviewed.
  - **CI:** all four legs pass on `be74abd` (`gh run list`: `be74abd success`). `npm test` passed, 5500, on slice 3.
  - **Eyeball: looked, by the advisor**, twice, at your choice each time.
    - `AIKB/validation.md`: three gaps, fixed in `21b3ba4`.
    - The written contract: two sentences wider than measured, fixed in `73206d3`.
    - That is three advisor looks running, so move 1 has no look of yours. Asked once, you kept the criterion: "Keep: I'll look at move 2."
  - **Offer:** the `{*}` annotations on the three check functions, which `anyAnnotations` does not count. Your answer: keep.
  - **Open items:**
    - Before the exit test, done here: a list in `AIKB/extensions.md` of core's reaches outside the registry, from a grep of each feature module's importers, each tagged closed by move 2, closed by move 3, or carried to Phase 5.
    - Before move 2's design, done here: read `CONTRIBUTING.md`'s audit-check checklist, and measure the check names, their order in `CHECKS`, and how `config.js` validates `config.audit`.
    - Out until the close: your look at move 2.
  - **Decision: continue** to move 2, audit checks as contributions.

- **2026-12-04, pulse 3** (after move 2's slices 1–4, at `85e5603`).
  - **Pulse 2's open items: done.**
    - The reaches list for the exit test is slice 5, still to come.
    - `CONTRIBUTING.md`'s checklist was read before the design.
  - **Design first, move 2: met.**
    - The first critique found 2 blockers, 6 majors and 6 minors. Both blockers held against `lib/`, and the design was revised (`dc9f9ee`).
    - A second, narrower read found 0 blockers, 2 majors and 4 minors, each taken.
    - Your three choices: the audit itself becomes an extension; the coupling the read keeps is carried to Phase 5; check-only messages.
  - **Audit checks are contributions: met, wider than the criterion.**
    - `lib/audit.js` imports no consent module (`296c007`, through the new leaf `lib/web-scripts.js`).
    - Consent's eight checks are `lib/consent-audit.js`'s contribution (`5308fd4`).
    - The audit is the extension `lib/launch-audit.js`, holding its config, its per-page read through the new `outputFacts` slot, its step, and the `audit` and `thirdParty` report sections (`ceaf130`).
    - Only `lib/launch-audit.js` imports `lib/audit.js` at runtime (grep of `lib/`).
  - **Nothing a site sees changed.** The pins all pass as recorded before the move: the whole-report audit pin, the JSON-page pin, the `audit: false` pin, and 25 config pins.
  - **Fleet for move 2**, base `main` 460d4ac, branch pinned at `c8226a3`.
    - All ten sites `identical`, whole reports equal (20 "whole reports equal" lines, two per site).
    - The contributed checks are reached. Six sites' check logs carry `consent-` lines, equal in count on both sides: swan-love 1, metacarpus 1, learna-kiss 153, oxford-medical 460, diploma-msc 1450, medulla 2294.
    - The plan said the fleet could not reach them; that is corrected in the plan.
    - The `.env` copies are deleted.
  - **Example 14** through `fleet-check.mjs --entry router.js`: `identical`.
    - Reach: 5 pages, consent and cache headers (1 file).
    - Whole reports equal, and 20 files equal as bytes.
  - **Codex** over `73206d3..c8226a3`: "No actionable regressions were found in the extraction of audit behavior into the extension registry." It ran the typecheck, not the suite. The doc and test commit after it (`85e5603`) is unreviewed.
  - **Checks run:**
    - `npm test` passed, 5530, after slice 4. `test/unit/launch-audit.test.js` (7 tests) came after the advisor's look found the module untested.
    - One watcher test (`test/unit/watcher.test.js`, "logs asset events once…") timed out once under the full local suite and passed three times alone.
    - CI failed one leg at `a500d65`: ubuntu, node 24, `watch.test.js:1331`, "dispatches every kind of edit…". `c8226a3` and `e73f90b` passed all four legs.
    - Both are recorded as watch flakes and not chased, by the dev-watcher rule.
  - **Eyeball: looked, by the advisor**, at your choice. `AIKB/launch-audit.md` matches the code; `CONTRIBUTING.md`'s fork moved to step 1.
    - The same look found the missing unit test and eight doc lines naming old homes, all fixed in `85e5603`.
    - **The criterion "a look of yours per move" is unmet for moves 1 and 2.** It blocks "ready to close" and will be put to you once, then.
  - **Offer:** no list of the audit's own check ids; the test holds contributed ids to `CHECKS`, one owner each. Your answer: keep.
  - **Open items:**
    - Move 2 slice 5, done here: the written contract and the reaches list the exit test needs.
    - Out until the close: the look criterion, to be put to you as keep or amend.
  - **Decision: continue** with move 2's slice 5, then move 3.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->

# Session Reflection — 2026-12-04: Finish Phase 4 (moves 0–2, and move 3 designed)

_A Claude Code session is supervised collaboration: Claude generates, the human directs and judges. The session's quality is set by how actively the human supervised it. This reflection reads that supervision, as CPD for both._

**What we shipped:** PR #116, 2.21.3.

- **Slice 0:** Dependabot #18 as a `ws ^8.23.1` floor that reaches the sites (`0476cc7`).
- **Move 1:** the contract written into `AIKB/extensions.md`, and `lib/validation.js`, the Standard Schema reader that four config keys now check through (`97bfb10` to `73206d3`).
- **Move 2:** the launch-readiness audit as the built-in extension `lib/launch-audit.js`, with consent's eight checks contributed through a new `auditChecks` slot and `lib/audit.js` free of consent code (`dbc6060` to `0a6449c`).
- **Move 3:** designed and critiqued, not built.

The branch closed after move 2, by the operator's choice.

## Reflect — what the session was

The goal was framed sharply at the open, after a settling step the same day: the Phase 4 exit question, put to the operator as four choices with the advisor's framing (`460d4ac`). "Finish Phase 4" became four ordered moves with design-first, critique, pins, fleet and Codex at each, and the shape was **planned at the level of moves, emergent inside each**.

That served the work. Each move's real design was found by its critique, never by its draft:

- **Move 1:** a `ConfigKey.schema` the registry would run was replaced by resolvers that run their own schema, because tests and `responsive-images.js` call the resolvers directly.
- **Move 2:** routing the audit's per-page read through the HTML-only `pageFacts` slot would have dropped JSON pages from `id-slug-mismatch`.
- **Move 3:** the public type closure could not stay byte-identical, because it declares the code that moves.

Planning the moves and discovering each move's mechanism was the right split.

The objective moved once, at the end. The operator closed after move 2 to "review it in two parts" (the PR stood at 75 files, +3,286 lines). Claude had recommended finishing here, so this was the operator overriding Claude, with a reason given. It is good drift: moves 0–2 are complete, pinned and fleet-checked, and move 3 starts from a critiqued design.

## Evaluate — how the human supervised the AI

**Problem framing was the operator's strongest dimension.** Every scope fork was put to them, and each answer changed the work materially:

- slice 0 reaching the sites rather than only this repo's lockfile;
- the audit itself becoming an extension (Phase 5 gives it a package), not only its consent checks;
- the third Phase 5 exception (the audit's read of consent markup), carried rather than split;
- the Astro-shaped hosting adapters and their own package;
- four choices after move 3's critique.

The operator took Claude's recommendation each time, and the advisor shaped most of the questions. So the framing was active, but the alternatives were Claude's.

**Verification & ownership was delegated, and that is the session's main supervision finding.** The intent asked for "one look per move, the operator's own". At every pulse the operator chose the advisor: four times, with the criterion kept at pulse 2 and the advisor still chosen at pulse 3. **The intended supervision was a human look per move; the actual was the advisor's, until the close**, where the operator looked at the written contract and said "it's right".

The advisor's looks were not empty. They found:

- three sentences in `AIKB/validation.md` wider than the code;
- two contract sentences wider than measured;
- `lib/launch-audit.js` with no unit test, which the close's coverage gate would have blocked;
- eight doc lines naming old homes.

Each was a real defect the gates passed. But they are the same model family reading the same model's work.

**Pushback & steering was light and decisive where it came:**

- "Reply" (to Copilot);
- "I can't see an open pull request for 112", which caught Claude carrying a merged PR as open in three reports;
- "we need to fix the CI gates on the pull request", which caught that Claude had pushed four heads with two gates red;
- the close itself.

The CI catch is the important one. Claude's pulses had read `gh pr checks` once (pulse 2) and not again before pushing. The operator saw the red checks first.

**Iteration discipline, Claude's side:**

- **The cadence held.** Three pulses, a fleet run per move (with the branch side pinned after pulse 1 showed it drifting), Codex per move, and two critiques for move 2 and one for move 3. Every critique found something.
- **Claude repeated a lesson already in the consent log.** It ran a subset (test, lint, typecheck) before pushing, and twice missed what only the full gates or `npm run types` catch: a missing `validation.d.ts` (caught by `npm test` at pulse 1), and a stale `build-report.d.ts` with a one-line `coreLines` growth (caught by CI, on four heads).
- **Claude miscounted twice in prose:** "eight fleet sites" (seven), and a sentence count. It also asserted "the fleet cannot reach the contributed checks", which the advisor's prompt to measure disproved: six sites reach them.

**Harness leverage was high:**

- fresh-context critiques before every move's code;
- a fresh agent fact-checking the changelog, which found one sentence wider than the code;
- the advisor consulted before framing each question, and used again as the look;
- background fleet runs and Codex rounds;
- a fetch agent reading the Standard Schema spec rather than recalling it.

The miss was the operator's: the phone route the pulse skill now offers (sharpened that morning in the sweep) was never taken.

**Competency level: Active supervisor.** Every material fork was framed and decided by the operator, and two interventions caught real misses (the stale PR claim, the red CI). It falls short of Agentic engineering lead because verification of moves 1 and 2 was handed to the advisor, against a criterion the operator had just kept, and because the decisions were Claude's recommendations accepted rather than alternatives the operator brought.

## Feedback — recommendations for next session

- **Claude: run `npm run gates`, all six, before every push, and `npm run types` in every commit that touches a JSDoc block.** This is the consent log's lesson, recurring on the next branch: a missing declaration at pulse 1, and a stale declaration plus a one-line budget growth that turned CI red on four heads. A subset is not a check of what CI runs.
- **Claude: read `gh pr checks` (or `gh run list`) after every push, not once per pulse.** The operator saw the red legs before Claude did.
- **Claude: measure a count before it goes into prose, and re-measure a claim about reach before it shapes a plan.** "Eight sites" was seven, and "the fleet cannot reach the contributed checks" was false, as six sites showed. Both were written from memory of a table, not from the table.
- **Operator: take the look by phone when the advisor is the alternative.** Four advisor looks and one close-time look of yours. The pulse skill now sends the file to your device first, so try it once next branch and see whether a phone read is cheaper than choosing the advisor.
- **Operator: when you choose the advisor for the look, say why in a word.** "Away", "not my area", "trust the gates" would let the next branch's criterion fit how you actually supervise, rather than being kept and missed.
- **Process: run a second, narrow critique on every revised design before code.** Move 2's second read found two majors the first revision introduced; move 3's revision has had none. The next branch should start with it.
- **Both: the next branch starts from move 3's critiqued design.** The pins come first, including the site-facing type text, and the exit test's reaches list is already written to check against.

## Verdict — did we achieve the objective?

**Brief:** finish Phase 4 on one branch: Dependabot #18, the contract written down, audit checks as contributions, host adapters, model schemas. **Partially met, by the operator's amendment**: the objective moved to "moves 0–2 complete, move 3 designed", reviewed in two parts. That is good drift, decided with a reason.

- [x] **Slice 0, Dependabot #18:** `ws ^8.23.1` floor.
  - k9-solutions' lockfile resolves 8.23.1 (8.21.3 from `main`), and `npm audit` there goes from 1 high to 0.
  - The fleet is identical.
  - `run-dev.test.js` passes on 8.23.1 with a live-reload WebSocket client.
- [x] **The core row:** integrity and aikb added (`2fbc9fc`).
- [x] **Design first, every move (built moves):** moves 1, 2 and 3 each have a dated section and a fresh-context critique before code. Move 2 also had a second read. Findings were logged in the plan.
- [x] **The contract is written down:** `## The contract` in `AIKB/extensions.md`, with slots, rules, reserved slots, and core's reaches outside the registry. Your look at the close: "it's right".
- [x] **Audit checks are contributions (wider):**
  - The audit is the extension `lib/launch-audit.js`; consent contributes its eight checks.
  - `lib/audit.js` imports no consent module, and only `lib/launch-audit.js` imports `lib/audit.js` at runtime.
- [ ] **Host adapters:** out. Designed and critiqued (`903b08c`); the next branch.
- [ ] **Model schemas, and the schemas clean room:** out; the next branch. `lib/validation.js` is ready for it.
- [ ] **The exit test:** out until move 3 lands. The reaches list in `AIKB/extensions.md` is what it will be checked against.
- [x] **Fleet identical at each built move:** slice 0, slice 3 (branch pinned at `bba3c81`), and move 2 (pinned at `c8226a3`). All ten sites identical with whole reports equal, and the `Reached:` lines name what each reached.
- [x] **Nothing a site sees changes:**
  - the audit pin, the JSON-page and `audit: false` pins, and 24 config message cases, all recorded before the moves;
  - example 14 byte-identical from `main`.
- [x] **Independent review:** Codex at each move and over the tail.
  - Ranges reviewed: `main..3859f04`, `3859f04..bba3c81`, `73206d3..c8226a3` and `c8226a3..HEAD`, all clean.
  - `bba3c81..73206d3`, doc commits only, had no Codex round.
- [x] **Operator's own look:** at the close, on the written contract. The pulse-time looks were the advisor's, at your choice.
- [x] **Gates green:** `npm run gates` all six at the close.
  - CI green on `ffd5145` after it was red on four heads (`85e5603` to `0a6449c`).
  - Two watch-test timeouts were recorded as flakes.

**Measurable impact:**

- The audit, Phase 5's `@kiss-ssg/audit`, is reachable only through the contract.
- A feature can contribute audit checks without touching the audit.
- Four config keys share one validation path that model schemas will use.
- Every site upgrading kiss leaves the vulnerable `ws`.
- The written contract and its reaches list make Phase 4's exit checkable.

**Open:** moves 3 and 4, the schemas clean room, the exit test, and `/kiss-publish` after Phase 4 completes.
