---
branch: refactor/consent-embeds-extension
base: main
status: closed
opened: 2026-12-03
consolidated: 2026-12-04
scope: lib/**, test/**, types/**, AIKB/**, scripts/**, planning/**, examples/14-consent/**, CHANGELOG.md, CLAUDE.md, GUIDE.md, llms.txt, README.md, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json
---

# Session — 2026-12-03: Consent and embeds become built-in extensions

## Intent (captured at /branch-open)

**Objective:** Phase 4, step 3 of the roadmap: consent and click-to-load embeds move behind the extension contract (`lib/extensions.js`), still in the box. With them go everything earlier steps parked for this one: `{{image}}`, `imageMarkup` and the image index, which embed's poster shares; the report-section slot, specified here; and packages' and images' report sections, which then leave core for it.

**Success criteria:**

- [ ] **Design first.** The report-section slot, the derived config key (`embeds` resolved from the resolved `consent`), the widened helpers' context (`lookupPage`, the banner hashes) and the seam that lets `{{embed}}` draw its poster with `{{image}}`'s code are written into `planning/plans/2026-12-02-extension-contract.md` as a dated section. One fresh-context agent reads that section adversarially before any code is built on it. Its findings and what was done about each are logged.
- [ ] **Consent is an extension.** Its config, its seven helpers, the `bannerRegistry` and `consentClient` settle steps, its per-instance and per-build state and its report section all go through the contract. `lib/config.js`, `lib/handlebars-helpers.js` and `lib/build-finish.js` no longer import `consent.js`, `consent-client.js`, `consent-gate.js`, `consent-ui.js` or `consent-record.js`.
- [ ] **Embeds and `{{image}}` are extensions.** `{{embed}}`, `{{image}}`, `imageMarkup` and the image index go through the contract. `lib/config.js`, `lib/handlebars-helpers.js` and `lib/build-state.js` no longer import `embed.js` or `images.js`. The cache-safety check (`assertImageCacheIsSafe`) either moves or stays in core. Either way the contract section says which and why.
- [ ] **The report section is a slot.** `lib/build-finish.js` and `lib/build-report.js` assemble consent's, images' and packages' report sections through it. The `BuildReport` JSON a site gets is unchanged key for key, and `types/` is regenerated. If the public type has to change, that is an Amendment and the bump becomes a minor.
- [ ] **Settle order unchanged.** `SETTLE_ORDER` is the same list in the same order: `purge, images, redirects, bannerRegistry, consentClient, …`.
- [ ] **Fleet identical.** Every site in `scripts/fleet-sites.json` builds byte-identical from main and from the branch, with the same reports (durations aside). Otherwise each difference is explained. Each verdict says what it reached. a1k9training carries embeds: `{{embed 'youtube' … poster=…}}` at `src/pages/courses/course.hbs:50`, plus 10 `{{image}}` templates. A site that reaches none of the moved code is named as such.
- [ ] **Consent's evidence: example 14.** `examples/14-consent` is built from main and from the branch. The two build folders are compared byte for byte and the two reports key by key. This stands in for a fleet site, because none sets `config.consent` (grep of `C:\Code\kiss`, 2026-12-03). It is the operator's choice (2026-12-03).
- [ ] **Operator's own look.** One consent page from example 14, built from main and from the branch, with its banner and an embed. The operator opens it themselves, or it is sent to their phone. It is recorded as **looked** only on the operator's word, not the advisor's.
- [ ] **Independent review.** Codex on the first engine slice (at a pulse) and at the close, looping fix → Codex under a stop rule agreed before the first round.
- [ ] **Gates green.** `AIKB/` docs for every moved module, for `extensions.md`, `handlebars-helpers.md`, `build-finish.md` and `build-report.md` are updated in the same commits. Before the commit that moves a name, `git grep` it across `AIKB/`, `CLAUDE.md` and `lib/` comments (the feedback from 2026-12-03).

**Non-goals / out of scope:**

- Writing the contract down as a finished document (the roadmap's next item, after the three moves).
- Audit checks as contributions. Redirects, cache headers and security headers as host adapters. Model schemas.
- The commands, agent-lines and dependencies slots: `kiss-ssg images`, `kiss-ssg css`, `sharp` (deferred to Phase 5).
- `thirdPartyOrigins` leaving `audit.js`. It moves with audit checks; consent's report may read it through core.
- Any change in what consent, embeds or `{{image}}` produce.
- Publishing. No `/kiss-publish` until every Phase 4 migration has merged (operator, 2026-12-03).
- Issues #109 and #110.

**Impact surface:** engine internals. No config key, helper name, default, output or report key a site can observe changes. Planned bump: patch, 2.21.2 (operator, 2026-12-03). It becomes a minor only by an Amendment, if the public `BuildReport` type has to change.

**Expected shape:** between. The contract's §7 table maps the consent rows, and steps 1 and 2 set the pattern. The report slot, the derived config key and the image-poster seam are new design, and that is where the contract may have to move.

**Assumptions:**

- Measured 2026-12-03:
  - `lib/config.js:1149` resolves `consent` and `:1160` resolves `embeds` from it (`resolveEmbeds(supplied.embeds, config.consent)`).
  - `config.js:682` defines `assertImageCacheIsSafe`; it is called at `:1209`.
- Measured 2026-12-03:
  - `lib/build-finish.js` imports `bannerRegistry` and `consentReport` (`consent.js`), `consentClientName` and `consentClientSource` (`consent-client.js`), and `thirdPartyOrigins` (`audit.js`).
  - Its steps are `bannerRegistry` (`:997`) and `consentClient` (`:1000`).
  - Its per-build state is `state.build.runs.bannerRegistry` and `state.build.runs.consentClient`.
- Measured 2026-12-03:
  - `lib/handlebars-helpers.js` imports from `consent-client.js`, `consent-gate.js`, `embed.js`, `consent-record.js`, `image-header.js` and `images.js` (`createImageIndex`).
  - `imageMarkup` (`:862`) is called by `image` (`:847`) and by embed's poster (`:1004`).
  - `lookupPage` reaches the helpers from `kiss.js:745`.
- Measured 2026-12-03: `lib/build-state.js:6` imports `createImageIndex`, and `:261` makes `imageIndex` per instance.
- Measured 2026-12-03 (`wc -l`): the six consent and embed modules are 4,437 lines. `handlebars-helpers.js` is 1,042.
- Measured 2026-12-03:
  - No fleet site sets `config.consent`.
  - a1k9training uses `{{embed}}` with a poster and no `config.consent`.
  - diploma-msc and learna-kiss hand-roll a consent-gated chat widget without kiss's consent.
  - `examples/14-consent/router.js` sets it.
  - `npm run eg14` builds it through `kiss-ssg build`.
- Inferred: example 14 resolves kiss from the working tree, so its base-vs-branch comparison needs a base checkout, such as a worktree of `main` or a packed tarball. The mechanism is chosen at that slice.
- Inferred: steps 1 and 2 kept the report JSON identical by having core read extension state. Moving the three report sections onto one slot can keep that JSON identical, because the slot only changes who writes each section, not its key or position.

**Delegation convention:** one session. This session briefs, builds and verifies. Subagents do read-only work only: the adversarial read of the contract section and the fresh-context changelog check. Agents never commit.

**Independent review:** Codex at the first engine slice (a pulse) and at the close (operator, 2026-12-03).

**Contract:** `planning/plans/2026-12-02-extension-contract.md`, amended in place with a dated section.

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-03: the criteria after the contract's adversarial read.** The read found 0 blockers, 3 majors and 7 minors. The contract section was revised in place, and these criteria move with it:
  - **"The report section is a slot" narrows to `collect`.** This was the operator's choice: build-report.js importing the registry would load every extension into every `kiss-ssg` command, because `bin/kiss-ssg.js:28` imports `formatReport` at its top. Extensions supply each section's raw value through `reportInputs`. The mapping, failure rules, summary lines and `packageSize` stay in `build-report.js`, which keeps importing only `node:path`. The criterion now reads: "`lib/build-finish.js` collects consent's, images' and packages' report sections through the slot; the report JSON and summary are unchanged".
  - **"Embeds and `{{image}}` are extensions": `build-state.js` keeps its `images.js` import** (`createImageIndex`). The image index stays core state. It is reset in place, and core's cache headers and watch rebuild read it, as do two extensions' markup through the helpers' context.
  - **"Consent is an extension" widens.** `lib/kiss-page.js` no longer imports `consent-gate.js`: the wiring check moves through a new `pageChecks` slot. `audit.js` keeps its `consent.js` import, because audit checks move later.
  - **A count fixed.** Consent has six `consent*` helpers plus `{{embed}}`, not "seven helpers" plus embed.
  - **The helper order pin measured something the design had missed.** kiss's `{{embed}}` overrides handlebars-layouts' `embed`, so that key sits in layouts' place. `HELPER_ORDER` governs the other eight.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2026-12-03, pulse 1 (after slice 2, `4722d76`).** No commits behind `origin/main`; scope check clean.
  - **Criteria:**
    - **Design first: met.** The section was drafted (`fc028aa`), then read by a fresh-context agent (0 blockers, 3 majors, 7 minors). It was revised after the operator chose collect-only (`43df409`). The criteria that moved are in the Amendment.
    - **Consent: not yet. Embeds and `{{image}}`: not yet.**
    - **Report slot: partial.** Packages and images collect their own sections (`4722d76`); consent's comes in slice 4.
    - **Settle order: holding.** `test/unit/extensions.test.js` passes.
    - **Fleet: partial.** Three sites reaching the changed path:
      - `Fleet check: a1k9training, main (09502e0, 2.21.1) against HEAD (4722d76, 2.21.1): identical.` Reached: 20 pages; purge (1 stylesheet); `{{image}}` (447 variants, all from the cache).
      - `Fleet check: k9-solutions, … identical.` Reached: 11 pages; `{{image}}` (36 variants, all from the cache).
      - `Fleet check: packages-site, … identical.` Reached: 48 pages; packages (96).
      - All three: "diffReports moved nothing; whole reports equal, durations aside", so the `packages` and `images` keys came through `collect` unchanged.
    - **Example 14: not yet.**
    - **Review: round 1 clean.** Codex reviewed the branch diff against `main`: "No actionable regressions were identified. Tests were not run".
    - **Gates: partial.**
      - `npm test` exit 0 (5,433 passed, 48 skipped), with typecheck, lint and format clean locally.
      - CI on draft #113 failed `budgets` on all four legs (`coreLines` +54). It was re-recorded in `9d91e06` and pushed; the re-run is read at the next pulse.
      - My local run skipped `budgets`, which is why CI found it.
    - `red-first`: `test/integration/extension-pins.test.js PASSED at main (09502e0), 2026-12-03, so it proves nothing`. That is a pin's expected result. The helper and report pins were seen to fail under scratch edits, restored before `5b7c897`.
  - **Draft PR: yes** (operator), #113, after a clean cheap secrets scan.
  - **Codex stop rule** (operator, against the recommendation): act on any P1/P2 Codex reports until a round has none. Reason, verbatim: "I want comprehensive cover for the code review. Code quality is more important than time or tokens".
  - **Eyeball: looked, by the advisor** (the operator could not look). The question: is it acceptable that `build-report.js` keeps three extensions' mapping, failure rules and summary lines into Phase 5 (contract §4.7)? Verdict: acceptable. The roadmap's Phase 5 table puts "the report" in `@kiss-ssg/core`, and the exit test is an import test that `build-report.js` passes. Carried forward: the roadmap says an extension declares "its section of the build report", which collect-only half-meets. That is a question for the "write the contract down" step. This is the fourth advisor look in a row across branches, so **the next look goes to the operator first**: example 14's consent page, sent to their phone.
  - **Offer:** the image index stays core state (`build-state.js` keeps `createImageIndex`). Operator: **keep**.
  - **Open items:**
    - **Done in slice 4:** see the wiring-check pin fail under a scratch edit.
    - **Done before slice 4:** pins for an external `ui.logo` on a site with a path prefix, and for a packaged page using the consent helpers (read `consent.test.js:643–671` first).
    - **Done at the next pulse:** read #113's CI after `9d91e06`.
    - **Out:** the roadmap's "its section of the build report" question goes to the contract write-up (a non-goal here); Dependabot #18 is outside this branch.
  - **Decision: continue to slice 3.**

- **2026-12-03, pulse 2 (after slice 3, `1f36e48`, budgets `57ed13e`).** No commits behind `origin/main`; scope check clean.
  - **Slice 3 was re-cut** (recorded in the contract's slice order). `{{image}}` sits between `consentScript` and `embed` in the helper key order. So `{{image}}`, the six consent helpers and `{{embed}}` moved together into the images extension and `lib/consent-manager.js`, behind `HELPER_ORDER` and `provides`. Consent's config, page check, steps and report collection are left for slice 4.
  - **Criteria:**
    - **Consent: partial.** The helpers and banner texts moved. `config.js`, `kiss-page.js` and `build-finish.js` still import consent modules; that is slice 4.
    - **Embeds and `{{image}}`: met for the helpers** (`handlebars-helpers.js` imports no consent, embed or image module). `config.js` still resolves `embeds` (slice 4).
    - **Report slot: partial,** as at pulse 1.
    - **Settle order: holding.**
    - **Fleet: partial.** Three sites, branch at `57ed13e`, all `identical`, whole reports equal, durations aside:
      - a1k9training: 20 pages; purge; `{{image}}` (447 variants, cached). Its branch build of `courses/puppy-socialisation.html` renders `data-kiss-embed` with `kiss-embed__poster`, so the poster path through `provided.imageMarkup` was reached. The `Reached:` line does not name embeds; this was read from the build.
      - k9-solutions: 11 pages; `{{image}}` (36 variants).
      - packages-site: 48 pages; packages (96).
    - **Example 14: met for this slice.** `Fleet check: 14-consent, main (09502e0, 2.21.1) against HEAD (57ed13e, 2.21.1): identical.` 5 pages; consent reached; 20 files byte for byte; whole reports equal. Its pages call all six consent helpers and a consent-governed `{{embed}}` (no `poster=`). The run went through `node scripts/fleet-check.mjs examples/14-consent --base main --entry router.js`, which copies the folder and installs each tarball, so `import Kiss from 'kiss-ssg'` resolves to the tarball.
    - **Operator's look: met.** See below.
    - **Review: Codex round 2 clean.** On the branch diff against main: "The refactor preserves helper behavior, registration order, report collection, and banner-state lifetime. No actionable regression was identified"; it ran no tests. Under the operator's rule, a round with no P1/P2.
    - **Gates: partial.**
      - `npm test` exit 0 (5,443 passed, 48 skipped); typecheck, format clean; lint has the three older warnings.
      - The helper-order pin was seen to fail with `consentScript` and `image` swapped in `HELPER_ORDER`, restored with Edit. A `git checkout` of the file was refused by the permission classifier: it would have discarded the slice's uncommitted work.
      - The external-logo pin (`c5b5a6a`) passes on main and was seen to fail with the logo routed through `consentUrl`.
      - Budgets re-recorded in `57ed13e`: `coreLines` +145, `claudeMdBytes` +119 (the new row), `anyAnnotations` 68 → 67. The first draft added `{any}`s the original never had (84); they were removed.
      - CI on #113 at `57ed13e`: ubuntu floor, windows 24 and windows floor pass; ubuntu 24 pending, read at the next pulse.
  - **Eyeball: looked** (the operator, on their own device). Example 14's home page from the branch build at 390 px, the consent banner showing (logo, policy link, Accept all, Reject all, Choose cookies), sent with `SendUserFile`. The operator's word: "Looked: it's right". `scripts/screenshot.mjs` could not run: Playwright had no Chromium for its version. A scratch script used its `serveFolder` with the Chromium already on disk (`chromium-1254`).
  - **Offer:** `lib/consent-manager.js` keeps its own copies of `NOT_OURS` and `splitSuffix`, because `utils.js` is in the public type closure. Operator: **keep**.
  - **Open items:**
    - **Done in slice 4:** see the wiring-check pin fail under a scratch edit.
    - **Done at the next pulse:** read the ubuntu 24 leg at `57ed13e`.
    - **Out:** as at pulse 1.
  - **Decision: continue to slice 4.**

- **2026-12-03, pulse 3 (after slice 4, `d265f98`, budgets `efac0dc`).** No commits behind `origin/main`; scope check clean; budgets check exit 0.
  - **Criteria:**
    - **Design first: met** (pulse 1).
    - **Consent: met.** Its config (two keys, `embeds` through `tools.resolved`), helpers, wiring check (a new `pageChecks` slot), two steps, both state homes and report `collect` go through the contract. `grep -ln "from './(consent|consent-client|consent-gate|consent-ui|consent-record|embed)\.js'" lib/*.js` lists only `audit.js` (out: audit checks move later), the leaves themselves and `consent-manager.js`.
    - **Embeds and `{{image}}`: met as amended.** `config.js`, `handlebars-helpers.js` and `build-state.js` import no `embed.js`. `build-state.js` keeps `createImageIndex` (Amendment 1, operator kept it at pulse 1).
    - **Report slot: met as amended.** Packages, images and consent collect through the slot. Their mapping and summary stay in `build-report.js`, which imports only `node:path`.
    - **Settle order: met.** `SETTLE_ORDER` unchanged; `test/unit/build-finish.test.js` and `test/unit/extensions.test.js` pass.
    - **Fleet: met.** All 10 sites in `scripts/fleet-sites.json`, branch at `efac0dc`, `identical`, whole reports equal, durations aside:
      - Reaching the moved code: a1k9training (purge; `{{image}}` 447 variants, cached; `{{embed}}` with a poster, read from the build at pulse 2), k9-solutions (`{{image}}` 36), diploma-msc (purge; 673 pages), packages-site (packages 96).
      - Reaching none of purge, `{{image}}`, packages or consent: pro-plumbing (7 pages), swan-love (11), oxford-medical (402), learna-kiss (151), medulla (1,148), metacarpus (101). Their pages still render through the new helper registry and page check, but they are not evidence for the moved features.
      - No `.env` copy was left in the temp folders (`find`, no output).
    - **Example 14: met.** `Fleet check: 14-consent, main (09502e0, 2.21.1) against HEAD (efac0dc, 2.21.1): identical.` 5 pages, consent reached, 20 files byte for byte (the client file and `cache-headers.json` among them), whole reports equal. It sets no `endpoint`, so `consent-banners.json` is not among them; `test/integration/consent.test.js` covers that file.
    - **Operator's look: met** (below, and pulse 2).
    - **Review: met for the mid-branch rounds.** Codex round 3 on the branch diff against main: "No actionable regressions were found in the extension extraction or its integration with rendering, build state, and reporting. A read-only smoke check confirmed configuration resolution, helper registration, and embed rendering; the full test suite was not run." Three rounds in a row with no P1/P2. The close's round is still owed.
    - **Gates: partial.**
      - `npm test` exit 0 (5,447 passed, 48 skipped); typecheck exit 0; format exit 0; lint has the three older warnings in `consent-client.js` and `embed.js`.
      - CI on #113 at `efac0dc`: all four legs pass, including ubuntu 24 (14m33s), the leg owed since pulse 2.
      - The full `npm run gates` runs at the close.
    - **Pins seen to fail under scratch edits, each restored with Edit:**
      - the wiring pin, with the check returning `null` (2 tests failed);
      - a new cache-header pin (`names the cached client immutable in the cache headers`), with the client step's `clientName` record removed.
    - **Budgets:** `coreLines` +107, re-recorded in `efac0dc`.
  - **Eyeball: looked** (the operator, on their own device). Example 14's "Watch a roast" page from the branch's final build at 390 px, before and after Accept all, sent with `SendUserFile`. The client script loaded; after the tap the page said "Your cookie choice is saved." and the embed loaded the frame; no failed request or page error. The operator's word: "Looked: it's right".
  - **Offer:** core's cache-header step reads the client's name from `state.build.extensions.consent.clientName` instead of computing it. Operator: **keep**.
  - **Version: patch, 2.21.2** (operator, the recommendation). The public closure is unchanged, and no config key, helper, message or output changed.
  - **Close's finders, run here:**
    - **docs sweep:** the triggered docs are this branch's `AIKB/` edits, each updated in its slice. `llms.txt`, `GUIDE.md` and `README.md` are untouched, because no public API moved.
    - **corpse scan:** 9 rows, none this branch's:
      - `test/unit/kiss.test.js` is named as absent on purpose;
      - `/code-review` is a built-in skill;
      - `config.nav` and `config.business` are a site's own keys in `GUIDE.md` examples.
    - Check 8 (AIKB behind modules) clean.
  - **Open items:** none in the branch's theme. **Out:**
    - the roadmap's "its section of the build report" question goes to the contract write-up;
    - Dependabot #18;
    - the remaining Phase 4 moves (writing the contract down, audit checks, host adapters, model schemas), each a later branch the operator opens.
  - **Decision: ready to close.** `/branch-close` is the operator's to type.

- **2026-12-03, pulse 4 (the advisor's read of where we landed, `51c9d75`, budgets `a49fafe`).** The operator asked the advisor whether anything was left before wrapping up.
  - **One blocker found and fixed.** `lib/consent-manager.js` had no `test/unit/` sibling, and the close's coverage gate would have stopped on it. No pulse ran `/test-coverage-check` after the module was added.
    - `test/unit/consent-manager.test.js` covers every slot.
    - One assertion was seen to fail with `embeds` ignoring the resolved consent, then restored.
    - `test/unit/responsive-images.test.js` gained the images extension's `provides`, `helpers` and `report` slots.
    - The added-module check now lists only `consent-manager.js`, and its test exists.
  - **Docs the sweeps missed, fixed:**
    - `consent-manager.js`'s header (written at slice 3) now names slice 4's slots.
    - `AIKB/responsive-images.md` and `AIKB/learning-packages.md` list their new slots. The latter no longer says consent lives in `handlebars-helpers.js`.
    - A grep of `consentClientName|consentClientSource|loadMinifier` across `AIKB/` found nothing else stale.
  - **The contract gains a dated "built as" note:** `provides` takes `(hbs, context)`; the bare-caller `images` default is built in the provider; the helper context's actual fields; and the rest the write-up should start from.
  - **Evidence:**
    - `npm test` exit 0 (5,459 passed, 48 skipped); typecheck exit 0; format exit 0; lint has the three older warnings.
    - Budgets re-recorded (`coreLines` +6, the header).
  - **CI at `a49fafe`:**
    - the first run failed one test on ubuntu floor: `test/integration/run-dev.test.js`, "serves the built page on the port, and when the command is killed outright the child goes with it". The log carries no assertion detail.
    - The same push passed the other three legs, `efac0dc` passed all four, and the push changed only a comment in `lib/` plus tests and docs, none of them the dev command.
    - The test passed 3 of 3 locally (Windows), and the re-run of the failed job passed. All four legs are green.
    - **Recorded as a flake, not investigated.** There is no prior flake of this test on record. If it recurs, it earns a look under the dev-watcher rule (`AIKB/rebuild.md` Known knowns).
  - **Open, for the operator; not this branch's:**
    - **The Phase 4 exit question.** Do sitemap, `llms.txt`, feed, robots and the dev server count as feature modules under "`lib/kiss.js` imports no feature module"? It sizes the rest of the phase.
    - **Dependabot #18** (high) on `main`, before `/kiss-publish`.
    - **From PR #112:** Copilot's two threads have no reply. Whether the symlink test runs on Ubuntu CI is not confirmable from the logs, which carry no per-file test output.
  - **Decision: ready to close.**

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->

# Session Reflection — 2026-12-04: Consent and embeds become built-in extensions

_A Claude Code session is supervised collaboration: Claude generates, the human directs and judges. The session's quality is set by how actively the human supervised it. This reflection reads that supervision, as CPD for both._

**What we shipped:** PR #113, 2.21.2. `lib/consent-manager.js` (new) holds consent and `{{embed}}` as one built-in extension: two config keys, seven helpers, a page check, two settle steps, two state homes and a report `collect`. `{{image}}` moved into `lib/responsive-images.js`, which `provides` `imageMarkup` to the embed poster. Packages, images and consent collect their report sections through a new slot. `lib/extensions.js` gained `HELPER_ORDER`, `provides`, `pageChecks`, `report` and array `config`. Key commits: `5b7c897` (pins first), `4722d76` (report slot), `1f36e48` (helpers), `d265f98` (consent's remainder), `51c9d75` (the advisor's gaps), `b44c440` (bump).

## Reflect — what the session was

**Framed well, and more planned than the Intent's "between" predicted.** The open settled six choices with the operator:

- the full scope;
- example 14 as consent's evidence, since no fleet site sets `config.consent`;
- here, not a worktree;
- patch;
- Codex at the first slice and at the close;
- design first, then an adversarial critique.

The critique (0 blockers, 3 majors, 7 minors) moved the design before any code: collect-only reports, the image index kept in core, and a `pageChecks` slot. Later, it moved only once. Slice 3 was re-cut when the measured helper order put `{{image}}` between `consentScript` and `embed`, so the helpers moved together. The pins written before the move (`5b7c897`) are what showed it. That is the planned shape working: the design was checked against measurements, not re-planned.

## Evaluate — how the human supervised the AI

**Pushback & steering: strong, with reasons on the record.** The operator went against my recommendation once, on the Codex stop rule. They asked to act on any P1/P2 until a round has none, and gave the reason in their own words: "Code quality is more important than time or tokens". They kept every offered decision only after reading it:

- the image index in core;
- `NOT_OURS` copied, not imported;
- the cache headers reading `clientName`.

**Verification & ownership: the operator's own eyes came back.** Pulse 1's look was the fourth advisor look in a row across branches. The pulse named that streak and gave the next look to the operator. They looked twice on their phone, at example 14's banner and then before and after Accept all: "Looked: it's right". This is the first branch in a while where the eyeball criterion was met by a person, not by a stand-in.

**Where supervision was intended versus where it happened.** The operator handed over the run ("I'm keen to finish phase 4. Do what you need to"), and I ran slices 3 and 4 with a pulse after each. Pulse 3 declared "ready to close", and that was wrong. `lib/consent-manager.js` was added in slice 3 with no `test/unit/` sibling, and `/branch-pulse` Step 3 says a new module gets `/test-coverage-check`. Neither pulse 2 nor pulse 3 ran it. What caught it was the operator's own extra checkpoint: "Ask the advisor what it thinks of where we landed". Without that question, the close's coverage gate would have stopped the ritual cold. The operator's instinct to add one more independent read before wrapping up was the supervision that held. My own pulse did not.

**Iteration discipline: good cadence, uneven checks.** There were four pulses across four slices. Each ran the fleet or example 14, and each read CI on the draft PR. The fleet ran at every engine slice, not only at the end. But my local checks were a subset. Pulse 1 skipped `budgets`, and CI failed on all four legs for `coreLines`. My doc greps also searched the names I remembered, not the names the diff deleted. `AIKB/handlebars-helpers.md` still named `writeConsentClient` in `build-finish.js` until the close's docs sweep.

**Harness leverage: high.** The session used:

- a fresh-context critique of the contract;
- Codex in four rounds on the whole branch, plus one on the close's range, all clean;
- a draft PR from pulse 1, so CI ran on Linux and the Node floor at every slice;
- the advisor at the operator's request;
- a fresh-context check of the changelog. It marked the `{{scormBridge}}` sentence false: that helper was already the extension's on `main` (`git show main:lib/learning-packages.js`, line 235). This is the third branch where this check caught a sentence wider than the code.

**Competency level: Active supervisor.** The operator framed the work before code, stated reasons when overriding, looked at the artefact themselves, and added the checkpoint that found the blocker. It falls short of Agentic engineering lead because the review stop rule and the closing check were reactive asks, not structure set at the open. They worked, but they worked because the operator remembered to ask.

## Feedback — recommendations for next session

- **Claude: run `/test-coverage-check` at the pulse after any slice that adds a `lib/` module.** It is already `/branch-pulse` Step 3, and I skipped it twice. A `ready to close` on a branch with a new module needs this check's output in the pulse entry, or it is not a decision.
- **Process: add `/test-coverage-check --gate` to `/branch-pulse` Step 6's "close's finders" list.** That list runs the docs sweep, corpse scan and budgets "so the close confirms what this pulse found"; the coverage gate is the one close stop it leaves out. Add it beside `budgets.mjs --check`.
- **Claude: run `npm run gates` before pushing a slice, not a subset.** `budgets` failed CI on all four legs at pulse 1 because my local run left it out. The whole battery takes about five minutes; a red CI round costs a pulse.
- **Claude: derive the doc grep from the diff, not from memory.** Before a commit that moves code, list the identifiers the diff removes (`git diff -U0 <base> -- lib | grep '^-'` on functions and exports) and grep each across `AIKB/`. A grep of three remembered names missed `writeConsentClient`.
- **Operator: keep the "ask the advisor before wrapping up" checkpoint.** It found the one blocker every pulse had passed. It is cheapest just before `/branch-close`, when nothing is pending.
- **Operator: settle the Phase 4 exit question before the next `/branch-open`.** Do sitemap, `llms.txt`, feed, robots and the dev server count as feature modules? It decides whether Phase 4 is three branches from done or seven.

## Verdict — did we achieve the objective?

**Met.** Consent, embeds, `{{image}}` and three report sections are behind the contract, and nothing a site sees changed.

- [x] **Design first:** drafted (`fc028aa`), critiqued by a fresh-context agent (0/3/7), revised (`43df409`), findings logged in the Amendment.
- [x] **Consent is an extension, as amended.** Only `audit.js` (out of scope), the leaves and `consent-manager.js` import consent modules. `kiss-page.js` reaches the check through `pageChecks`.
- [x] **Embeds and `{{image}}`, as amended.** `config.js` and `handlebars-helpers.js` import no `embed.js` or `images.js`. `build-state.js` keeps `createImageIndex` (Amendment 1).
- [x] **Report slot, as amended (collect-only).** The report JSON is unchanged: the fleet's whole reports were equal.
- [x] **Settle order unchanged:** `test/unit/extensions.test.js` and `build-finish.test.js` pass.
- [x] **Fleet identical:** all 10 sites at `efac0dc`. Three reach the moved code: a1k9training (`{{image}}` 447 and an embed poster), k9-solutions (`{{image}}` 36) and packages-site (96 packages). The other seven are named as reaching none of it.
- [x] **Example 14:** identical at `efac0dc`, 20 files and the whole report. `consent-banners.json` is covered by integration tests, because the example sets no `endpoint`.
- [x] **Operator's own look:** looked, twice, on the operator's word.
- [x] **Independent review:** Codex rounds 1–4 on the branch diff and a fifth on `4a7897a..HEAD`, all with no P1/P2. The operator's stop rule is met.
- [x] **Gates green:** `npm run gates` exit 0 at the close; CI green at `a49fafe`.
  - The "docs in the same commits" half slipped. Four doc lines were fixed after their slices: the `consent-manager.js` header, `AIKB/responsive-images.md` and `AIKB/learning-packages.md` by the advisor's read, and `AIKB/handlebars-helpers.md` by the close's sweep.

**Measurable impact:** two more of Phase 4's three feature moves are behind one interface. `lib/handlebars-helpers.js`, `lib/config.js`, `lib/build-finish.js` and `lib/kiss-page.js` import no consent, embed or image-markup module. The next step, writing the contract down, has a "Built as" note to start from instead of the draft.

**Open, none of it this branch's:**

- the Phase 4 exit question;
- Dependabot #18, before `/kiss-publish`;
- PR #112's Copilot threads and whether its symlink test runs on Ubuntu;
- the `run-dev.test.js` flake on ubuntu floor, recorded and not investigated;
- the roadmap's "its section of the build report" wording, for the contract write-up.
