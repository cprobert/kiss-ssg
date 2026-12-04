---
branch: refactor/learning-packages-extension
base: main
status: closed
opened: 2026-12-02
consolidated: 2026-12-04
scope: lib/**, test/**, AIKB/**, types/**, planning/**, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, plugins/**/plugin.json, .claude-plugin/marketplace.json
---

# Session — 2026-12-02: Learning packages, the first extension (Phase 4, step 1)

## Intent (captured at /branch-open)

**Objective:** Write the extension contract down first, then move learning packages behind it, so core reaches packages only through the contract, with nothing a site can observe changing (roadmap Phase 4, step 1).

**Success criteria:**

- [ ] `planning/plans/2026-12-02-extension-contract.md` is written, and a fresh-context agent critiques it adversarially before any code is built against it. Every finding is either resolved in the contract or recorded with a reason.
- [ ] No core module imports `lib/packages.js`, `lib/package-manifest.js`, `lib/zip.js` or `lib/scorm-bridge.js`, except at the one point where the extension is registered. A grep shows this.
- [ ] `npm run gates` is green. The existing packages tests keep their assertions; only their import paths may move.
- [ ] The packages example builds byte-identical from the base and from the branch.
- [ ] The fleet check (`node scripts/fleet-check.mjs <site> --base main`) is identical, and its verdict line says whether each site actually builds a package, i.e. reaches the moved code.
- [ ] No budget in `planning/budgets.json` grows; `privateReach` and `testPrivateReach` stay at 0.
- [ ] Codex reviews the change after the packages extraction lands (the first engine slice) and again at `/branch-close`.

**Non-goals / out of scope:**

- Moving CSS purge, image encoding, consent and embeds, audit checks, redirects, cache headers or security headers. Each later roadmap step gets its own branch.
- Model schemas.
- Publishing: the operator publishes once, at the end of Phase 4.
- A public extension API for sites. The contract stays internal until it has been written down after three features have moved.

**Impact surface:** engine internals. The `lib/` structure moves and the API stays the same; proposed as 2.21.0 with "Nothing for a site to change", because the roadmap gives each Phase 4 step its own minor.

**Expected shape:** between. The destination is fixed (packages reachable only through the contract), but the contract's shape will be revised as the extraction tests it.

**Assumptions:**

- Measured (2026-12-02, grep of `lib/` for packages, package-manifest, scorm-bridge and zip): packages reach into core at the following points:
  - `config.js`: `resolvePackages`, the `packages` key
  - `handlebars-helpers.js`: `{{scormBridge}}`; `{{link}}` reads `asker.package` (lines 474 and 625)
  - `kiss-page.js:38`: per-page `extractReferences`
  - `page-registry.js:18`: `PACKAGE_ID`
  - `build-finish.js`: the `packages` settle step
  - `build-report.js`: the report section
  - `check.js`: the packages diff
  - `build-state.js`: the runs and results
- Measured (2026-12-02, `planning/budgets.json`): `privateReach` and `testPrivateReach` are both 0, and `anyAnnotations` is 68.
- Measured (2026-12-02, grep of import lines): `lib/kiss.js` imports `redirects.js` and `cache-headers.js` directly. `lib/build-finish.js` imports the feature modules for `SETTLE_STEPS`.
- Inferred: at least one fleet site builds a learning package. To be checked before the fleet criterion is relied on.
- Inferred: `check.js`'s packages diff can become a diff the extension contributes, with no change to its output.

**Delegation convention:** Claude briefs and implements in this session. Sub-agents only critique the contract (fresh context) and review. No agent commits.

**Independent review:** Codex, after the packages extraction lands and again at the close; `/code-review` if Codex has no credit.

**Contract:** `planning/plans/2026-12-02-extension-contract.md`, amended in place with dated sections.

### Amendments

