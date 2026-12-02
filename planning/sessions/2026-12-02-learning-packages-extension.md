---
branch: refactor/learning-packages-extension
base: main
status: open
opened: 2026-12-02
scope: lib/**, test/**, AIKB/**, types/**, planning/**, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, plugins/**/plugin.json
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

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
