---
branch: refactor/phase-3-build-state
base: main
status: open
opened: 2026-11-29
scope: lib/**, bin/**, test/**, types/**, AIKB/**, scripts/budgets.mjs, planning/**, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, plugins/*/.claude-plugin/*.json, .claude-plugin/*.json, .claude/skills/branch-close/SKILL.md, .github/workflows/ci.yml, GUIDE.md
---

# Session — 2026-11-29: Phase 3, a boundary inside the orchestrator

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

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