- 2026-12-02 (at the open): the operator chose one branch per roadmap step over the recommended single branch for the whole of Phase 4. No reason was given. All the steps stay unpublished until Phase 4 ends.
- 2026-12-02 (drafting the contract): **criterion 6 is amended.** `coreLines` gates every top-level `lib/*.js` line (`scripts/budgets.mjs`, measured; `--check` exit 0, all gated keys `same`). The registry adds lines, so `coreLines` may grow by what the contract costs, re-recorded in its own commit that says why. `privateReach`, `anyAnnotations` and `testPrivateReach` still may not grow. This was the operator's choice, the recommended option.
- 2026-12-02: **page membership (`options.package`) is a core page fact.** The packages extension validates it and acts on it; links, audit and consent keep reading it from the page, each with its exact test today. This was the operator's choice, the recommended option.
- 2026-12-02: **the roadmap's peer-docs check ran.** It covered Eleventy's plugins and events, Astro's integration reference and Hugo's modules, read by one fetch agent and summarised in the contract §7. The Astro page was partly read through a summariser.
- 2026-12-02 (after the contract's critique): **core owns the shape a site can observe, and an extension owns the behaviour.** The report, the `check` diff, `DEFAULT_PACKAGES` and the config key's position stay in core. **Settle order is one list, `SETTLE_ORDER`.** These were the operator's choices, both recommended. **Criterion 3's types reading changes** (measured: `tsconfig.types.json` emits a `.d.ts` per `lib/` file, and `types.test.js` compares each byte for byte). New files add type files, so "nothing a site observes" holds for the public type closure (`types/kiss.d.ts` and the files it imports), not for every file under `types/`. The critique's findings and their fixes are in the contract §9.
- 2026-12-02 (the advisor's review; **the advisor's decision, the operator deferring**): the operator said they had not fully understood the choices put to them and deferred to the advisor. The earlier Amendment's "core owns the shape a site can observe" stays as it was written, as a record of that decision. The advisor recast it as a scope for 2.21, not a rule. The report section is a reserved slot, specified when consent moves (roadmap step 3).
  - **The Objective is narrowed for the close and the changelog.** After 2.21, core still holds packages' report and `check` code, and reads `config.packages`. So "core reaches packages only through the contract" holds for runtime imports, not for the report. The close's verdict and the changelog must say that.
  - **Criterion 3 widens a second time.** Tests may move the property paths they read (`page.facts.references`, `state.build.extensions.packages`), not only their import paths. The asserted values may not change.
  - **The contract's §6 gains four evidence items:** the relayed claims, read before use; the pin tests, shown to bite; the writer path through `fleet-check` on a copy of example 13; and the bench on the base and the branch.
- 2026-12-02: **the fleet criterion can only prove the moved code stays inert.** No fleet site uses learning packages (grep of the 15 folders under `C:\Code\kiss`; the only hit, in oxford-medical, is prose). Example 13 and the integration tests are the writer path's only evidence.
- 2026-12-02 (the operator's question): **the line above is wrong.** The grep covered only `C:\Code\kiss`. `C:\Code\learna-programmes\internal-medicine` builds learning packages: its `npm run pack` runs `tools/generate/router.js --package`, with `packages: { format: ['imscp', 'scorm12'], title }` and a `package` on each lesson page.
  - **The site as committed (`7f41d614`) reaches no packaging on 2.20.0.** `fleet-check … --base main --entry "tools/generate/router.js --package"` exit 1. Main and the branch fail alike: 2 failures out of 48 pages, the same 46 files, whole reports equal. With a failed build the packages step skips itself, so no zips are written.
  - **The cause is the site's, not this branch's.** Its lock pins kiss-ssg 2.8.0. `tools/generate/src/partials/standard/flow.hbs:18` prints a model field as `{{image}}`, and the built-in `{{image}}` helper added since takes that call. The site breaks on upgrade; the operator was told.
  - **On a scratch clone with that one line as `{{this.image}}`: identical.** Same `fleet-check` command, exit 0. 48 pages each, **96 packages unchanged**, 144 files each, 0 differ as bytes. That run reaches the writer path.
- 2026-12-02 (the operator: "this has to be right"; they authorised upgrading kiss in internal medicine): **the site was upgraded, and the branch's packages match the ones the site makes today.** The work is in the site's worktree `C:\Code\learna-programmes\internal-medicine-kiss-upgrade`, on branch `chore/kiss-ssg-upgrade` from its `origin/main` `30a5563d`. There is one local commit, `fd8910ec`: `npx kiss-ssg@latest upgrade` (2.8.0 → 2.19.2, the newest on npm) and `{{image}}` → `{{this.image}}` in `flow.hbs`. Nothing was pushed. The live checkout on `feat/doctor-feedback-rules` was not touched.
  - **The baseline is the real 2.8.0.** `node_modules/kiss-ssg` was the registry's 2.8.0: `scorm-bridge`, `packages`, `package-manifest` and `zip` are the same as the `v2.8.0` tag. The resume fixes that `docs/moodle-packaging.md` credits to `8a50841` and `4edf669` are in it, squashed into #43.
  - **Every step of the chain is byte-identical: 2.8.0 = 2.19.2 = main (2.20.0) = this branch.** `node tools/generate/router.js --package` exits 0 on 2.8.0 and on 2.19.2. `diff -rq` finds no difference in the 144 files or in the 192 unzipped entries. The 48 `ITEM-…` identifiers are unchanged. `fleet-check` on `fd8910ec` (its copy's HEAD checked) is identical, exit 0, 96 packages unchanged. Its branch build is byte-identical to the 2.19.2 build.
  - **Why nothing moved:**
    - The bridge's code is unchanged since 2.8.0. Only its comments changed, and the site's build minifies the page, so they do not reach it.
    - `{{scormBridge complete="manual"}}` gives the same flag in both versions.
    - Of the helpers added since 2.8.0, only `image` matches a field the templates print. `{{#if image}}` reads the field.
  - **The site's tests:**
    - `tests/generate*.test.js`: 31/31 pass on 2.8.0 and on 2.19.2. Without the fix, 17 are skipped and the run exits 1, so the suite guards the break.
    - `npm run check`: 6 failures, all caused by the new worktree having no `.venv` (`curl_cffi`). With the `.venv` set up as `docs/agent-setup.md` says, the two failing files pass, 12/12.
  - **Not provable here:** the behaviour in Moodle. The packages are the same bytes as 2.8.0's, but the open retests in `docs/moodle-packaging.md` (resume, completion in the reports, a re-upload) are still open.
  - **Gap in kiss, for later:** the 2.12.0 upgrade note adds `{{image}}`, but does not warn that it takes over a bare `{{image}}` that printed a site's own field.
- 2026-12-02 (third pulse; **the operator's choice, the recommended option**): **that gap is fixed on this branch.** One bullet is added to `CHANGELOG.md`'s 2.12.0 `### Upgrading`, the one home of upgrade notes, which `kiss-ssg upgrade` prints. The scope already covers `CHANGELOG.md`. The bullet rests on what was measured in internal medicine: a bare `{{image}}` fails the page with `image: image needs a path string…`, and `{{this.image}}` builds. No test pins that note's text (grep of `test/` and `lib/`).
- 2026-12-02 (the close, Step 5b): **the scope widens to `.claude-plugin/marketplace.json`.** `npm version minor`'s hook (`scripts/sync-plugin-versions.mjs`) writes the version there, and the `scope:` line named only `plugins/**/plugin.json`.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-12-02**: Contract slice only: `git diff main...HEAD --stat` shows 2 files, both under `planning/`. Level with `origin/main` (0 behind). `scope-check` exit 0, nothing listed. No `lib/` change yet, so no tests, no independent review and no draft-PR question.
  - **Criterion 1: met.** The contract was written and critiqued by a fresh-context agent. Its 12 findings were resolved in the contract or recorded in its §9; the blockers and majors were re-derived from the code. The contract was then revised twice: by the advisor's review, the operator deferring, and by this pulse's look.
  - **Criteria 2–7: not yet.**
  - **Eyeball: looked, by the advisor.** The operator could not look. The question was whether §5's move table does what §1 says and nothing more. The advisor found that it matches, and made three corrections (`kiss-page.js:396` moves as `wants`; the page-option message keeps its view; the `references` → `facts` field is named), all applied in `598eeaf`. **The next pulse's look goes to the operator first, with the file sent**: the record-slug log counted four branches of advisor looks.
  - **Drift:** none. One misattribution was corrected: `page.facts[name]` was recorded as the operator's decision and was Claude's.
  - **Open items (done here, in the next slices):**
    - read the relayed claims (contract §6) before the code that rests on them;
    - write the membership and page-option pin tests, and show each one bite;
    - run a copy of example 13 through `fleet-check`;
    - run the bench on the base and the branch;
    - re-record the budgets (`coreLines`, `claudeMdBytes`, `aikbBytes`) in their own commit.
  - **Open items (asked):** the Codex round's scope, threat model and the severity that counts are to be agreed with the operator before that round.
  - **Version:** 2.21.0 proposed, not yet decided.
  - **Offer:** `page.facts[name]` instead of a named `page.references` field: **kept**.
  - **Decision: continue.** Next is the first code slice: the pin tests on the base, then the registry and the packages move.
- **2026-12-02 (second pulse)**: the engine slice landed. Commits:
  - `f355358`: the membership and entry-order pins;
  - `fc4e4a1`: the move;
  - `6ae490d`: the state-lifetime pins;
  - `9f530f2`: the look's corrections;
  - `12cc20c` and `ae09088`: budgets, each in its own commit.

  Level with `origin/main` (0 behind). `scope-check` exit 0, nothing listed. `npm test` at `6ae490d`: 5374 passed, 47 skipped, exit 0.
  - **Criterion 1: met** (the last pulse).
  - **Criterion 2: met.** The grep for imports of the four package modules in `lib/*.js` names only `learning-packages.js` (packages, scorm-bridge) and `packages.js` (its own siblings). `build-state.js` names `learning-packages.js` only in a JSDoc type `import()`.
  - **Criterion 3: partial, holding.** The suite is green, but `npm run gates` is the close's job. Asserted values are unchanged. Four `kiss-page.test.js` assertions now assert on `facts`, the parent object, being `null`, where they asserted `references` was `null`. Two fixtures changed their state shape (`build-finish.test.js`, `build-state.test.js`). Criterion 3's second widening allows both.
  - **Criterion 4: met.** `examples/13-course-packages` built from the working tree: 8 files byte-identical to main (`sha1sum` diff).
  - **Criterion 5: met for one site, the rest at the close.** `fleet-check C:/Code/kiss/a1k9training --base main`: identical (20 pages, 571 files, whole reports equal), exit 0. a1k9training **does not reach the package path**. `fleet-check` on a copy of example 13, from installed tarballs: identical (4 packages unchanged, 8 files), exit 0. **That run reaches the package path.**
  - **Criterion 6: met as amended.** `budgets --check` exit 0 after the re-records:
    - `coreLines` 35910 → 36202;
    - `claudeMdBytes` 37134 → 37372;
    - watched, not gated: `aikbBytes` 1051468 → 1062558, `sessionLogs` 80 → 81.

    `privateReach`, `testPrivateReach` (0) and `anyAnnotations` (68) did not grow. `anyAnnotations` read 69 on the first run, and the new `{any}` was made `unknown`.

  - **Criterion 7: in progress.** The Codex round on this slice is running under the agreed stop rule (below).
  - **Pins seen to bite** (each passes on main, so `red-first` reads "proves nothing" as a pin should; each failed under one scratch edit, restored before its commit):
    - the five membership rows and the message;
    - the entry order (a planted `config.js` → `build-finish.js` read gave `ReferenceError: Cannot access 'SETTLE_STEPS' before initialization`);
    - the two state lifetimes (the latch moved to the instance home failed the replay pin; the notice moved to the build home failed the dev pin).
  - **Bench:** `npm run bench` on the base (`6a5538c`), then on the branch with `--baseline`. The 6-scenario sweep read `scan@500` +22% and `styled@500` −18%, both with wide min/max. Re-run as `--scenario=scan --pages=500 --runs=9`, `scan` was within noise (total +2.4%, every phase `=`). The −18% on `styled` is unexplained, not claimed as a gain. Verdict: within noise, not "no cost".
  - **Public types:** the closure `types/kiss.d.ts` reaches is 18 files, measured by walking its imports. All 18 are byte-identical; only `build-finish`, `build-state` and `kiss-page` `.d.ts` changed, and two were added.
  - **Eyeball: looked, by the advisor.** The look went to the operator first, with `lib/learning-packages.js` sent. The operator answered "Can't look, use advisor". The question: reading only this file, can you tell everything packages does to a build? The advisor's verdict was **partly**. The header claimed "everything packages does to a build is here", and membership's effects, the report, the defaults and the step's order are core's. All three corrections are applied in `9f530f2`: the header and the AIKB doc now name what is not here, the step takes a `Pick`, and the casts are gone. **The next look goes to the operator first again.**
  - **Draft PR:** asked; the operator said **yes**. `/secrets-scan` was clean, and `/security-review` was skipped by the operator's choice (recommended: no path derivation, fetching or code loading changed, and Codex covers the diff). PR #111 is open as a draft; CI is to be read at the next pulse.
  - **Codex stop rule (the advisor's, the operator choosing it):**
    - **Scope:** `git diff main...HEAD -- lib`.
    - **Counts:** a difference from main in output, report, log or exit code (packages off, dev, replay, nested `complete()`, failed build); a load-order failure; state not reset across a replay or leaking between instances.
    - **Doesn't count:** code moved verbatim (listed as pre-existing); hypothetical third-party extensions.
    - **Stop:** one round, then one confirming round on the fix diff. Each fix needs a pin seen to fail. If the findings change kind, they go back to the operator.
  - **Drift:** none. The reads the advisor asked for, made before this entry:
    - `rebuild.js:83` resets through `resetBuild`, so `build.extensions` resets on a replay;
    - nothing in `lib/` copies or lists state parts by name.
  - **Open items:**
    - Done here: read the Codex findings and act under the stop rule; read PR #111's CI; fleet-check the remaining v2 sites at the close.
    - Out: the report-section slot (the consent move).
    - Version: 2.21.0 proposed, not yet decided; asked at the close.
  - **Offer:** the pins enshrine that the link scan and the audit treat a page naming a package as packaged under `packages: false`, while `{{link}}` and consent do not: **kept**.
  - **Decision: continue.** Next: the Codex findings, then CI.

- **2026-12-02 (third pulse)**: since the second pulse there is one code commit, `25580dd`, a test pin (the latch under the nested `complete()`). After it come the session-file entries on internal medicine (`f4d6a4e`, `daf57a5`) and the changelog note (`6e0908d`, `8fb226a`). Level with `origin/main` (0 behind). `scope-check` exit 0.
  - **Codex on the slice:** the round under the stop rule gave no findings. `/codex:adversarial-review` on the branch diff gave **approve, no material findings** (its own words: "full integration tests were not rerun"). **Criterion 7: met for the slice**; the close's review is still owed.
  - **CI:** PR #111 at `25580dd`: all 4 legs pass. It is re-read after this entry's push.
  - **Criterion 5 (fleet), every site reached:**
    - **identical, and reaching the settle:** `a1k9training` (second pulse), `codex`, `k9-solutions`, `pro-plumbing`, `swan-love`, `oxford-medical` (402 pages, exit 0 on both), all with `fleet-check --base main`, exit 0;
    - **identical, reaching the packages writer:** internal medicine on `fd8910ec` (Amendments), 96 packages;
    - **did not reach the settle:** `diploma-msc`, `learna-kiss` and `medulla` fail the same on main and the branch (missing model data, e.g. `Model folder empty or missing: studentStories`; their `get-data` was not run). Build folders are byte-identical. `diploma-msc` and `learna-kiss` print "DIFFERS" only on the hashes of failed pages, with the whole reports equal. That the hashes cover error text holding each install's path is inferred;
    - **could not run:** `metacarpus` (`new-cohort.js test` timed out in `spawnSync`).
  - **Criterion 6:** `budgets --check` exit 0, every key `same`.
  - **Finders:**
    - docs-sweep: no doc triggered;
    - corpse-collector: 9 rows, none made by this branch (`/code-review` is a built-in; `test/unit/kiss.test.js` and `config.nav`/`config.business` are older).
  - **Eyeball: looked, by the advisor.** The look went to the operator first, with M2 L1's `.scorm12.zip` built by this branch sent. The operator answered "Can't look: use advisor". To give the advisor behaviour to read, a scratch probe (not committed) ran the unzipped package under a stub SCORM 1.2 API in headless Chromium, through steps 6–9 of internal medicine's `docs/moodle-packaging.md`. It carries only committed values between launches and unloads the frame to see the exit. The log showed:
    - launch 1: `incomplete`; place `…/mcqs`; 3 interaction rows (q1 wrong then right, q2 right), each with its id;
    - launch 2: reopened on `…/mcqs`, both answers restored, nothing re-sent;
    - launch 3: reopened on `…/clinical-science`, still incomplete until "Mark this lesson complete" set `completed`;
    - launch 4, in review mode: nothing set, and the review note shown.

    Each launch ended with `session_time` and `LMSFinish`, and nothing was left uncommitted. **The advisor's verdict: partly.** The behaviour matches the doc, but the stub never errors, enforces no SCORM 1.2 length limits (step 10), and ran one lesson of 48. This is the third advisor look in a row, so **the next look goes to the operator first**.

  - **Version: 2.21.0, the operator's choice, the recommended option.**
  - **Open items:**
    - Done at the close: the close's Codex review; the version bump and changelog entry; `npm run gates`.
    - Out: Moodle itself. It is tracked in internal medicine's `docs/moodle-packaging.md`, "Before the programme relies on it", items 1–2.
    - Out: `diploma-msc`, `learna-kiss`, `medulla` and `metacarpus` need their data fetched to reach the settle. Not run without asking. None uses packages, and six sites that do reach the settle are identical.
    - Out: internal medicine's `chore/kiss-ssg-upgrade` (local `fd8910ec`). Pushing it is the operator's call in that repository.
    - Out: the report-section slot (the consent move).
  - **Offer:** internal medicine was upgraded in a new worktree branch from its `origin/main`, not on the checked-out `feat/doctor-feedback-rules`, where another session was committing: **kept**.
  - **Decision: ready to close.** Every open item is out or a step of the close. `/branch-close` runs only when the operator asks.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->

# Session Reflection — 2026-12-02: Learning packages, the first extension

_A Claude Code session is supervised collaboration: Claude generates, the human directs and judges. The session's quality is set by how actively the human supervised it. This reflection reads that supervision, as CPD for both._

**What we shipped:** PR #111, 2.21.0. Learning packages move behind an internal extension contract:

- `lib/extensions.js` is the registry, `SETTLE_ORDER` and one function per slot;
- `lib/learning-packages.js` holds config resolution, the `package` option check, the `references` page fact, `{{scormBridge}}`, the settle step and its two state lifetimes.

Every output is unchanged: example 13, internal medicine's 96 packages and six other fleet sites are byte-identical. Also shipped: a missing 2.12.0 upgrade note for `{{image}}` (`6e0908d`); and, in the internal-medicine repository, PR learna-ltd/internal-medicine#150 (kiss 2.8.0 → 2.19.2 and the `{{this.image}}` fix).

## Reflect — what the session was

**Planned at the destination, emergent in the route**, as the Intent said. The contract was written and critiqued before any code (`planning/plans/2026-12-02-extension-contract.md`). A fresh-context critique gave 12 findings, resolved before the first slice. The move then went in slices, each with pins seen to bite: membership, entry order, the two state lifetimes, and the latch under nested `complete()`.

The emergent part came at the end, and it was the most valuable part of the session. The operator asked whether the internal medicine project had been checked. It had not. The Amendment of the morning said "no fleet site uses learning packages", from a grep of `C:\Code\kiss` alone. The real consumer of this code lives in `C:\Code\learna-programmes`.

Following that question:

- **It found a pre-existing break.** `{{image}}` printed a field and was shadowed by the 2.12.0 helper, so internal medicine's `npm run pack` was broken on every kiss since 2.12.
- **It found a changelog gap,** the missing 2.12.0 note.
- **It turned "byte-identical to main" into something stronger:** byte-identical from the site's real 2.8.0, through 2.19.2 and main, to this branch. Main-vs-branch identity only showed that this branch changed nothing. It could not show that the output was right, because both sides were twelve minors past what the site ran.

## Evaluate — how the human supervised the AI

**Problem framing was strong at the open, and the stop rules were agreed before the reviews.** The `/branch-open` interview produced checkable criteria:

- the grep criterion;
- byte-identity of the example;
- the fleet criterion with "says whether each site reaches the moved code";
- no budget growth;
- Codex at the slice and at the close.

The Codex stop rule (scope, what counts, one round plus one confirming) was settled before the round ran, and the round ended where the rule said.

**Pushback & steering came at the one moment it mattered.** It came as one domain question, not as a design challenge: "Were you also able to see within the internal medicine project?", then "this has to be right… before we sign this off, let's make sure it's right". Claude did not hold that knowledge, and no gate could. It moved the work from "inert in sites that don't use it" to "correct in the site the feature exists for".

This is where the sum beat the parts. The operator knew where the real consumer was. Claude and the advisor knew how to build the chain of evidence:

- confirm the 2.8.0 baseline against the tag;
- trace why the resume-fix commits were not in the history (squashed into #43);
- sweep every new helper name for a field clash, not just `image`;
- show the site's own tests guard the break;
- drive the bridge under a stub LMS.

**Verification & ownership was delegated, three times running.** Every look on this branch was "looked, by the advisor". At the first pulse the operator deferred, and at the second and third answered "Can't look, use advisor". The third look was made into a real check by giving the advisor behaviour to read: a stub SCORM 1.2 API run through the site's own Moodle test steps 6–9. The advisor then made the stub honest, carrying only committed values and observing the exit. Still, the one check only the operator can make, Moodle itself, is still open. It is tracked in internal medicine's `docs/moodle-packaging.md`, not done.

**Learning engagement was thin, by the operator's own account.** At the contract stage they said they had not fully understood the choices and deferred them to the advisor. That was honest, and the record keeps it: "the advisor's decision, the operator deferring". But no one then explained the choices until they were understood. Several decisions on this branch rest on a same-family model's judgement, and the operator could not explain them afterwards. Among them: core keeps the report, `SETTLE_ORDER` is one list, and the membership pins hold an asymmetry under `packages: false`.

**Claude's miss: an inferred fact was recorded as a measured one.** The morning's Amendment was a grep of the wrong root, written as a finding. The Intent had listed "at least one fleet site builds a learning package" as **inferred**, to be checked. Claude checked it against too narrow a folder and wrote the negative as settled. Only the operator's question undid it.

**Competency level: Active supervisor**, at its lower edge. The evidence for: a planned, criteria-led branch; stop rules agreed before reviews; a draft PR at the first slice; and the decisive question asked at the right moment. The evidence against the level above, and the pull toward Assisted operator:

- every look was handed back;
- the design choices were deferred rather than understood.

**Intended versus actual supervision:** the operator intended to look at the second pulse's artefact. The look went to the advisor, three pulses running.

## Feedback — recommendations for next session

- **Claude — a negative finding about the fleet names its search root.** "No site uses X" is a claim about every consumer, so it says which folders were searched, and asks the operator where else kiss is used. The fleet is not only `C:\Code\kiss`: internal medicine is under `C:\Code\learna-programmes`. Record that in the fleet memory now.
- **Claude — when the base and branch are both past what a site runs, compare against what it runs.** Main-vs-branch identity proves "this branch changed nothing", not "the output is right". For a feature with one real consumer, build from that consumer's locked version too.
- **Operator — one look in three, yourself.** Three advisor looks in a row is the pattern the pulse skill warns of. The cheapest real one here was ten minutes: upload `m2-acute-cardiovascular-emergencies.scorm12.zip` to SCORM Cloud and click through steps 6–9. Do it before 2.21 is published, or name who will (Osian, per the doc).
- **Operator — when you defer a design choice, ask for it in one paragraph you can repeat.** Deferring to the advisor is fine. Leaving it unexplained means the next branch inherits decisions nobody on the team can defend. Ask "explain it so I could tell the T&L team" before saying "use the advisor".
- **Process — the fleet-check's site list should include every kiss consumer.** `scripts/fleet-check.mjs` takes one site at a time, and the pulse names one example site. Five of the ten v2 sites could not be run with defaults: four need a named entry, and three of those need fetched data. A committed list of sites with their entries and data steps would make the fleet criterion one command, and would have caught internal medicine on day one.
- **Both — a stub LMS probe is worth keeping.** The scratch probe (`scorm-probe.mjs`) found and showed the bridge's whole lifecycle in seconds. If SCORM work continues (Phase 4 or internal medicine's Moodle work), it belongs as a tested script, not a scratch file.

## Verdict — did we achieve the objective?

**Objective:** write the extension contract down first, then move learning packages behind it, so core reaches packages only through the contract, with nothing a site can observe changing.

**Met, with the Amendment's narrowing.** Core reaches packages only through the contract for runtime imports. The report section, `check`'s diff, the defaults and membership's effects stay in core, as the 2.21.0 changelog says.

- [x] The contract was written and critiqued adversarially before code. The 12 findings were resolved or recorded (contract §9; first pulse).
- [x] No core module imports the four package modules except at the registration point (grep; second pulse).
- [x] `npm run gates` is green: test, lint, typecheck, format, pack, budgets (this close). Asserted values are unchanged, and the paths moved as the second widening allows.
- [x] The packages example is byte-identical from the base and the branch (8 files; second pulse).
- [x] The fleet check is identical, and says whether each site reaches the moved code:
  - six sites reach the settle and are byte-identical: a1k9training, codex, k9-solutions, pro-plumbing, swan-love, oxford-medical;
  - internal medicine reaches the writer, with 96 packages byte-identical;
  - three sites failed alike without their data and one could not run, each named.
- [x] No budget grows beyond the agreed `coreLines`/`claudeMdBytes` re-records; `privateReach` and `testPrivateReach` stay 0 (`budgets --check` all `same`).
- [x] Codex reviewed the slice: no findings under the stop rule, plus an adversarial review that approved. At the close it reviewed the whole 230 KB branch diff: "No actionable regressions".

**What is concretely better:**

- The next five Phase 4 moves have a written contract and a registry to land in.
- Internal medicine's packaging is unbroken on current kiss (PR #150).
- No site upgrading past 2.12 is now left without warning about `{{image}}`.

**Still open:**

- Moodle itself (internal medicine's `docs/moodle-packaging.md`, items 1–2).
- The report-section slot, at the consent move.
- The four fleet sites that need data to reach the settle.
- Publishing, at the end of Phase 4.
