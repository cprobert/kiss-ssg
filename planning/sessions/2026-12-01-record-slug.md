---
branch: feat/record-slug
base: main
status: open
opened: 2026-12-01
issue: 90
scope: lib/page-registry.js, lib/kiss.js, test/unit/page-registry*.test.js, test/unit/**/*.test.js, test/integration/**, GUIDE.md, llms.txt, README.md, AIKB/page-registry.md, AIKB/kiss.md, types/**, examples/**, plugins/kiss-ssg/**, CHANGELOG.md, package.json, package-lock.json, .claude-plugin/**, planning/plans/2026-11-10-roadmap-to-3.0.md, planning/budgets.json, planning/sessions/2026-12-01-record-slug.md
---

# Session — 2026-12-01: A record's own slug names its page (#90)

## Intent (captured at /branch-open)

**Objective:** On a `.pages()` fan-out, a record's own `slug` becomes its page's slug when no controller sets one, so the convention two clean-room agents out of two expected is the default (issue #90's convention half). The message half has shipped since 2.18.0, so the roadmap's 2026-12-01 amendment is corrected and #90 closes.

**Success criteria:**

- [ ] `.pages({ view: 'bakes/bake.hbs', model: 'bakes.json', path: 'bakes' })` with no controller, over records `{ "slug": "sourdough" }` and `{ "slug": "rye" }`, writes `bakes/sourdough.html` and `bakes/rye.html`, and `{{link "bakes/bake" slug="sourdough"}}` resolves. A regression test for it was seen to fail on `main` (`node scripts/red-first.mjs`).
- [ ] Precedence is pinned by tests: a controller's `slug` beats the record's; the record's beats the registration's `slug` and the `-N` default; a record with no `slug`, or a non-string or empty one, keeps today's `<slug>-N`. Under `ids: 'path'` the item's id follows the record slug.
- [ ] A record's `name` is not read (the operator's choice: slug only); a record's `title` is still read as today.
- [ ] `GUIDE.md` § `.pages()` no longer says a record's slug is ignored, and states the new rule and its precedence once; `llms.txt`, `README.md`, `AIKB/page-registry.md` and `npm run types` follow; any skill sentence that teaches "a controller is needed for the slug" is changed, and the old sentence is banned in `test/unit/skill-coverage.test.js`'s `CONTRADICTIONS`. **The operator reads the rewritten GUIDE paragraph before the close** (chosen at the open).
- [ ] Fleet: `node scripts/fleet-check.mjs <site> --base main` on each fleet site that installs it; every difference is explained, and each site whose URLs move is named in the changelog's `### Upgrading` note with how to keep the old URLs.
- [ ] Clean room: a fresh Sonnet sub-agent, given only the packed tarball, the docs and the plugin, builds the 2026-11-13 bakery brief and reaches a green `kiss-ssg check`, reporting every guess; the record-slug trap does not cost it a check.
- [ ] The roadmap's Phase 4 amendment of 2026-12-01 is corrected (the message shipped in 2.18.0), 2.20.0 with `### Upgrading` in `CHANGELOG.md`, `npm run gates` exit 0, CI green on all four legs, #90 closed by the PR.

**Non-goals / out of scope:** model schemas (Standard Schema) — a later Phase 4 branch; `name` → `title`; the missing-model message (shipped); learning packages as an extension (now 2.21); any change to `.page()` (a single page's slug still comes from its view or options).

**Impact surface:** public API — a site whose records carry `slug` and that has no controller setting it will see those pages move; minor, 2.20.0 (the operator's choice), with an Upgrading note.

**Expected shape:** planned — one small change at the fan-out's slug line in `lib/page-registry.js`, then docs, tests and the fleet.

**Assumptions:**

- Measured (2026-12-01, `lib/model-resolver.js:88-94`, `git log -S` → `2456b5e`, 2.18.0): the "`bakes.json` exists" hint already ships, pinned by `test/unit/model-resolver.test.js:40`.
- Measured (2026-12-01, `lib/page-registry.js`, the fan-out loop): each item's slug is `` `${slug}-${i}` `` before the controller runs, and the controller's result overrides it; a record's `title` is read through `applyController`'s "title from model, unless already set".
- Measured (2026-12-01, `GUIDE.md` § `.pages()`): the guide says in bold that a record's `slug` is ignored unless a controller returns it.
- Inferred: some fleet site has records with a `slug` field and no controller mapping it, and its URLs will move; the fleet check measures it.
- Inferred: a record's `slug` field should pass through `toSlug` like any other slug (the `KissPage` setter already does it).
- Inferred: two records with one slug fail the build with the existing duplicate-output-path error, which needs no new code.

**Delegation convention:** one session; the clean room and any fleet runs may go to sub-agents, which never commit.

**Independent review:** Codex (check its credit first) at the first `lib/` slice (`/branch-pulse` Step 3) and at the close (`/branch-close` Step 7).

### Amendments

## Pulse log

- **2026-12-01** — first pulse, after the first slice (`68dee96`, budgets `e29a12a`); 0 commits behind `origin/main`; `scope-check` exit 0; surface as declared (public API). **Criterion 1 (record slug names the page):** met: `test/integration/link-helper.test.js` "a record's own slug", 3 tests; red-first: `test/integration/link-helper.test.js -t "a record's own slug"` failed at main (dd4dc9a), 2026-12-01, all three for the intended reason; green on the branch, and `npm test` exit 0 (162 files, 5,328 passed). **Criterion 2 (precedence):** met by the same tests (controller beats record beats registration; a number, a blank and no field keep `-N`; `ids: 'path'`). **Criterion 3 (`name` not read):** met (the first test's title is `Sourdough`, not the record's `name`). **Criterion 4 (docs):** partial: GUIDE (three paragraphs), JSDoc and types, `llms.txt`, `AIKB/page-registry.md`, `kiss-page-add`'s table and three banned sentences in `CONTRADICTIONS` done; the operator's read is open. **Criterion 5 (fleet):** partial: `fleet-check.mjs --base main --entry router.js` identical on a1k9training (20 pages, 571 files) and k9-solutions (11 pages, 78 files), exit 0 each. Both sites' controllers return `slug` themselves, so neither build reaches the new path: this shows no regression, not the change. A static read of every `.pages()` controller in the fleet (a1k9training 3, k9-solutions 1, diploma-msc 11 plus two inline, learna-kiss 4, medulla 11 inline, metacarpus 1) found each returns a `slug` of its own, so no fleet page is expected to move (inferred, from reading; the four CMS sites not built). **Criterion 6 (clean room):** not yet. **Criterion 7 (roadmap, version, gates, CI):** partial: roadmap corrected; gates green bar `coreLines` +3, re-recorded in `e29a12a`; changelog, bump and CI at the close. **Independent review:** Codex (fresh context, scope `lib`/`bin` diff, agreed threat model, one pass): no findings; it ran an in-memory probe of the seeding, nine fallback cases, the failure label and controller precedence, and read path/id alignment, `{{link}}`, `ids: 'path'` and replay without running them. **Draft PR:** asked; the operator chose **no** (reason asked, pending); stands until `lib/` or `bin/` changes again. **Eyeball: deferred** — the operator's read of GUIDE.md § `.pages()` ("That writes `bakes/sourdough.html`…") moves to `/branch-close` Step 5a, tracked by criterion 4. **Offer: keep** — removing `slug: model.slug` from example 11's tag controller. **Open items:** the operator's GUIDE read (asked, at the close); the clean room (done next); a watch replay over a record-slug fan-out, never run end to end (asked, below); whether the four CMS sites are fleet-built or the static read stands (asked); the draft-PR reason (asked); 2.20.0 changelog with `### Upgrading` and the bump (at the close). Decision: continue.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
