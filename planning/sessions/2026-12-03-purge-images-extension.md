---
branch: refactor/purge-images-extension
base: main
status: open
opened: 2026-12-03
scope: lib/**, test/**, types/**, AIKB/**, scripts/**, planning/**, CHANGELOG.md, CLAUDE.md, GUIDE.md, llms.txt, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, .claude/skills/branch-pulse/**, .claude/skills/branch-open/**, .gitignore
---

# Session — 2026-12-03: CSS purge and image encoding become built-in extensions

## Intent (captured at /branch-open)

**Objective:** Phase 4, step 2 of the roadmap: CSS purge and image encoding move behind the extension contract (`lib/extensions.js`), still in the box, so the contract proves it can hold settle steps that rewrite pages and a helper with a cache. The fleet check first becomes one command over every kiss consumer, the CMS sites included, so the evidence reaches the pages these steps rewrite.

**Success criteria:**

- [ ] **Fleet tool, first slice.** A committed list of every kiss consumer (name, build entry, whether it needs fetched data and how), and a `scripts/fleet-check.mjs` option that runs the list, CMS sites included (fetch data in a scratch copy, delete every `.env` copy after). The list holds no absolute local path (the repo is public); paths resolve from a root on this machine. Tested in `test/unit/`.
- [ ] **Each fleet verdict says whether the site reached the changed path**: purge (a1k9training, diploma-msc configure `assets.purge`) and `{{image}}` (a1k9training: 10 templates; k9-solutions: 2), measured 2026-12-03. A site that reaches neither is named as such, not counted as evidence.
- [ ] **Purge is an extension.** Its config (`assets.purge`), its settle step `purge`, and nothing else of it is imported by core except through `lib/extensions.js`. `lib/build-finish.js` and `lib/config.js` no longer import `lib/css-purge.js`. (`lib/css-audit.js`, the `kiss-ssg css` command, may keep importing it: commands are a reserved slot.)
- [ ] **Image encoding is an extension.** `{{image}}`, the `images` settle step, `assets.images` and its cache-safety check go through the contract. `lib/handlebars-helpers.js`, `lib/build-finish.js`, `lib/config.js` and `lib/build-state.js` no longer import `images.js` / `image-encode.js` / `images-sweep.js` directly (`run-state.js`'s `sweepRequest` and `bin/`'s `kiss-ssg images` stay: commands are reserved).
- [ ] **The config slot learns a path** (`assets.purge`, `assets.images`): no site edits its config. The contract file is amended in place, with a dated section, before code is built on it, and that amendment gets one fresh-context adversarial read.
- [ ] **Settle order unchanged**: `SETTLE_ORDER` still begins `purge, images`, and the build report is unchanged in shape.
- [ ] **Fleet identical**: every site in the list builds byte-identical from main and the branch, and the same reports (durations aside), or each difference is explained.
- [ ] **Operator's own look**: one real fleet page with `{{image}}` and a purged stylesheet, built from main and from the branch, opened side by side by the operator (sent to the phone if away from the desk). Recorded as **looked** only with the operator's word.
- [ ] Independent review: Codex on the first engine slice (at a pulse) and at the close.
- [ ] Gates green; `AIKB/` docs for each moved module and for `extensions.md` updated in the same commits.

**Non-goals / out of scope:**

- `kiss-ssg images` and `kiss-ssg css` moving behind the contract; the commands and dependencies slots (designed after consent, when the contract is written down).
- Dropping `sharp` from core (Phase 5's package split).
- Consent and embeds (step 3).
- Any change in what purge or image encoding produce.
- Publishing: no `/kiss-publish` until every Phase 4 migration has merged (operator, 2026-12-03).
- Issues #109 and #110.

**Impact surface:** engine internals, plus tooling: no config key, helper, default or output a site can observe changes; `scripts/fleet-check.mjs` and its site list are dev tooling.

**Expected shape:** between — the move is mapped by the contract's §7 table and the learning-packages precedent; the config-path slot and the helper's cache/index state are where the contract may have to move.

**Assumptions:**

- Measured 2026-12-03: `lib/config.js:1187-1188` resolves `config.assets.purge` and `config.assets.images`; `config.js:687-709` checks `assets.images.cache` against `folders`.
- Measured 2026-12-03: core imports of the moving modules are `build-finish.js` (css-purge, image-encode, images-sweep), `config.js` (css-purge, images), `build-state.js` (images: `createImageIndex`), `handlebars-helpers.js` (images), `css-audit.js` (css-purge), `run-state.js` (images-sweep).
- Measured 2026-12-03: `sharp` is a plain `dependencies` entry, imported lazily (`image-encode.js:66`, `images-sweep.js:296`).
- Measured 2026-12-03: a1k9training (`router.js:49`) and diploma-msc (`config/assets.js:11`) configure purge; a1k9training (10) and k9-solutions (2) have templates calling `{{image`. No other fleet site, and not internal medicine.
- Inferred: `{{image}}`'s position among the built-in helpers matters (a site helper of the same name, and the 2.12.0 field-shadowing note), so the helpers slot must register it where it is registered today.
- Inferred: the image index in `build-state.js` is per-build state that the contract's state slot (§4.6) can hold.
- Measured 2026-12-03: the repository is public; site names and entries are already committed (`planning/benchmarks/2026-11-15-phase-2-baselines.md`), absolute paths are not.

**Delegation convention:** one session: this session briefs, builds and verifies. Subagents only for read-only work (the adversarial read of the contract amendment, the fresh-context changelog check). Agents never commit.

**Independent review:** Codex, at the first engine slice (a pulse) and at the close (operator, 2026-12-03).

**Contract:** `planning/plans/2026-12-02-extension-contract.md`, amended in place with a dated section.

### Amendments

- **2026-12-03 — the encode path has no fleet evidence; one run gives it some.** The first fleet run read `encoded: 0` on every side: all 483 `{{image}}` variants (a1k9training 447, k9-solutions 36) were copied from the sites' committed encode caches (a1k9training commits 447 files under `.kiss-cache/images`), so `sharp` never ran. New criterion: **a1k9training built from main and from the branch with its encode cache emptied** (fleet-check on a scratch copy without `.kiss-cache/images`), `encoded > 0` on both sides and the builds identical. The fleet tool's reach now prints the encoded/cached split, so a later run says which path it took.
- **2026-12-03 — the image move narrows, after the contract's adversarial read** (operator's choice on both, recommended by Claude and the advisor). (1) `{{embed}}` draws its poster with `{{image}}`'s code (`imageMarkup`, `handlebars-helpers.js:862`, called at `:847` and `:1004`), and embeds move in step 3: **`{{image}}`, `imageMarkup` and the image index stay in core** until then. (2) The cache-safety check is a folder check built from `config.js`'s private helpers: **it stays in core**. The criterion "Image encoding is an extension" now reads: `assets.images`' resolve, the `images` settle step, its per-build state and the encode outputs go through the contract; `config.js` and `build-finish.js` no longer import `images.js` / `image-encode.js` / `images-sweep.js`; `handlebars-helpers.js` and `build-state.js` keep theirs. The config-slot criterion drops "and its cache-safety check". Contract: the 2026-12-03 section, revised in place.
- **2026-12-03 — the site list names no course; scope gains `.gitignore`** (operator's choice). kiss names no course (`test/unit/neutral.test.js`), and the committed list named the site that builds learning packages by name and folder. It is now `packages-site` with no `dir`; a gitignored `scripts/fleet-sites.local.json` adds the folder by name (`32a3aa3`), and the neutral test walks `scripts/`. `.gitignore` gains `scripts/*.local.json`, so the scope widens to it.
- **2026-12-03 — the unpushed history rewritten so no commit names the course** (operator's choice at the second pulse, before the first push). The first fleet commit had listed the site by name and folder, and its message named it. It was replayed without that entry and with a neutral message, and the neutral-list commit then adds `packages-site`; every other commit replayed unchanged. The final tree is byte-identical to the old HEAD (`git diff` empty), and no commit in `main..HEAD` has the course's words outside `planning/` (grep of every diff and message). Old → new: `7f825eb`→`56b4c50`, `5be1b28`→`6a629de`, `a159f57`→`148c03b`, `fd2b843`→`3000370`, `56967d0`→`9a121c7`, `58609d2`→`32a3aa3`, `ffb3909`→`427fe68`, `74ed1c4`→`3a460dd`, `dc99bac`→`ba9f968`. The hashes quoted in this file are the new ones; the old history is kept on the local branch `backup/purge-images-pre-rewrite` until the operator says it can go. The fleet verdicts printed before the rewrite name the old HEADs (`029d246`, `74ed1c4`), whose trees the new commits match.
- **2026-12-03 — fleet-check: a reach mismatch fails the check** (`6a629de`). Purge's reach is read from a `Purged …` log line inside the code this branch moves; a move that dropped it would otherwise stay "identical". Inside the fleet-tool criterion; recorded because it widens what "fleet identical" asserts.

## Pulse log

- **2026-12-03** — Tooling slice only (no `lib/` yet: no review, no draft-PR question). Criterion 1 (fleet tool) **met**: `56b4c50`, `6a629de` (hashes after the rewrite, Amendments); `test/unit/fleet-check.test.js` 75 green; `red-first: test/unit/fleet-check.test.js failed at main (6cf631f), 2026-12-03`. Criterion 2 (verdict names reach) **met**: the 10-site run (16 min) printed reach matching the grep at the open (purge: a1k9training, diploma-msc; `{{image}}`: a1k9training 447, k9-solutions 36; packages: internal-medicine 96; none elsewhere), CMS page counts equal to the Phase 2 baselines (673/151/1,148/101), no `.env` left. Criterion "fleet identical" **not yet**: that run compared main with a branch differing by the session file only, so it is the tool's proof and the baseline, not evidence about the move. Criteria 3–6, 8–10 **not yet** (no engine code). Sources: learna-kiss and metacarpus build their local `chore/kiss-ssg-2.19.0` branches; internal-medicine builds `refs/remotes/origin/main` at `5fb36e79`. 0 commits behind `origin/main`; scope-check exit 0. **Eyeball: looked, by the advisor** (operator: "Can't look now: advisor") — read the verdicts file sent to the operator: reach agrees with the greps; flagged four over-reads: identical-against-itself (logged above as not yet), no encode on any side (Amendment 1), consent never seen to fire (no fleet site sets `config.consent`: grep 2026-12-03, a1k9training's only hit a comment), and purge read from a log line in the moving code (Amendment 2, done). The operator's own look (a built page side by side) is still owed, and goes to the operator first at the next pulse. **Offer:** fleet-check reads a site's `ref` without fetching its origin (never writes to a site's `.git`; source commit printed) — operator: keep. Open items: encode-path run (done here, with the images slice); consent has no fleet site (out: step 3's problem, raised to the operator now); the contract amendment and its adversarial read (next). Decision: **continue** — the contract amendment next.
- **2026-12-03 (second)** — First engine slice landed: purge (`427fe68`), budgets re-recorded in their own commit (`3a460dd`, `coreLines` +43, `claudeMdBytes` +297). Contract amended (`3000370`), adversarially read by a fresh-context agent (7 findings: two blockers, `{{embed}}` sharing `imageMarkup` and the cache check's private helpers, both resolved by narrowing, operator's choice, `9a121c7`; the rest folded in). **Purge is an extension: met** — `config.js` and `build-finish.js` import no `css-purge.js`; `npm test` 5,410 green; `red-first: test/unit/purge.test.js failed at main (6cf631f), 2026-12-03`; public type closure (19 files from `types/kiss.d.ts`) unchanged, four internal declarations moved. One core reader of the setting found at this pulse and named in the remainder: `lib/assets.js:279` holds back the copy-time minify for a purged file. **Config slot learns a path: met** for `assets.purge`. **Settle order unchanged: met** (`build-finish.test.js:22` unchanged). **Fleet identical: partial** — all 10 identical against `74ed1c4` (tree equal to `3a460dd`, `git diff` empty): purge reached on both sides at a1k9training (571 files) and diploma-msc (1,521), the rest reach none of the moved code; images not yet moved. **Independent review**: Codex over `main...HEAD` — "No actionable regressions"; it read the diff and ran no tests. Images criteria, encode-path run **not yet**. History rewritten before the first push so no commit names the course outside `planning/` (Amendments); `origin/main`'s `planning/` already names it in 7 files, this branch adds 2 lines there. 0 commits behind `origin/main`; scope-check exit 0. **Draft PR**: operator: "Rewrite, then push draft" (done below). **Eyeball: looked** — operator: "Looked: fine", on a1k9training's home page at 1440px from main's and the branch's builds (`look-shots.mjs`, scratch): 200 both, 11/11 images loaded after a scroll, no failed request; the hero differs because it is a background video (`[data-hero-video]`; main's build shot twice differs too). The advisor read the measurements first and flagged: verdict lines printed the site's folder (now the list name), the neutral skip reached `examples/` (now `scripts/` only), the missing `assets.js` reader, and the local-list note for `/branch-pulse` (`65bd728`). **Offer:** purge's latch and result read off `state.build` each time, not captured early as packages does — operator: keep. Open items: the images slice; the encode-path run; the images AIKB/test/budget siblings; the backup branch `backup/purge-images-pre-rewrite` (ask before deleting). Decision: **continue** — push the draft, then the images slice.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
