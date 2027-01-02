---
branch: feat/design-and-forms-skills
base: main
status: closed
opened: 2027-01-02
scope: plugins/kiss-ssg/**, plugins/*/.claude-plugin/plugin.json, .claude-plugin/marketplace.json, test/unit/skill-*.test.js, test/fixtures/**, package.json, package-lock.json, CHANGELOG.md, planning/**, AIKB/testing.md
---

# Session — 2027-01-02: A recorded look, whole forms and phone details in the skills

## Intent (captured at /branch-open)

**Objective:** Make the sites agents build with kiss look deliberate, stay consistent from one session to the next, and work properly on a phone and in a form, by adding five pieces of domain knowledge to the existing skills; and fix `kiss-site-review`'s review question, which offers more groups than the question tool accepts.

The ideas came from an assessment of a commercial skill pack, UX Engine 2.4.0, on 2027-01-02. Its licence forbids publishing its contents "in whole or in substantial part, in any form", so the ideas are re-derived here from public sources and kiss's own measurements.

**Success criteria:**

- [ ] **The look is recorded.** `kiss-design` build mode has the agent write `BRAND.md` at the site's root once the look is set (colours, type, spacing, and the reason for each), with the same values as CSS custom properties in the stylesheet. `kiss-site-new` calls for it, and a later session adding a page is told to read it. An existing record is completed, never overwritten.
- [ ] **A look without `frontend-design`.** When that skill is not installed, `kiss-design` still tells the owner what it adds, then gives a fallback method: start from the business's own world, name the look any site would get, change it, and check the finished CSS for defaults. When `frontend-design` is installed, it still sets the direction.
- [ ] **Forms as a whole.** `kiss-front-end` covers the right phone keyboard for each field and what the visitor sees while a form is sending, when it is sent and when it fails, in build and review mode. Labels, `autocomplete`, error wording and privacy stay with their present owners and are linked, not copied.
- [ ] **Phone details.** `kiss-front-end` covers tables on a narrow screen, prices and dates that stay on one line, and a bottom bar clear of the phone's home indicator, each with how it is measured.
- [ ] **One main action.** `kiss-design`'s review checks that each page template has one action that stands out as the main one.
- [ ] **The review question fits the tool.** `kiss-site-review` keeps its five groups and asks them as two questions in one dialog, each with two to four options. A test that counts the options per question fails on `main` and passes here.
- [ ] **Independent wording.** A scratch comparison of the added text against the UX Engine folder finds no shared run of eight or more words, and no UX Engine script or example is in the repository. New rules name a public source or a measurement.
- [ ] **Measured on built sites.** Four headless runs, on one model, with `frontend-design` not installed: one brief built with `main`'s plugin and with this branch's, then a fresh session adds a second page to each. The brief has an enquiry form, a price table and a fixed call bar. An answer key is written before any run. Both new-skill runs pass `kiss-ssg check`. The results, including anything that got worse, go in `planning/reviews/`.
- [ ] **The operator's look.** The operator compares screenshots of the two built sites, home and second page, without being told which is which, and says which they prefer.
- [ ] `npm run gates` passes before every push, and the `llms.txt` roster is unchanged.

**Non-goals / out of scope:** a contrast command or audit check, or any other change to `lib/` or `bin/` (the feature freeze; a candidate for after 3.0). A new skill. UX Engine's rules for app screens (loading skeletons, undo, typed confirmations, admin tables). Raising the 24px target floor to 44px. Editing any real site. The open Dependabot pull requests (#134, #135).

**Impact surface:** tooling & docs: shipped skill text only, no engine or public API change. It changes what agents do on consuming sites, so the version bump is settled at the close.

**Expected shape:** planned. The five changes and their owners are known; what the runs show may send a rule back for rewriting.

**Assumptions:**

- Measured, 2027-01-02: none of `inputmode`, `enterkeyhint`, `safe-area`, `tabular-nums` or `nowrap` appears in any `.md` under `plugins/kiss-ssg/skills`.
- Measured, 2027-01-02: `BRAND.md` is read by `kiss-design`, `kiss-writing-for-the-web` and `review-protocol.md`; no plugin skill tells an agent to write one. pro-plumbing has one.
- Measured, 2027-01-02: `kiss-site-review` says "these four options" above a table of five, and `AskUserQuestion` accepts two to four options per question and up to four questions per call.
- Measured, 2027-01-02: `llms.txt` is 15,967 of 16,000 characters, so no new skill name fits without a cut.
- Measured, 2026-10-30 (recorded in `kiss-design`): without `frontend-design`, a trial site came out in cream, with a serif and a terracotta accent.
- Inferred: `scripts/arms.mjs` can run the new-site brief from a small git repository holding a `kiss-ssg init` starter; it has been used on existing sites and a fixture.
- Inferred: each site-building run costs more than the $0.41 to $2.12 of earlier runs.
- Inferred: one run per side is a signal, not a verdict, as in the earlier arms.

**Delegation convention:** one session writes the skills. The four runs are headless and work only in their own copies. Agents never commit to this repository.

**Independent review:** none planned, because `lib/` and `bin/` do not change. Skills are judged by the sites they produce (`CLAUDE.md` § Design philosophy).

**Decisions at the open (the operator, 2027-01-02):**

- Skill text is allowed during the feature freeze, because none of this touches the engine.
- `kiss-design` may set a look itself, as a fallback only.
- The look is recorded in `BRAND.md`, over `AIKB/site.md` or `DESIGN.md`.
- The five review groups stay, asked in two questions. Claude had recommended merging speed and security into one group; no reason given.

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2027-01-02: `AIKB/testing.md` joins the scope.** The docs sweep names it for any change under `test/`, and the new `test/fixtures/design-arms/` folder and the option-counting test need a line there.
- **2027-01-02: the fallback look is cut; criterion 2 is dropped in part.** The operator, shown both sites blind, preferred the one built without it, and neither site had the defaults it was written to prevent (`planning/reviews/2027-01-02-design-and-forms-arms.md`). What stays of the criterion: the owner is told what `frontend-design` adds, and it still sets the look when installed.
- **2027-01-02: phone tables are blocks first** (the operator's choice, from the two built tables). Sideways scrolling stays for a table compared down its columns.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

- **2027-01-02, pulse 1, after the skill text (`161868d`).** The text for criteria 1 to 6 is written and `skill-coverage.test.js` covers it; whether it makes a better site is unmeasured until the runs. Red first: `test/unit/skill-coverage.test.js` failed at main (`9a50432`), 8 failures, the question test with "expected 5 to be less than or equal to 4". Criterion 7 met so far: 0 shared runs of 8 words between the 2,620 added words and the UX Engine folder's 61 text files, and a known UX Engine line fed to the same script did match. Criteria 8 and 9 not yet: two briefs and a 12-item answer key are committed before any run. Criterion 10: all six gates passed on the tree that became `161868d`; nothing is pushed. 0 commits behind `origin/main`; `scope-check` lists nothing. Watch: `kiss-design` grew from 1,534 to 2,274 words and `kiss-front-end` from 2,056 to 3,067, so the runs also have to show that the length costs nothing. **Eyeball: looked** — the operator was sent `kiss-design`'s `SKILL.md` and answered "Read it, it's fine". Offer: `kiss-page-add` only mentions a missing `BRAND.md`, and does not write one; kept. Open items, all done here: `AIKB/testing.md` for the new fixture folder (outside `scope:`, so it needs an Amendment), the four runs (approved), the review write-up, the operator's blind comparison. Decision: continue, with the runs.
- **2027-01-02, pulse 2, after the runs and two Amendments (`bfe45d0`).** Evidence is in `planning/reviews/2027-01-02-design-and-forms-arms.md`. **1, the recorded look: met**; the new-skills site wrote `BRAND.md` and the next session read and updated it, though no gain over the old side was seen. **2, a look without `frontend-design`: dropped in part** by Amendment. **3, forms: met** (one request against two on a double press; a failure said and the text kept). **4, phone details: partial**; the table and length-of-time rules were rewritten after the runs and no site has been built from them. **5, one main action: met as text**; the built sites showed no gain. **6, the review question: met**; 5 options in one question fails at main (`9a50432`), and no agent has run the new question. **7, wording: met**, 0 shared runs of 8 words in 2,504 added words. **8, runs: met**; both new-skill runs pass `kiss-ssg check`; a fifth run, cut off by usage credits, was discarded and repeated. **9, the operator's look: met as asked**, and they preferred the old side. **10: met so far**, six gates green on `bfe45d0`'s tree, `llms.txt` unchanged, nothing pushed. 0 commits behind `origin/main`; `scope-check` lists nothing. Finders: the docs sweep names only `AIKB/testing.md`, already updated; the corpse scan's 9 rows are all in files this branch did not change or lines it did not write; the budgets hold. **Eyeball: looked** — the operator was sent `kiss-front-end`'s `SKILL.md` and answered "Read it, it's fine". Offer: a failed form that says thank you is P0; kept. Version agreed: patch, 2.22.3. Open items, done here: one more site run on the final text (approved), its result in the review, then the changelog and version at the close. Out: a run of the review modes, which was never in the criteria. Decision: continue, until that run is read.

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->

# Session Reflection — 2027-01-02: A recorded look, whole forms and phone details in the skills

**What we shipped:** new rules in `kiss-design` and `kiss-front-end`, with matching steps in `kiss-site-new`, `kiss-page-add` and `kiss-site-review` (`161868d`, `bfe45d0`), a test for the review question, two briefs and an answer key in `test/fixtures/design-arms/`, the measured results in `planning/reviews/2027-01-02-design-and-forms-arms.md`, and 2.22.3 (`00efe97`).

## Reflect — what the session was

**Planned, with one reversal.** The operator asked what kiss could use from a commercial skill pack. Claude assessed it and proposed five changes and a fix, and the operator opened a branch for exactly those. The criteria required building sites with the old and the new skills before the branch could close. That shape served the work: the runs removed one of the five ideas and rewrote another.

## Evaluate — how the human supervised the AI

**Verification & ownership: strong, where only a person could judge.** The operator compared the two sites without being told which was which, and preferred the one built with the **old** skills. Claude had written the fallback look, its tests and its criterion. Without the blind comparison it would have shipped, because every gate passed with it in. The operator also read both changed skills end to end, one at each pulse.

**Pushback & steering: present at the decisions.** The operator kept the five review groups against Claude's recommendation (no reason given), cut the fallback look, and chose blocks over a scrolling table after seeing both.

**Iteration discipline: good.** Two pulses, each before a step that cost money. The second one led to a run on the final text, which the first set of runs had not measured.

**Learning engagement: thin.** Most answers were the recommended option, and both reads came back as "Read it, it's fine". Neither pulse's offer to explain a decision was taken up.

**Intended against actual supervision.** They match on taste and on scope. They part on the detailed rules: about 1,650 words of new skill text had no reviewer but the operator's two reads and the built sites. The last site was measured by Claude alone, and the operator was not asked to look at it.

**Where Claude fell short.** It let slip how one site's phone table looked before the blind comparison, so phone tables had to be left out of it. Its changelog entry claimed more than the skills hold in five sentences, which the fresh-context check caught.

**Competency level: Active supervisor.** The operator set the scope, held the decisions and overturned a finished piece of work on evidence. It is not the level above, because the reasoning behind the rules was accepted rather than questioned.

## Feedback — recommendations for next session

- **Claude — write the blind comparison before describing any result.** Build the unlabelled sheets first and say nothing about either site until the operator has answered.
- **Claude — compare before adding a rule about looks.** The fallback method was written from one trial site of 2026-10-30, and neither new site had the fault. Run the old skills on the brief first, and write the rule only if the fault appears.
- **Operator — give a reason when you prefer one design.** All four reasons were ticked, which says which site won but not what to teach the skills. One sentence on the thing you noticed first would become a rule.
- **Operator — ask "why this rule?" about one line of a skill you read.** Two full reads raised no question, so nothing tested the reasoning.
- **Process — run the final text, not only the first draft.** The runs measured `161868d` and four rules changed after them. Plan one run on the final text into the criteria at the open.
- **Process — keep the fresh-context changelog check.** It found five sentences wider than the skills, after the writer thought the entry was done.

## Verdict — did we achieve the objective?

**Partially met.** Forms and phone tables are measurably better on the built sites. The look is now recorded, but nothing showed that new skills make a better-looking site, and the operator preferred the old one.

- [x] **The look is recorded.** All three new-skills site builds that finished with this rule wrote `BRAND.md`, or updated it in the added-page session.
- [ ] **A look without `frontend-design`.** Dropped in part by Amendment: the fallback method was cut after the blind comparison.
- [x] **Forms as a whole.** One message on a double press, against two with the old skills; a failed send says so and keeps the text.
- [x] **Phone details.** On the final run the price table became blocks and nothing split at 320, 375 or 1440px. The bottom bar was checked in Chromium only.
- [x] **One main action.** The check is in `kiss-design`'s review. No agent has run that review, and the built sites showed no gain.
- [x] **The review question fits the tool.** The test fails at main (`9a50432`) and passes here. No agent has asked the new question yet.
- [x] **Independent wording.** 0 shared runs of 8 words in the final 2,765 added words, against 61 files.
- [x] **Measured on built sites.** Four runs scored, one discarded when usage credits ran out, and one more on the final text. Both new-skill runs, and the final one, pass `kiss-ssg check`.
- [x] **The operator's look.** Done blind; the old skills' site was preferred, and the added pages were liked equally.
- [x] **Gates and `llms.txt`.** All six gates passed on `00efe97`; `llms.txt`, `lib/` and `bin/` are unchanged.

**Still open, all outside this branch's criteria:** the review modes and the two-question dialog have not been run by an agent, and nothing was tried on a real phone, in Safari or with a screen reader. Each comparison is one run a side, so it is a signal and not a verdict.
