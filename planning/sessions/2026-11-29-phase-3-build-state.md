---
branch: refactor/phase-3-build-state
base: main
status: closed
consolidated: 2026-12-01
opened: 2026-11-29
scope: lib/**, bin/**, test/**, types/**, AIKB/**, scripts/budgets.mjs, planning/**, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, plugins/*/.claude-plugin/*.json, .claude-plugin/*.json, .claude/skills/branch-close/SKILL.md, .github/workflows/ci.yml, GUIDE.md, scripts/fleet-check.mjs, scripts/bench.mjs
---

# Session — 2026-11-29: Phase 3, a boundary inside the orchestrator

## Morning report, 2026-11-30 (the night run)

> **Where it stands, 2026-11-30 (evening):** all nine work orders are committed and pushed, the gates pass, and the fleet is identical on six of six at `4ebbb15`, with whole reports deep-equal. The last pulse entry has the evidence. `/branch-close` waits for the operator. The morning report below is kept as written. It was answered when the operator signed `coreLines` at 37,000 (`b32e8cf`).

**The run stopped at work order 3, on your `coreLines` bar, and is waiting on one decision from you.** Phase 3 cannot finish inside both of your bars: D8's 35,803 ceiling at every commit and 35,703 or fewer at the close.

- Work order 3 (the failure ledger) is implemented, verified and reviewed, but **parked, not committed**: `stash@{0}` = `5706ffc`, also saved as `scratchpad/wo3.patch`.
  - `coreLines` is 35,896 against the 35,803 ceiling.
  - The plan inferred −5 for this order and it came in at +95.
  - Work orders 1 and 2 ran +18 and +17 over their estimates.
- Measured in memory, only 17 of the +95 come back once the satellites take `state` directly. The rest is typedefs, part literals and longer names that stay.
- The costed choices are in the plan's new section, "Re-derived 2026-11-30: the `coreLines` budget, after work orders 1–3". Fable costed them and did not choose:
  - **(b) Sign one higher ceiling and close, 35,980.** Fable recommends this. Work order 3 would land with a re-record at 35,896, and the plan carries on unchanged. The projected close is about 35,880 (35,810 to 35,980, inferred), 0.5% over the baseline.
  - **(c) then (d): remove the forwarders first (about −150 lines, inferred), then stop early,** with work orders 3 to 9 in a second branch. This is the only route that keeps both of your bars, closing at about 35,651 (inferred), with D2 re-decided. Measured at HEAD: 28 `Kiss` methods are single `fn(this, …)` pass-throughs, spanning 112 lines without the blank lines between them, so (c)'s premise holds. Its −150 counts those blank lines.
  - (a) and (e) are costed and ruled out in that section.
- The section also argues both ways whether `coreLines` measures what Phase 3 is for. The coupling numbers are what its exit names. Claude read it end to end and checked its sums. The running totals add up, and the 13-line gap between the table's 35,888 and "about 35,880" is one Fable flagged itself.
- **A second, independent estimate, from Codex** (read-only; it estimated work orders 4 to 8 itself from § 1's member table and the measured costs of `ac19ef1` and `5706ffc`; `scratchpad/codex-estimate.txt`). It sits beside Fable's figures and is not merged with them:

  |                              | Fable         | Codex                                              |
  | ---------------------------- | ------------- | -------------------------------------------------- |
  | Close (I)                    | about 35,880  | about 35,899                                       |
  | Peak (I)                     | about 35,915  | about 35,943, after WO4                            |
  | Range (I)                    | 35,810–35,980 | 35,751–36,081 (an envelope, not a CI)              |
  | (c), the forwarders first    | about −150    | −109 measured in memory, about −106 with imports   |
  | (c)'s tests rewritten twice? | yes (I)       | not forced, if helpers absorb the later change (I) |

  Codex says 35,980 covers both central estimates, with a margin of 81 at the close and 37 at the peak, but not the top of its envelope, which is 101 over. If you sign (b), the number is yours. A signature with headroom above 35,980, or one re-measured after work order 4, is an option neither designer proposed.

- **Even stopping where we are needs your signature.** `npm run gates` at HEAD: test, lint, typecheck, format and pack pass; **`budgets` fails** on `coreLines` (35,802 after the fix below, against 35,704). Every route in that section ends with a signed re-record, except (c) and then (d).
- **The drive-letter fix now waits on this decision.** The a1k9training session was told it ships in 2.19.0, which needs this branch to close. If you want it out sooner, that is a choice for you, beside the options above. Until then, starting from an uppercase-drive path works around it.
- **The branch is pushed** to `origin/refactor/phase-3-build-state`, after a clean `/secrets-scan`. No PR is open, and a push to this branch runs no CI. **Work order 3 is local only:** `stash@{0}` (`5706ffc`) on this disk is its record, and the scratchpad patch can be cleared by a reboot. The scan's step 2 found security-relevant paths (`utils`, `watcher`, `staging`, `asset-copy`, `page-registry`). Whether to run `/security-review` is your call, and it is left for `/branch-close`.

**What landed, all identical on all six fleet sites (Codex coverage below):**

| Commit    | What                                       | Evidence                                                                                              |
| --------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `c1f3098` | WO0: tests pinning the start seam (9)      | pass on `main` (red-first exit 1, as wanted)                                                          |
| `96f3a26` | WO1: `start` leaves the constructor        | suite ×3, examples, dev probe from `c:\` (re-run at HEAD `85e94be`: partial 11 pages, helpers reload) |
| `ac19ef1` | WO2: the build state, staging on its parts | suite ×3; coupling 95 / 82 / 256, on § 7                                                              |
| `5706ffc` | WO3 (parked): the failure ledger           | suite ×3; 89 / 80 / 232, on § 7; fleet identical; Codex clean                                         |

- **Fleet:** six sites, main against `ac19ef1` and against `5706ffc`: 0 pages changed, 0 files differ (2,483 pages and 7,049 files each time).
- **Codex read these.** On its first read of `b70b2db` it found a P2: a linked root lost recursive discovery, which `f99966c` fixed. On every later read it found no P1/P2:
  - the drive fix's follow-up (`f99966c`, round 2);
  - the watch-path sweep (`c09f24b`);
  - the first slice (`413c6fb..ac19ef1`);
  - the parked work order 3 (`5706ffc`).

  Codex did not read work order 0, the budgets and fleet-check scripts, or the `/branch-close` step. On `c09f24b` it found the sweep had missed a sibling: `isActiveHelpersEntry` still compared with `===`. That is fixed red-first in `162a987`, with the full suite green and `coreLines` at 35,802. Codex also notes that `partialNameFor` now normalises a few odd spellings (`..` segments, mixed relative and absolute). It finds no consequence for the fleet's shapes, so the change is left as is.

- **Bench:** `msPerPage` is 2.2 against 2.5.
- **Budgets at HEAD:** privateReach 95, anyAnnotations 82, testPrivateReach 256; `coreLines` 35,802, 1 under the ceiling.

**Also yours to settle:**

1. **The night-run deviations, in the Amendments:**
   - No D8 re-record was made, because nobody could sign one. `coreLines` stayed red from work order 1.
   - The advisor's own "back under after work order 5" stop was dropped as unsound.
   - I committed work order 1 with a one-line fix to `watch.test.js`. That file was outside the work order's scope but inside the session's.
   - The pulse offer about that fix is **unanswered**.
2. **`GUIDE.md:1753` and `:2239`** still say the asset copy runs "at construction". Since work order 1 it runs at the first call. GUIDE is only in scope for D12's sentence.
3. **A comment conflict:** `_setupFolders` says a pipeline step's `KISS_BUILD` never sees the staging path; `_pipelineEnv` and `AIKB/kiss.md` say it does.
4. **Outside this branch:**
   - learna-kiss, and probably medulla, need Dom's DML-567 rate-limit fix.
   - Rotate the Orchard token that a log printed on 11-29.

**Resuming:** answer (b), (c)+(d) or something else, and I'll unpark work order 3 (with its two P3 test fixes), re-record or re-sequence as chosen, and continue. `/branch-close` and the PR still wait for you.

## Intent (captured at /branch-open)

**Objective:** Carry out the roadmap's Phase 3 (`planning/plans/2026-11-10-roadmap-to-3.0.md` § Phase 3, with its 2026-11-16 amendment). A typed build-state object replaces `Kiss`'s private fields, the lifecycle becomes named stages, construction stops doing I/O, one pass over each written page feeds the link scan, the audit and the packager, and tests move off private fields. The coupling numbers fall and no site changes, so Phase 4 has a boundary to build extensions against.

**Success criteria:**

- [ ] **Design first, approved.** A Fable subagent writes `planning/plans/2026-11-29-phase-3-build-state.md`. It covers the build-state shape, the stages and what each reads and writes, the settle steps as an ordered list, where `lib/run-state.js`'s process-wide state goes, how `new Kiss(config)` + `.complete()` keeps working under `node router.js`, the examples, `docs.js` and the integration tests once construction does no I/O (who makes the start call), where `coreLines` and `claudeMdBytes` come out or which re-record commit needs sign-off, a target for each of `privateReach`, `anyAnnotations` and `testPrivateReach`, and the work orders, sliced. A fresh-context agent critiques it adversarially, Codex reviews it, and the operator approves it. **No `lib/` edit before that approval.**
- [ ] **The coupling numbers fall to the design's bar.** `node scripts/budgets.mjs --check` at the close shows `privateReach`, `anyAnnotations` and `testPrivateReach` each below the opening values (116 / 97 / 295, measured at `5c2f2b0` on 2026-11-29, exit 0) and at or below the targets the operator approved in the design. None of the three is re-recorded upward during the branch without the operator's sign-off.
- [ ] **No other budget grows** without a re-record commit that says why, signed off by the operator. Bench `msPerPage` stays within 10% of 2.5 ms.
- [ ] **The new numbers are measured.** `scripts/budgets.mjs` measures and prints `AIKB/` bytes and the session-log count. Neither gates (operator, 2026-11-29). This lands in its own commit at the phase's open.
- [ ] **Fleet identical.** `node scripts/fleet-check.mjs` from `main` to the branch exits 0 on all six named sites (a1k9training, oxford-medical, diploma-msc, learna-kiss, medulla, metacarpus): 0 pages changed, 0 files differ as bytes. It runs after the first engine slice and again at the close, with each difference explained.
- [ ] **The two CMS sites' gate is closed before the first `lib/` slice.** learna-kiss and medulla pass `kiss-ssg check` on 2.18.1 (see Assumptions).
- [ ] **The multi-build guard stays green.** `atomic-build.test.js`'s "builds several times in one process and leaves the run state as it found it" passes throughout. Every test that asserted on a private field asserts on the build state or the report instead.
- [ ] **The gates pass.** `npm run gates` exits 0. Every new or changed `lib/` module has its `AIKB/` doc updated in the same commit, and the `CLAUDE.md` table matches.
- [ ] **The changelog check.** `/branch-close` Step 4a gains a fresh-agent check of the changelog entry against `lib/` before it is committed, and this branch's own 2.19.0 entry is the first to get it (read-back item, recurring 2026-11-16 and 2026-11-18; operator: this branch).

**Non-goals / out of scope:** No site-visible change: no config key, helper, output byte or `router.js` contract change, and `examples/`, `starter/`, `llms.txt`, `GUIDE.md` and `README.md` stay out of scope unless the design proves a line wrong. No extension contract (Phase 4). Issue #90 (`slug`/`name` defaults) is not closed here; it belongs to Phase 4 by the 2026-11-16 amendment. No new features (the freeze). No package split. Publishing 2.18.2 is the operator's `/kiss-publish` call, outside this branch.

**Impact surface:** engine internals. `lib/` changes heavily with the API unchanged. The roadmap says "2.19, internal". If the design changes anything a site can observe (the explicit start call above all), that is an Amendment and the bump becomes a minor with an `### Upgrading` note.

**Expected shape:** between. The destination is planned by the roadmap. The route (the build-state shape and the slice order) is the design's to map, and it will move as the critique and the first slices land.

**Assumptions:**

- Measured (2026-11-29, `node scripts/budgets.mjs --check` at `5c2f2b0`, exit 0): `privateReach` 116, `anyAnnotations` 97, `testPrivateReach` 295, `coreLines` 35,704, `claudeMdBytes` 37,037 (baseline 37,062). `msPerPage` is absent from `--check`.
- Measured (2026-11-29, `wc -l`): `lib/kiss.js` 2,282 lines, `lib/build-finish.js` 1,114, `lib/page-registry.js` 750, `lib/run-state.js` 191.
- Measured (2026-11-29, reading `lib/kiss.js:742` onward): the constructor does I/O. It calls `_setupFolders()`, queues the pipeline, calls `copyAssets` and starts the minifier preload, and it reads `currentRun()` there. So "construction stops doing I/O" must keep a script that never makes an explicit start call working. Inferred: the start is implicit on first use, or `.complete()` starts it. The design decides.
- Measured (2026-11-29, `npm view kiss-ssg`): npm `latest` is 2.18.1, and 2.18.2 (on `main`) is unpublished.
- Measured (2026-11-29, a Sonnet subagent's run, JSON verdicts re-read by Claude): on 2.18.1 from scratch copies of each site's HEAD, `kiss-ssg check` gave exit 0 and `ok: true` on a1k9training (20 pages), oxford-medical (402; 403 broken links), diploma-msc (672 against 673 on 11-15; 41 broken links; inferred as content drift) and metacarpus (101, intake `2026-sept`). Not measured: learna-kiss (the Orchard CMS answered `get-data` with HTTP 429 twice, the second time after a pause) and medulla (a Cloudflare challenge page). The operator chose to open the branch and close those two before the first `lib/` slice.
- Inferred: `scripts/fleet-check.mjs` has no option for the CMS recipe (a grep for `get-data`/`.env` found none). Each CMS run follows the manual recipe in the fleet memory and `planning/benchmarks/2026-11-15-phase-2-baselines.md`, and every copied `.env` is deleted afterwards.
- Inferred: every new `lib/` module costs an `AIKB/` doc and a `CLAUDE.md` table row, so `claudeMdBytes` and `coreLines` pull against the no-growth gate. The design must account for this.

**Delegation convention:** As the roadmap allocates (§ Who does what). A **Fable** subagent writes the design and the work orders. A fresh-context agent critiques the design. **Opus** subagents implement each slice from its work order, inside the paths the order names. This session briefs, reviews every diff, runs the fleet and the pulses, and makes the commits. **Agents never commit.** The operator approves the design before any `lib/` edit, and sees each slice's diff.

**Independent review:** Codex (operator, 2026-11-29) reviews the design document, the first engine slice and the close. Threat model: one site at a time, honest source files, the shapes the fleet and the examples use. Counts: P1/P2 findings inside this phase's diff. Below that, findings are listed for the operator. Code outside the scope is a new branch. Before each new round, the largest fix diff goes in front of the operator. Codex credit not yet checked.

**Contract:** `planning/plans/2026-11-29-phase-3-build-state.md` (to be written by the Fable subagent; amended in place with dated sections, never forked).

**Pulse cadence:** `/branch-pulse` after the design is approved, after each engine slice lands, after every Amendment and every Codex round, and at least once per working session. Claude offers it each time, before going on.

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

**2026-11-29: the drive-letter bug and Node 24 in CI (the operator's choice: amend Phase 3, over a separate fix branch or one after Phase 3).** The a1k9training session reported that every page fails "asset: 'favicon.ico' is not in the build" when the working directory's drive letter is lowercase (`c:\…`, how VS Code starts terminals). Reproduced on 2.18.1 (measured, 2026-11-29: scratch copy of a1k9training, `scratchpad/drive-case-probe.mjs` spawning with each spelling): `node router.js` and `kiss-ssg check router.js` both exit 1 with a lowercase `cwd` and 0 with an uppercase one. Mechanism inferred, not measured: the case-sensitive `path.posix.relative` in `lib/assets.js` `outputPaths` set against a realpath'd `C:` on the other side. Added criteria:

- [ ] A test that spawns a build with a lowercase-drive `cwd` on win32 fails at `main` (red-first) and passes after the fix. The fix covers the class, every place a path spelled from `cwd` is compared with a canonical one, not just the asset name.
- [ ] CI (`.github/workflows/ci.yml`) runs the gates on Node 24 as well as the `.nvmrc` floor (22.23.4), on both operating systems.

This is a site-visible fix: the version proposed at the close becomes 2.19.0 with a changelog note for it, and the "no site changes" non-goal now reads "no site changes beyond this fix". It lands as its own slice before the refactor's first `lib/` slice. Fixing a defect is not the refactor the design gates, so it does not wait for the design's approval. Scope adds `.github/workflows/ci.yml`.

**2026-11-29: the design is approved, with every recommendation (the operator).** The decisions D1–D12 are in the contract's "Approved 2026-11-29" section. The exit bar for `privateReach` / `anyAnnotations` / `testPrivateReach` is **0 / 70 / 0**. D12 makes one site-visible change, which adds to the drive-letter fix above: a site reading a private field such as `kiss._stack` gets `undefined` after work order 7. So `GUIDE.md` joins the scope, for the `GUIDE.md:2525` sentence only, and the 2.19.0 changelog carries an `### Upgrading` line for it. The same changelog also notes that `utils.globFiles` (public, `GUIDE.md:2241`) now spells each result from the directory as given.

**2026-11-29: fleet-check reads a `kiss-ssg build` script (the operator's choice: this branch).** This was found at the first pulse and measured there. `node scripts/fleet-check.mjs C:/Code/kiss/a1k9training --base main` exits 2 with "could not tell how … builds", because since the 2026-11-17 upgrades the site's build script is `kiss-ssg build router.js`. Every fleet check in this phase would need `--entry` on every upgraded site. Added criterion:

- [ ] `scripts/fleet-check.mjs` takes the entry from a `kiss-ssg build <script> [args]` build script. The test for it fails at `main` (red-first). Scope adds `scripts/fleet-check.mjs`.

**2026-11-29: the dev watcher's case-sensitive comparisons (the operator's choice: fix on this branch, over recording them in Known knowns, which Claude recommended; the reason: "same class as the bug". The class is the drive letter, and VS Code terminals are lowercase by default, so dev would hit it every day).** Codex's review of `b70b2db` listed pre-existing case-sensitive path comparisons in the watch path: `lib/site-helpers.js:85` (`isHelpersEntry`), `lib/partials.js:197` (`partialNameFor`) and `lib/watcher.js:253` (the asset-parent checks). It says a differing drive case makes them miss (checked by probe); a real watcher recasing has not been reproduced. Added criterion:

- [ ] Every watch-path comparison between a watched path and a configured folder is drive-case-insensitive on win32. Each has a test that fails at `main`, and `kiss-ssg dev` from a lowercase-drive working directory reloads a helper edit and rebuilds only the pages using an edited partial (measured, on a scratch copy).

Codex round 2 on `f99966c`: no P1/P2. Below the bar, for the operator: `globFiles('')` now searches the working directory, where before `b70b2db` it searched the filesystem root (by accident of the string join); `./` likewise. Left as is.

**2026-11-29: the opening gate is closed, six of six.**

- **medulla:** its `get-data` succeeded on a retry. `kiss-ssg check router.js production` on 2.18.1 exited 0 with `ok: true`, 1,136 pages audited and none of 20,936 internal references broken.
- **learna-kiss:** refused with 429 three times. The cause is Cloudflare's bot challenge in front of Orchard, which diploma-msc's DML-567 fix (#508, `31054d84`, Dom, 2026-11-27) answers with pacing and backoff in `modules/orchard/get-data.js`. learna-kiss's copy of that file has no such fix (last change `fe9961b`, 2026-11-12) and fires every type at once. With the fix's pacing and backoff applied **to the scratch copy only** (one request at a time, a 250 ms gap, backoff on 429), `get-data` exited 0 with no retries. `check` on 2.18.1 then exited 0 with `ok: true`, 151 pages (the 11-15 baseline's count) and none of 3,133 internal references broken.
- **For the operator, outside this branch:** learna-kiss, and probably medulla (which got the challenge page this morning), need DML-567 ported. The four sites share one Orchard account (the `.env` keys compared by hash).

**2026-11-29, night: the unattended run (the operator: "/goal complete phase 3. Use the advisor for advice and to check work is going well. Use codex to review at the end of a logical piece of work.").** The operator is away until morning. The rules for the run, from the advisor:

- **No questions tonight.** No `AskUserQuestion`. In pulses, the eyeball is "looked, by the advisor" and the offer is "unanswered", for the operator to answer in the morning.
- **No D8 re-record.** `planning/budgets.json` is left alone. The `coreLines` row may stay red from work order 1 until the plan's table brings it back under the baseline (work order 5, about −25, inferred). That is a deviation from D8 as approved, made because nobody can sign the re-record commit tonight. It is not the option the operator turned down ("work orders 1 to 5 as one commit"): commits, fleet checks and reviews stay per work order. The line stops if `coreLines` passes 35,803 at any point, or is not at or under 35,703 after work order 5.
  - _Corrected 2026-11-30, after work order 2 (the advisor's correction to its own rule):_ the "after work order 5" stop is dropped. It came from the plan's line table, which has run about 35 lines over in two orders (+48 against +30, +52 against +35). On the table's remaining numbers 35,801 becomes about 35,711 after work order 5 and crosses back under at work order 7, so that stop would fire with nothing wrong. Two bars stay, both the operator's: the 35,803 ceiling at every commit, and 35,703 or fewer at the close. A projected close above 35,703 is a morning-report item, not a stop, because only the operator can sign that re-record. Work order 3 has 2 lines of room. If its verified diff lands over 35,803, it is not committed alone: work order 4 runs on top and the two land together, an exit D8 itself names for 2 and 3. The running `coreLines` table:

    | After         | `coreLines` | Plan's net (I) | Actual net |
    | ------------- | ----------- | -------------- | ---------- |
    | open          | 35,701      | —              | —          |
    | WO1 `96f3a26` | 35,749      | +30            | +48        |
    | WO2 `ac19ef1` | 35,801      | +35            | +52        |
- **Operator decisions stay the operator's.** A work-order ambiguity goes to Fable to amend the contract in place. A site-visible change, a path outside the scope, or any budget going up beyond the above stops the line, and is written up, not chosen.
- **The Codex loop is capped.** Each fix diff's commit is logged here, since nobody can see it between rounds. A slice stops after two fix rounds that still return P1/P2, or when the findings change kind.
- **The finish line tonight:**
  - every work order committed;
  - `npm run gates` green;
  - the fleet check identical on all six sites;
  - Codex clean on each logical piece.

  `/branch-close`, the version bump, the changelog entry and the PR wait for the operator.

- **Extra checks:**
  - the lowercase-drive dev probe after work orders 1 and 7;
  - `start.test.js` after work order 4;
  - `boundary.test.js` seen to fail on a planted bare rename;
  - the 4,000-page bench after work order 2 and at the end.

  Fleet data comes from the `fleet-gate` scratch copies, with no new `get-data`. Implementers run one at a time.

- **2026-11-30, the operator signs the `coreLines` ceiling at 37,000.** The operator's words: "I'm happy to increase the budget to 37000". That is above both projections in the morning report (Fable's close near 35,880, top of range 35,980; Codex's close near 35,899, peak near 35,943, envelope to 36,081), so it holds the peak and the close with room. `planning/budgets.json` `coreLines` goes from 35,704 to 37,000 in its own commit. It replaces the night run's two bars (35,803 at every commit, 35,703 at the close). Work order 3 is unparked from `5706ffc` with Codex's two test-precision P3s, and work orders 4 to 9 continue as planned, each with its fleet check. The other budgets are unchanged: `privateReach`, `anyAnnotations` and `testPrivateReach` still may not grow, and each is re-recorded downward only at the close.
- **2026-11-30, the operator's answers at the pulse.**
  - **The close bar:** at `/branch-close`, `budgets.mjs --record` writes the actual `coreLines` along with the coupling budgets. 37,000 is headroom for this branch only; it does not carry to `main`.
  - **`GUIDE.md:1753` and `:2239`** ("at construction") are fixed on this branch, in work order 9 with the D12 sentence. `GUIDE.md`'s scope widens to those two sentences.
  - **The `lib/kiss.js:887` comment** (`_setupFolders`) loses its `KISS_BUILD` clause in work order 9. Measured: `_pipelineEnv` sets `KISS_BUILD: writeRoot(...)`, the staging folder while one is active (`lib/kiss.js:1044`).
  - **Work order 1's `await null` in `watch.test.js`:** kept.
- **2026-11-30, the operator accepts "captured at construction", with an upgrade note.** From work order 4 on, `lib/` modules read `config`, `logger`, `verbose` and the Handlebars environment from `state.site`, as captured at `new Kiss()`. A site that later replaces one of those instance properties wholesale is no longer seen. Mutating them still works. Measured: none of the six fleet sites, `GUIDE.md` or `examples/` reassigns any of them, and no site subclasses `Kiss` or overrides `page()`. **The 2.19.0 `### Upgrading` lines owed so far:**
  1. The instance has no `_` members; code reading one gets `undefined`, and `kiss.report().pages` is the supported list (D12).
  2. `config`, `logger`, `verbose` and `handlebars` are captured when `new Kiss()` returns: change what they contain, because assigning a new object to any of them is no longer seen. _Corrected by work order 9's implementer:_ this line first said "replace them before the first call", which is false. `state.site` is filled in the constructor (`lib/kiss.js`), so a replacement at any point after `new Kiss()` is missed. Superseded: `3f6166c` and the commit after it moved the remaining reads in `lib/kiss.js`'s methods and constructor closures to `state.site`. The one exception left is `lib/run-state.js`'s "built without complete()" line, logged through `instance.logger`. See the clean list below.
  3. `KISS_REPORT`, `KISS_AIKB`, `KISS_IMAGES` and `KISS_IMAGES_REFRESH` are read once, at `new Kiss()` (§ 2).
  4. Pages found by `.scan()`, and pages a replay re-registers, no longer pass through the public `page()`.
  5. The default asset copy, the pipeline and (in dev) the server and watcher start at the first call on the instance, or when the tick ends, not inside `new Kiss()` (work order 1).
  6. The drive-letter fix (`globFiles`, the watcher, the helpers entry, partial names).
- **2026-11-30, the operator: every settle check reads a page as kiss wrote it.** Codex's review of work order 8 (`6862840`) found two P2s with one cause. The integrity check and the learning-package writer now use facts parked at the write, so a `generate()` callback that rewrites a page afterwards is unseen: SRI it adds or breaks goes unchecked, an image it adds is left out of a zip, and a page it deletes no longer fails the integrity check. On `main` the link check, audit and consent steps already work this way. Measured before asking:
  - no fleet site's callback writes HTML (they log, or call `complete()`);
  - no site uses `package:` or an `integrity=` attribute;
  - nothing in `lib/` writes a page's output path outside `kiss-page.js`'s two write sites, which both refresh the facts;
  - the plan (§ 5, D4) never stated this loss.

  The operator chose "as kiss wrote them" over reverting the two consumers to disk reads. Owed:
  - a `GUIDE.md` sentence (work order 9);
  - upgrade-note line **7**, "a page is checked and packaged as kiss wrote it: shape its HTML in templates, helpers or controllers, not by rewriting the file in a `generate()` callback";
  - dev pages no longer extract `references` (done).

  _Correction:_ the option put to the operator said "post-process HTML in a pipeline step or a template". The one-shot pipeline runs before rendering (Codex, checked by reading), so the pipeline half was wrong. The docs say templates, partials, helpers or controllers.

- **2026-11-30, the scope widens to `scripts/bench.mjs`**, for one comment: `:712` names `Kiss._reload`, which work order 7 made `reload(state)` in `lib/rebuild.js`. `examples/9-migrated-from-v1/src/pages/smaller-changes.hbs:60` also names `_stack`. It is left as is, because it says underscored fields are "internal and unversioned", which stays true.
- **2026-11-30, the 2.19.0 `### Upgrading` lines, one list for `/branch-close`.** This replaces the drafts above, which disagreed with each other. Each line was checked against `lib/` at `3f6166c`. The advisor read the drafts and asked for each line to say who is affected and what to do.
  1. **Code that read a `_` member of the instance.** The `Kiss` instance has none any more. `kiss._stack` is `undefined`, so `kiss._stack.map(…)` throws. Use `.sitemap()` to list your pages. Once a build has settled, `kiss.report().pages` also lists each one with its `view`, `buildTo`, `id` and `canonical`, and carries no page options. Before a build settles, `kiss.report()` itself returns `null`.
  2. **Code that assigned a new `kiss.config`, `kiss.logger`, `kiss.verbose` or `kiss.handlebars` after `new Kiss()`.** The build reads them as they were when `new Kiss()` returned, so the new object is not seen by the build. Two places still use the instance's property. The "built without complete()" line is logged through `kiss.logger`. And the site's helpers registrar is handed the instance and registers on `kiss.handlebars`, so after a replaced environment, its helpers land where no page renders. Pass your `logger` and `verbose` in the config. Changing what the objects contain still works, such as `kiss.handlebars.registerHelper(…)` or a `kiss.config` key, except `verbose`, which is read once.
  3. **Only a script that sets `KISS_REPORT`, `KISS_AIKB`, `KISS_IMAGES` or `KISS_IMAGES_REFRESH` itself.** These are read once, at `new Kiss()`, so set them before it. `kiss-ssg build`, `check`, `aikb` and `images` set them before your script starts, so nothing changes under the commands.
  4. **Code that wraps or overrides `page()`.** Pages found by `.scan()`, and pages a watch rebuild re-registers, no longer go through the public `page()`, so the wrapper does not see them.
  5. **Code that relies on the default asset copy, the pipeline or the dev server running inside `new Kiss()`.** They now start at your first call that does build work (`.page()`, `.scan()`, `.generate()` and the like), or when the tick that made the instance ends. The build folder is still prepared inside `new Kiss()`. `data[0]` is still the default copy's result.
  6. **A `generate()` callback that rewrites a page's file.** The integrity check, and the list of files a learning package carries, are taken from each page as kiss wrote it. Shape a page's HTML in its templates, partials, helpers or controller.

  The drive-letter fix belongs in the entry body, not under Upgrading: builds and `kiss-ssg dev` started from a working directory spelt with a lowercase drive letter (`c:\…`) now work. Measured: all nine v2 sites were grepped for a `_` reach on the instance, a reassigned `config`, `logger`, `verbose` or `handlebars`, `extends Kiss`, and a `page` override; none has any. A 2.18 `kiss-ssg` command running a 2.19 site does not throw. Its "built without complete()" message falls back to `config.folders.build`, which is the same folder, and loses only the "N page failures went unreported" clause. That earns no upgrade line.

- **2026-11-30, `/branch-close` Step 4a: a fresh-context agent checked the 2.19.0 entry against the diff and `lib/`** (the first branch to get this check). Of 15 sentences it marked 7 held and 8 not held, and every sentence not held was rewritten to its wording:
  - **Wider:**
    - the instance "holds none of it": it keeps its public `config`, `logger`, `verbose`, `handlebars` and `markdown`;
    - the drive fix "finds its pages, partials and helpers": the reported bug was `{{asset}}` ("is not in the build"), and helpers were never unfound, only a helpers edit under dev;
    - "use `.sitemap()` to list pages": it needs `siteUrl` and drops canonical-elsewhere and `generate: false` pages;
    - reassignment "is not seen": the run state's line and the helpers registrar are exceptions;
    - "`verbose` is read once": `config.verbose` is still read live for per-page debug output, and the folders and `cleanBuild` are consumed in the constructor;
    - "`kiss-ssg build` sets them": it hands its request through the preload, and sets no variable.
  - **Half false:** "pages a watch rebuild registers again" no longer go through `page()`. On `main` the replay already called `_page`, so only the re-scan changed.
  - **More precise:** the watcher starts with the rest, and `close()` before any call means nothing starts.

  Its missing items: assets, now in the entry. And a config change made between `new Kiss()` and the first call is now seen for `dev`, `port`, `devHost` and `assets.pipeline`; that is rare and left out. It found no changelog line needed for `partialNameFor`: its only caller is the dev rebuild's classification, and registration names partials through `globFiles`.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-11-29** — 0 commits behind `origin/main`; `scope-check` exit 0. The criteria:
  - **Design first, approved:** met. Fable's plan was reviewed by Codex (5 × P2) and a fresh-context critique (1 blocker, 2 major), and both found the work-order-4 start-guard blocker independently. Revised at `62f57d6`; approved D1–D12 at `9037341`.
  - **Budgets:** coupling numbers not yet moved (116 / 97 / 295). The new numbers are measured (`45dc4c2`, recorded at `4d1706e`). `coreLines` is at 35,703 after `f99966c`.
  - **Fleet:** a1k9training is identical from main to the branch (`fleet-check.mjs … --entry router.js`, exit 0: 20 pages, 0 changed, 571 files, 0 differ). The other five are not yet run.
  - **CMS gate:** not yet.
  - **Multi-build guard and the gates' tests:** the guard is green; `npm test` 5,281 passed, exit 0; lint, typecheck and Prettier exit 0.
  - **Changelog step:** not yet.
  - **Drive fix:** partial. Red-first: `drive-letter-case.test.js` and `utils.test.js` failed at main (`5c2f2b0`). The a1k9training probe exits 0 from `c:\` and from `C:\` on the branch, against 1 from `c:\` on 2.18.1. Codex on `b70b2db` found 1 P2 (a linked root lost `**`) and a P3 (a filesystem root), both fixed in `f99966c`, with tests that failed on `b70b2db`. "Covers the class" holds for the one-shot build and `check` only: `kiss-ssg dev` from a lowercase drive is unmeasured, and Codex lists pre-existing case-sensitive watcher comparisons (`site-helpers.js:85`, `partials.js:197`, `watcher.js:253`).
  - **Node 24 CI:** not yet; the matrix has never run, because CI runs on a PR. `main` has no branch protection or ruleset, so the renamed jobs block nothing (`gh api`, 404 and `[]`).
  - **Fleet-check entry:** amended in, not yet.
  - **Eyeball: looked, by the advisor.** The approved section matches the operator's four answers on all twelve decisions. Fixes it raised: the contract's header still read as open (fixed here); show the operator the D8 re-record diff when it is made.
  - **Offer:** the `globFiles` contract change was explained further and **kept**, and the drive fix landing before the approval was **kept** (operator).
  - Open items:
    - learna-kiss and medulla `check` (done here next, gating every `lib/` work order);
    - the fleet-check entry (done here);
    - the Codex re-review of `f99966c` (asked; its diff goes to the operator first);
    - the watcher comparisons (asked: Known knowns register or not);
    - the `/branch-close` changelog step (done here, before the close);
    - the changelog lines for the drive fix, `globFiles` and D12 (at the close);
    - Node 24 CI (out until the PR);
    - rotating the Orchard token (out: the operator's).

  Decision: continue, starting with work order 0.

- **2026-11-30 (night run), after the first engine slice: work orders 1 and 2 (`96f3a26`, `ac19ef1`).** 0 commits behind `origin/main`; `scope-check` exit 0. The criteria:
  - **Design:** met earlier. Work orders 0 to 2 are corrected in place where the implementation found the plan wrong: the copy's `id`, the third same-tick test, `stagedPath`'s default, and `createBuildState`'s logger.
  - **Coupling numbers:** falling, exactly on § 7 (`budgets.mjs --check`): privateReach 116→95, anyAnnotations 97→82, testPrivateReach 295→256.
  - **Other budgets:** `claudeMdBytes` 37,037→37,027. `coreLines` 35,801, red by design and 2 under the 35,803 ceiling (the running table is in the night-run Amendment). `msPerPage` 2.2 against 2.5 (`bench.mjs --pages=4000 --scenario=scan`, then `budgets.mjs --bench`).
  - **Fleet:** identical on all six sites, main against `ac19ef1` (`fleet-six.sh wo2`, every exit 0). a1k9training 20 pages / 571 files, oxford-medical 402 / 3,232, diploma-msc 672 / 1,519, learna-kiss 151 / 456, medulla 1,137 / 1,164, metacarpus 101 / 107; 0 changed, 0 differ as bytes. No `.env` left, and the site trees are clean.
  - **CMS gate:** met (six of six, `0680014`).
  - **Multi-build guard:**
    - green in every full run;
    - `npm test` passed three times after work order 1 (5,294) and three times after work order 2 (5,303, two by the implementer and one here);
    - `start.test.js` (work order 0) green throughout.
  - **Dev:** the lowercase-drive dev probe after work order 1 (a1k9training scratch copy, this tree) served from `c:\…`; a partial edit rebuilt 11 pages; the helpers entry reloaded. Ports were freed and the copy restored.
  - **Independent review:** Codex on `413c6fb..ac19ef1` found no P1/P2. It checked by reading and probing that close-before-start suppresses startup, the first call starts once, the microtask fallback runs, two instances stay separate, and the directory threads through every delayed path. Its one P3 (the failure count in a mixed-version process) is the loss the plan accepted. Its sandbox could not run Vitest, so the fleet check is the byte-identical evidence.
  - **Changelog step, the drive fix and fleet-check entry:** met earlier (`ae86f68`, `c09f24b`, `cb42576`). The `kiss-ssg dev` criterion is measured (above, and before work order 0).
  - **Node 24 CI:** not yet; it runs at the PR.
  - **Eyeball: looked, by the advisor** (the operator is away). `createBuildState` holds the four parts work order 2 reports, with `site.run` a frozen copy. The advisor asked whether anything reads the three parts that start `null` before the constructor fills them; a grep of `lib/kiss.js` shows they are filled by plain statements within 40 lines of the creation, with nothing reading them between.
  - **Offer: unanswered** (the operator is away). The decision least likely seen: Claude committed work order 1 with a one-line fix to `test/integration/watch.test.js` (`await null` before a same-tick `_assetQueue` read). That file was outside work order 1's scope, though inside the session's. Why: it is a private-field read in the constructor's tick, which D12 accepts, and a sweep found no other. Cost if wrong: a real ordering change hidden behind a test edit. The fleet check and Codex found none.
  - **The advisor's corrections, made:** the plan carries work order 2's notes; the "under the baseline after work order 5" stop is dropped (the advisor's own); and commits chain to their checks with `&&`, since `ac19ef1`'s ran after a `;` and its checks had passed.
  - **Open items:**
    - work orders 3 to 9 (done here, next);
    - `fleet-six.sh` after each committed order;
    - the normalised full-report comparison after work order 8;
    - the dev probe after work order 7;
    - `boundary.test.js` seen to fail (work order 7);
    - `kiss-ssg dev` with its port taken, base against branch (non-blocking);
    - the stale mentions listed in work order 2's corrections (work order 9);
    - the `GUIDE.md` "at construction" lines and the `_setupFolders` comment conflict (the morning report: the operator's);
    - Node 24 CI (out until the PR);
    - DML-567 for learna-kiss and medulla (out: the sites');
    - rotating the Orchard token (out: the operator's).

  Decision: continue, to work order 3, which has 2 lines of `coreLines` room.

- **2026-11-30 (night run), the stop: work order 3 parked on `coreLines`.** 0 commits behind `origin/main`; `scope-check` exit 0.
  - **Work order 3** (the failure ledger) is implemented and verified but **parked in `stash@{0}` = `5706ffc`, not committed**, at `coreLines` 35,896 against D8's 35,803 ceiling. The plan inferred −5 and it came in at +95.
    - The full suite passed three times on the implementer's runs.
    - The coupling numbers landed exactly on § 7: 89 / 80 / 232.
    - The fleet check is identical on all six sites against `5706ffc`. Each summary names that commit; 0 pages changed and 0 files differ.
    - Codex on `git diff HEAD 5706ffc` found no P1/P2, with two test-precision P3s recorded in work order 3's notes.
  - **Measured, in memory:** only 17 of the +95 return once the satellites take `state` directly.
  - **Fable re-derived § 7 and costed the choices** without choosing (the plan's "Re-derived 2026-11-30", `2c34c2b`). Claude read it end to end, checked its sums, and measured (c)'s premise: 28 pure pass-through methods spanning 112 lines.
  - **Codex on `c09f24b`:** no P1/P2. Its P3 sibling, `isActiveHelpersEntry`, is fixed red-first in `162a987`: full suite 5,304, exit 0; `coreLines` 35,802.
  - **`npm run gates` at HEAD:** test, lint, typecheck, format and pack pass; **`budgets` fails** on `coreLines` 35,802 against 35,704.
  - **The criteria:**
    - Coupling falling, at 95 / 82 / 256.
    - The fleet identical at `ac19ef1` and at the parked `5706ffc`.
    - The watch-path class criterion is now met for the one-shot build, the unit tests and the dev probe.
    - Gates: not yet, on `budgets` alone.
    - The rest are as in the last pulse.
  - **Eyeball: looked, by the advisor.** Its final read before the stop sent back five fixes: run the gates, have Codex read `c09f24b`, read the re-derived section, set the drive fix's wait beside the options, and say what is pushed. All five are done.
  - **Offer: unanswered** (the operator is away). It is still the work order 1 `watch.test.js` decision, and it opens the next pulse.
  - **Open items:**
    - **asked, in the morning report:** the `coreLines` decision ((b) recommended by Fable, or (c)+(d)), which gates work order 3 and everything after; the `GUIDE.md` "at construction" lines; the `_setupFolders` comment conflict;
    - **done here, after the decision:** work orders 3 to 9, `fleet-six.sh` per order, the full-report comparison after work order 8, the dev probe after work order 7, and `boundary.test.js` seen to fail. `kiss-ssg dev` with its port taken was measured after this pulse (`scratchpad/port-taken-probe.mjs`, a1k9training scratch copy, port 3001 held). On 2.18.1 and on the branch (`de7068e`) alike, it reports "Dev server could not bind 127.0.0.1:3001 (EADDRINUSE): the site is not being served" as a `<dev server>` failure in the report and keeps running. So the failed start is unchanged by work order 1;
    - **out:** Node 24 CI (until the PR), DML-567 for learna-kiss and medulla (the sites'), rotating the Orchard token (the operator's).

  Decision: **stopped, waiting on the operator.** The goal cannot be met tonight inside the operator's own bars.

- **2026-11-30, after the signature and work order 3 (`b32e8cf`, `3c12193`, `2acf30a`).** 0 commits behind `origin/main`; `scope-check` exit 0. `npm test` was not re-run at this pulse, because the work order 4 implementer was editing the tree. The evidence is `npm run gates` at `3c12193`: all six green, `budgets` included. The criteria:
  - The coupling numbers are on § 7: `privateReach` 89, `anyAnnotations` 80, `testPrivateReach` 232 (`node scripts/budgets.mjs` at `3c12193`). Partial; the exit bar is 0 / 70 / 0.
  - `coreLines` is 35,897 against 37,000. Running table: WO1 +48 (plan +30), WO2 +52 (+35), WO3 +96 (−5; +95 from the stash, plus 1 line from `162a987`'s `lib/site-helpers.js` change, inferred from `git diff 5706ffc 3c12193 --stat -- lib`).
  - Fleet, main against `3c12193`: six of six identical, 0 pages changed and 0 files differ on each; no `.env` left.
  - Codex: no P1/P2 on work order 3, with both P3s applied in `3c12193` and `2acf30a`.

  **Eyeball: looked, by the advisor** (the operator's choice), on the plan's "Amended 2026-11-30" section. The numbers match what was signed. Three findings, to be fixed after the work order 4 handback, because the implementer is writing in the same file: the ceiling's lifetime was the session's reading (now settled by the operator, above); the heading credits the operator with notes the session wrote; and the `page()` spy stop is wider than the plan's, so it must say it is an addition. The body's 35,703 and 35,803 also need inline "amended" markers.

  **Offer:** work order 1's `await null` in `watch.test.js`. The operator kept it.

  **Open items:**
  - _Done here:_ the advisor's three plan fixes and the markers; the two work order 9 fixes added to that order's steps. Both after the work order 4 handback.
  - _Asked, at the close:_ `/security-review`, and when the drive-letter fix ships.
  - _Out:_ DML-567 for learna-kiss and medulla, and rotating the Orchard token. Both are outside this repository.

  Decision: **continue** with work order 4.

- **2026-11-30, after work orders 4 to 6 (`40455f7`, `d8a5525`, `a0ea426`, and the P3 fixes `e68802b`).** 0 commits behind `origin/main`; `scope-check` exit 0; the tree is clean. `npm run gates` passed at `a0ea426` (HEAD), all six. The criteria:
  - **Coupling:** `privateReach` 16, `anyAnnotations` 68, `testPrivateReach` 153 (`node scripts/budgets.mjs` at HEAD). Partial against 0 / 70 / 0; `anyAnnotations` is already under 70.
  - **`coreLines`** is 35,827 against 37,000. Running table, actual against the re-derived estimate: WO4 +24 (+15), WO5 −52 (−16), WO6 −42 (+19). The table counted the lines added and missed the field declarations that left `lib/kiss.js` (inferred).
  - **Fleet**, main against each commit: `40455f7`, `d8a5525` and `a0ea426` each identical on six of six, with 0 pages changed, 0 files differing and no `.env` left.
  - **Codex**, read-only, one review per order: no P1/P2 on work orders 4, 5 or 6. WO4's two test P3s are fixed in `e68802b`. Each fixed test was seen to fail on a planted break (`stack: state.build.stack` in `reportInputs`; `await prepareMultiplePages(state, options, [])` in `registerPage`'s catch), and both plants were reverted. WO5's P3, the `asset-copy.js` header, was fixed in WO6. WO6's P3, `AIKB/partials.md` and `pipeline.md`, is on work order 9's list. Reviews are in the scratchpad as `codex-wo4-review.txt` to `codex-wo6-review.txt`.
  - **Departures ruled on:** in WO4, the "fails before it is prepared" test changed form, now strengthened. In WO5, three members moved early (`assets.defaultCopy`, `assets.copySources`, `watch.inFlight`) because the `Pick` typing refuses a reach through `site.api`, and `watch.test.js`'s `KISS_REPORT` stub moved before `new Kiss()`. That this passes on `main` is inferred: red-first cannot import the file there. In WO6, the name `runTransformSetups` and `pipelineEnv` left unexported.

  **Eyeball: looked, by the advisor** (the operator's choice), on `lib/build-state.js`. A newcomer can follow what each field is, but not who writes it: at least five "written by" lines are wrong. `staging`'s `stagingDir` and `oldDir` are set by the folder preparation in `kiss.js`. `failures.list` is pushed by `registerPage`, the settle steps and the replay filter. `render` omits `site-helpers.js` and `rebuild.js`. `assets` is filled by the constructor and the start. `lifecycle` and `imageOutputs` are written by settle steps (inferred from § 3). Fix, after work order 7: grep each part's writers and reword each line as the main writer plus the others, in the file and in `AIKB/build-state.md`. Optional: name the four long inline object types. § 1's `site.markdown` and `site.directory` are absent; level the table in work order 9.

  **Offer:** the "captured at construction" shift was put to the operator and accepted, with an upgrade note (Amendments).

  **Open items:**
  - _Done here:_ the writer lines in `build-state.js` after work order 7. The `started` comment naming `_start()` goes in work order 7's brief.
  - _Work order 9:_ the six upgrade-note lines (Amendments), the stale mentions, and the § 1 table.
  - _Asked, at the close:_ `/security-review`, and when the drive fix ships.
  - _Out:_ DML-567 and the Orchard token.

  Decision: **continue** with work order 7.

- **2026-11-30, after work orders 7 to 9 and the close-out checks (`lib/` final at `0a0f75b`; fleet and reports re-run at `4ebbb15`).** 0 commits behind `origin/main`; `scope-check` exit 0; the tree is clean; `npm run gates` exits 0 at `0a0f75b`, all six. The criteria:
  - **Design approved first:** met (2026-11-29).
  - **Coupling at or below the approved bar:** met. `node scripts/budgets.mjs` at `0a0f75b` gives `privateReach` 0, `anyAnnotations` 68 and `testPrivateReach` 0, against a bar of 0 / 70 / 0 and opening values of 116 / 97 / 295. None was re-recorded upward.
  - **No other budget grows unsigned:** met. `coreLines` is 35,894 against the operator's 37,000, recorded in `b32e8cf`. Running table, actual against the re-derived estimate: WO7 −37 (−76), WO8 +100 (+50), WO9 0. `claudeMdBytes` is 37,034 of 37,037. Bench: `node scripts/bench.mjs --pages=4000 --scenario=scan` gives `msPerPage` 1.8 against 2.5.
  - **New measures:** met (`45dc4c2`). `aikbBytes` 1,048,407 and `sessionLogs` 77 at the closing HEAD; neither gates.
  - **Fleet identical:** met. main against `f51b51b`, `6663ae3`, `b2a68ee`, `3f6166c` and the closing HEAD `4ebbb15` (whose `lib/` is `0a0f75b`'s): six of six identical each time, with no `.env` left. **Work order 9 step 5:** whole `kiss-ssg check` reports, base against branch, are deep-equal on all six sites. Only `duration` and `pipeline[].duration` were normalised (`scratchpad/report-compare.mjs`). The first attempt found three `aikb.notes.dangling` differences on a1k9training and learna-kiss. They moved to the other side when the refs were swapped, so the cause was fleet-check's run order, not the engine. Fixed in `a547110`: each side removes its build folder after keeping a copy. The operator kept that fix.
  - **CMS sites' gate:** met (2026-11-29).
  - **Multi-build guard, tests off private fields:** met. `atomic-build.test.js` passes at every work order, and `testPrivateReach` is 0.
  - **Gates:** met at `0a0f75b`.
  - **Changelog check:** not yet. It runs inside `/branch-close` Step 4a.

  **Other checks at the close:**
  - **The dev probe** (`scratchpad/dev-probe7.mjs`, lowercase-drive cwd, scratch a1k9training junctioned to the working tree): at WO7 and again at HEAD, a partial edit rebuilt 11 pages, the helpers reload re-registered, and the log has no error. **The port-taken probe:** 2.18.1 and WO7 behave the same.
  - **`boundary.test.js`** was seen to fail on a planted `_` method on `Kiss`, a planted `site.api._stack` reach in `page-registry.js`, and Codex's borrowed-JSDoc mutant. Each was reverted.
  - **All nine v2 sites were grepped** for a `_` reach on the instance, a reassigned `config`, `logger`, `verbose` or `handlebars`, `extends Kiss`, and a `page` override: none.
  - **A 2.18 command running a 2.19 site** does not throw; only one clause of the unsettled message is lost.

  **Codex, read-only, one review per piece** (in the scratchpad as `codex-wo4-review.txt` to `codex-tail2-review.txt`):
  - WO4 to WO7 had no P1/P2. The P3s were fixed, each test seen to fail on a planted break. WO7's round 2 closed all three of its findings.
  - **WO8:** two P2s with one cause. The operator ruled that every settle check reads a page as kiss wrote it (Amendments). Its P3s were fixed.
  - **The tail:** five doc P2s were fixed in `64c6db5`. Round 2 found three more P2s: two deferred `this.config` reads, and two stale notes. These were fixed in `0a0f75b`. The loop stopped there, at its cap of two fix rounds. A third round on `0a0f75b` is the operator's call.

  **Eyeball: looked, by the advisor** (the operator's choice), on the 2.19.0 upgrade lines. It found three disagreeing drafts, two lines false (start timing; "packaged as written", whereas zip bytes come from disk), and lines that did not say who is affected. These were rewritten as one checked list in the Amendments. Upgrade line 2 is now true across the build (`3f6166c`, `0a0f75b`), with two stated places that use the instance's property: `run-state.js`'s "built without complete()" line, and the helpers registrar, which registers on `kiss.handlebars` by design (`lib/site-helpers.js`; found by the advisor's grep after Codex round 2, whose question named `kiss.js` only).

  **Offer:** the fleet-check cleanup; the operator kept it.

  **Open items:**
  - _At the close:_ `/security-review` (the operator said yes); the version bump to 2.19.0; the CHANGELOG entry from the Amendments' list, with the drive-letter fix in the body; the Step 4a changelog check; `budgets.mjs --record` writing the actual `coreLines` (the operator's choice); and whether `partialNameFor`'s normalising of odd spellings (`..` segments, mixed relative and absolute, from the drive fix `c09f24b`; Codex found no fleet consequence) needs a changelog line. Step 4a's reader settles that.
  - _Recorded, not fixed (out):_
    - `test/integration/watch.test.js` "settles rapid asset and page edits together" is flaky on `main` too: 1 failure in 15 on `main`, 1 in 29 on the branch, interleaved on a quiet machine.
    - `test/unit/base.test.js` hit one 15-second timeout under load; it passed alone.
    - fleet-check's cleanup sits in the I/O half that `test/unit/fleet-check.test.js` already leaves untested. It was measured end to end instead (three differences before, deep-equal after).
    - § 1's table names `site.markdown` and `site.directory`, which were never created: `markdown` stays an instance property, and `assets.defaultCopy.directory` carries the directory.
    - DML-567 and the Orchard token are outside this repository.

  Decision: **ready to close**, for the operator to start `/branch-close`.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->

# Session Reflection — 2026-11-30: Phase 3, the build state, run overnight and finished by day

_A Claude Code session is supervised collaboration: Claude generates, the human directs and judges. The session's quality is set by how actively the human supervised it. This reflection reads that supervision, as CPD for both._

**What we shipped:** Phase 3 of the roadmap on `refactor/phase-3-build-state`, version 2.19.0 (`91a40d0`). Every private member of `Kiss` now lives in a typed build state (`lib/build-state.js`), and six satellites take `state` as a `Pick`. The settle sequence is `SETTLE_STEPS`, the replay's hand-written reset list is `resetBuild`, the start left the constructor, and each written page is described once (`describeOutput`). Coupling went from 116 / 97 / 295 to 0 / 68 / 0. Six fleet sites are byte-identical, with whole `kiss-ssg check` reports deep-equal. Also: a Windows drive-letter fix, Node 24 in CI, and a `/branch-close` Step 4a that a fresh agent runs.

## Reflect — what the session was

**Planned, and the plan held.** Fable wrote a ten-work-order contract. It was critiqued adversarially, reviewed by Codex and approved with twelve decisions (D1–D12) before any `lib/` edit. Work orders 0 to 9 then ran in order, and none was re-planned. The emergent part came from outside the plan, three times:

- **The Windows drive-letter bug** (`b70b2db`, `c09f24b`, `162a987`) was found while setting up the fleet and absorbed as an Amendment.
- **The `coreLines` budget** stopped the unattended night run at work order 3. The plan's line table had run 135 lines low over three orders, because it counted lines added and missed field declarations leaving `lib/kiss.js`.
- **Codex's work-order 8 review** turned an implementation detail into a product rule: a page is checked as kiss wrote it.

The shape served the work. Because the contract was fixed, each implementer subagent could be briefed in one message and judged against a written step list, and each departure was visible as a departure.

## Evaluate — how the human supervised the AI

**Problem framing — strong.** The operator decided before the work, not during it:

- design first, by Fable;
- the whole phase on one branch, sliced;
- the threat model for reviews;
- "Codex as proposed";
- whether to check the six sites first.

The `/goal` for the night run ("complete phase 3. Use the advisor… Use codex…") came with bars the session could not cross alone, and the session stopped at one rather than crossing it. That stop is framing working. The operator had set the 35,803 ceiling, and the session parked work order 3 at 35,896 instead of committing over it.

**Pushback & steering — decisive at three points, and absent where it could not be present.** The operator:

- signed `coreLines` at 37,000 in one line;
- chose at the pulse that 37,000 was this branch's headroom only;
- chose "as kiss wrote them" over reverting work order 8, after a question that gave the measured fleet evidence and the loss in plain words.

Each answer changed what happened next. Where the operator chose against nothing, the session did not invent pushback. Overnight there was none to give: steering came from the advisor and Codex instead. That is the design of an unattended run, not a lapse, but it means the night's quality rests on those two readers.

**Verification & ownership — strong in mechanism, thin in the operator's own eyes.** Every work order ran the same set of checks:

- `npm run gates`;
- a six-site fleet check against `main`;
- a read-only Codex review;
- each test fix seen to fail on a planted break: nine plants across the branch, all reverted;
- at the close, whole-report comparison, the lowercase-drive dev probe and the port-taken probe.

The thin part: **every one of the six pulse eyeballs is "looked, by the advisor"**. Each time that was the operator's own choice, offered by the pulse, and the advisor's reads found real faults: wrong "written by" lines, three disagreeing upgrade drafts, two false upgrade lines. But no human read `lib/build-state.js`, the GUIDE sentences or the changelog before they shipped. The operator intended to supervise the plan's decisions and did. The look at the artefacts was delegated wholesale, and the advisor is the same model family. CLAUDE.md is plain that agreement from the same family is not confirmation. Codex, a different family, read the code, not the prose. The changelog's fresh-agent check (Step 4a, its first use) found 8 of 15 sentences wider than the code or false, after the advisor had already read the drafts. That is the measure of what an independent reader adds.

**Iteration discipline — the strongest dimension.** The run was long: 53 commits, 9 work orders, about a day. It was never one-shot. There was a gate, a fleet check and a review after each order, a pulse after each slice, and the Codex loop capped at two fix rounds. The findings caught mid-run, each in the order it belonged to:

- the `results.aikb = await …` hazard that `resetBuild` created (`25f984f`);
- the weakened `handleChange` assertion;
- the borrowed-JSDoc gap in `boundary.test.js`;
- the fleet-check run-order artefact that whole-report comparison exposed (`a547110`).

**Harness leverage — heavy, and mostly well judged.** Fable designed, implementer subagents built, Codex reviewed, the advisor checked direction, and fresh agents reviewed security and the changelog. Two misjudgments:

- The work order 5 implementer ran in parallel with work order 4's Codex review. It saved time, but two work order 4 P3s then had to wait for work order 5's handback.
- One "mid-run" Codex invocation passed `--help` as a task prompt. It was harmless, but it was a wasted call made by guessing an interface instead of reading the transcript first.

**Competency level: Active supervisor.** The operator framed the work, set the bars, made every product call at the moment it arose, and chose the readers. They did not personally verify an artefact, and they did not ask for an explanation beyond the one offered (the work order 1 `await null`, kept). The session is not an agentic engineering lead's: the operator did not direct the agent topology or challenge a design choice before Codex did.

## Feedback — recommendations for next session

- **Operator — read one artefact yourself per branch, chosen at the open.** Six advisor reads in a row is a pattern, not a choice per pulse. Pick at `/branch-open` the one thing only you can judge, such as the changelog's Upgrading section or a GUIDE paragraph, and read it before the close. Step 4a found 8 of 15 changelog sentences not held after the same-family read had passed them.
- **Claude — cost a budget with deletions, not only additions.** The plan's line table missed every field declaration leaving `lib/kiss.js`, and ran 135 lines low over three orders. That stopped a night run. Next time, measure a work order's net from a prototype diff (`git diff --numstat`) before the table is signed.
- **Claude — when an answer you gave the operator turns out wrong, correct it in the record at once.** "Post-process HTML in a pipeline step" was wrong, because the pipeline runs before rendering. It was corrected in the docs and the session file the same hour; keep that habit. Better still, check each option's wording against `lib/` before it goes into `AskUserQuestion`.
- **Process — compare whole reports, not only `diffReports`, whenever the fleet runs.** `scratchpad/report-compare.mjs` found what the fleet check's verdict could not: a report difference caused by fleet-check's own run order. It is a scratch tool. Promote it into `scripts/fleet-check.mjs` as a second reading, with a test, on the next branch that touches the fleet check.
- **Process — `/branch-pulse` should ask whose eyes when the advisor has read every eyeball.** A pulse can see the pattern from the log. Two "looked, by the advisor" in a row could prompt "is there one you want to read yourself?"
- **Both — treat the captured-at-construction rule as a candidate for Phase 4's API.** It holds across the build, with two exceptions by design. A getter-only public surface would make reassignment fail loudly instead of silently. That is a breaking change for the operator to weigh, not a fix.

## Verdict — did we achieve the objective?

**Brief:** Phase 3 of the roadmap: a typed build state, named stages, no I/O in the constructor, one pass per written page, and tests off private fields. The coupling numbers fall, and no site changes.

**Met.** The objective moved twice: the drive-letter fix and the "as written" rule. Both are good drift, in theme, and recorded as Amendments.

- [x] **Design first, approved.** Fable's plan was critiqued, Codex-reviewed and approved as D1–D12 (`9037341`) before any `lib/` edit.
- [x] **The coupling numbers fall to the design's bar.** `privateReach` 0, `anyAnnotations` 68 and `testPrivateReach` 0 against a bar of 0 / 70 / 0 and opening values of 116 / 97 / 295, re-recorded downward at the close (`cc10339`).
- [x] **No other budget grows unsigned.** `coreLines` rose from 35,704 to 35,894 under the operator's signature (`b32e8cf`), and was recorded at the actual figure at the close. `msPerPage` is 1.8 against 2.5.
- [x] **The new numbers are measured.** `aikbBytes` and `sessionLogs` are watched and never gate (`45dc4c2`).
- [x] **Fleet identical.** Six of six, 0 pages changed and 0 files differ, after every engine slice and at the closing HEAD `4ebbb15`. Whole reports are deep-equal.
- [x] **The two CMS sites' gate was closed first.** learna-kiss and medulla passed `check` on 2.18.1 (`0680014`).
- [x] **The multi-build guard stays green, and the tests are off private fields.** `atomic-build.test.js` passed at every order; `testPrivateReach` is 0, and `boundary.test.js` holds it.
- [x] **The gates pass:** six of six at `cc10339`.
- [x] **The changelog check.** `/branch-close` Step 4a (`ae86f68`) ran its first fresh-agent check on this branch's 2.19.0 entry and rewrote 8 sentences.

**Measurably better:**

- The `Kiss` instance has no private surface, and a rename cannot bring one back, because `boundary.test.js` was seen to fail on two planted breaks.
- A replay's reset is one function: a field added to `BuildPart` is reset by construction.
- The integrity check and the packager no longer read every page back from disk.
- Windows users who open a lowercase-drive terminal get working builds.

**Still open, each out with a reason:**

- the `watch.test.js` flake, at the same rate on `main` (1 in 15);
- `report-compare.mjs` living in a scratchpad;
- the § 1 table's two never-created fields, kept as the plan wrote them;
- DML-567 and the Orchard token rotation, both outside this repository.

## After the close, 2026-11-30 (PR #104)

The reflection above is kept as written. This records what happened after it.

- **CI failed on Linux.** A push to a branch runs no CI, so the PR's run was the first time Linux ran this branch. Both Ubuntu legs failed `test/unit/partials.test.js` "accepts a Windows path"; both Windows legs passed. The cause was `c09f24b`'s rewrite of `partialNameFor`, which dropped `main`'s `posixPath`. On POSIX, `path` reads `\` as a filename character. Fixed in `b8a1214`. **The class sweep** of `git diff main...HEAD -- lib/watcher.js lib/site-helpers.js lib/utils.js` for removed `posixPath(` calls found one other: `isActiveHelpersEntry`. Its `posixPath` made a native path comparable with `helpersEntry`'s posix-spelled one, which `path.relative` already does, and its input is a real file the watcher reported, so it has no Linux hazard. CI then passed on all four legs at `9838037`.
- **Amendment, the operator's signature:** `coreLines` 35,894 → 35,896 (+2 for that fix), re-recorded in `9838037`.
- **Copilot** found that fleet-check's `kiss-ssg build` matcher accepted quoted and escaped arguments that `splitEntry` then split wrongly. Such scripts are now refused (`b8a1214`), and the same class in bench's `node <script>` matcher was fixed too. Copilot re-reviewed `9838037` and approved, with no open issues.
- **The closing evidence, re-run at `9838037` because `lib/` changed:**
  - Codex's narrow pass over `93e7ab3..9838037 -- lib scripts test` came back CLEAN. Its one edge note was a `.//src/partials` folder passed directly, which `resolveConfig` collapses first.
  - The dev probe gave the same result: 11 scoped rebuilds and a helpers reload, with no errors.
  - The fleet check, main against `9838037`, was identical on six of six. Whole `kiss-ssg check` reports were deep-equal on all six, and no `.env` was left. So the changelog's six-sites sentence holds for the `lib/` that ships.
- **Feedback, Process:** Linux ran for the first time at the PR, a day after the change that broke it. Whether to open a **draft PR after the first engine slice**, so CI runs on both operating systems mid-branch, is the operator's call. Put it at the next `/branch-open`.
