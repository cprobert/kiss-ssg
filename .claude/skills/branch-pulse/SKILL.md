---
name: branch-pulse
description: Mid-branch checkpoint — the Steer beat between /branch-open and /branch-close. Run it repeatedly while a branch is open to re-check progress against the success criteria captured at /branch-open, with evidence (the cheap test subset, a timeout-bounded example run, a human eyeball), catch drift early, and decide continue / adjust / record-amendment / ready-to-close. Use whenever you want to take stock mid-branch, or when asked to "pulse", "check progress", "how are we doing against the brief", "take the pulse", "am I drifting", or "is this ready to close yet". Cheap and formative — not a substitute for /branch-close.
---

# Pulse — Mid-Branch Checkpoint

`/branch-pulse` is the **Steer** beat of the dev loop — the middle the bookends left empty. `/branch-open` frames intent; `/branch-close` verifies and ships. Between them, work drifts in the gap where nothing checks it. The pulse closes that gap: it reads the **success criteria** captured at open and asks, with evidence rather than vibes, _are we converging on them, and are we still inside the remit?_

It is **formative**, not summative: cheap, repeatable, run every 20–30 minutes or at each natural slice boundary. It is the opposite of rushing to close — and the opposite of abandoning a session that has gone sideways. It catches the edge case while the work is still warm, and it makes the decision to continue, adjust, or stop a **deliberate** one.

This is supervised collaboration: the pulse is where the human steers and verifies mid-flight, rather than waiting for the close to discover the drift cold.

## When to use

Run `/branch-pulse` mid-branch, as often as it earns its keep, while the branch is `status: open`, and always after an Amendment or a multi-round review: each moves the work away from the criteria the last pulse checked. **In a review loop that changes `lib/`, that means after each round's fixes, not once when the loop ends**: two loops ran 8 and 14 rounds with no pulse between them (2026-11-02, 2026-11-05). Five logs found the big change verified only at the close because the pulse came before it (2026-09-21 to 2026-10-30, counted in the 2026-10-31 log); the two branches since that pulsed after each slice and amendment held it. Do **not** run it on the base branch, and it is **not** a substitute for `/branch-close` (it runs the cheap check subset, never the full gate battery).

---

## On invocation

Before scoping, output exactly:

```
"It is good to have an end to journey toward; but it is the journey that matters, in the end." — Ursula K. Le Guin
```

Then proceed.

---

## Execution

Keep this terse and fast — if a pulse starts to feel like a mini-close, it has failed its purpose.

### Step 1 — Find the intent

```bash
node scripts/base-branch.mjs --name
git branch --show-current
node bin/kiss-ssg.js session
```

`kiss-ssg session` prints the session file whose frontmatter `branch:` is exactly the current branch, compared as text, so a dot in the name is only a dot, and a file with Windows line endings still matches. If it prints more than one file, the branch name was used before: ask which is this branch's.

The second prints the current branch: nothing means a detached HEAD, and the base's name means this checkout is on the base. The comparison is between names, from `--name`: the plain script prints a ref, which is `refs/heads/v2` in this repository, where `v2` is a tag as well as a branch, and would never equal a branch name. On the base: stop — the pulse is a mid-branch beat. On a detached HEAD, ask which branch is being pulsed. If `kiss-ssg session` prints the branch's intent artefact (the file `/branch-open` wrote, `status: open`): read its **Intent** — Objective, Success criteria, Non-goals, Impact surface, Expected shape. These are the baseline; **read them, never rewrite them** (the Intent block is immutable).

If no intent file (the harness auto-created the branch, or it wasn't opened with `/branch-open`): offer to **capture intent retrospectively**. Infer the Objective, Success criteria, Non-goals, Impact surface, and (almost always) an _emergent_ shape from the conversation so far, and write them to a `planning/sessions/<date>-<slug>.md` bound to the current branch by `branch:` frontmatter — the same artefact `/branch-open` writes, with its Intent heading marked _inferred retrospectively_ so the honesty is on the record. This rescues the session's intent from the ephemeral context window so the close, the reflection, and the next developer inherit it instead of losing it. If the user declines, proceed loosely against a checklist they give you.

### Step 2 — Read the trajectory

```bash
BASE=$(node scripts/base-branch.mjs) || exit 1
git diff "$BASE...HEAD" --stat
git status --short
git fetch origin
git rev-list --count "HEAD..refs/remotes/origin/<base name>"
```

Establish what has changed since the last pulse, and **of what kind** — engine logic, public API, docs, or tooling. This decides which checks Step 3 runs: there is no value smoke-running an example on a docs-only change, or running the suite on a `planning/` edit.

**The last two lines are the freshness check the close runs, run here too.** `<base name>` is what `node scripts/base-branch.mjs --name` prints. `git fetch` never moves a local branch, so the local base can sit behind GitHub's while the branch works on; a count of 0 is a silent pass, and a count above it is said in the pulse entry ("N commits behind `origin/<base name>`") with the recommendation to merge the base in now rather than at the close. Another session merged a release into the base mid-branch and the version number in this branch's Intent was already taken by the time the close looked (2026-11-06). If `git fetch` fails, or origin has no `<base name>`, say so and continue; never block a pulse on the network.

### Step 3 — Assess each success criterion, with evidence

Go through the success criteria one at a time. For each, state **met / partial / not yet / drifted** and the **evidence** — never a vibe. Run only the checks the change warrants:

- **Engine changed** (`lib/**`) → `npm test` (the cheap subset — **not** `npm run gates`; the full battery is the close's job). Narrow it while iterating: `npx vitest run test/unit/<module>.test.js`.
- **The first engine slice of the branch has landed** (`lib/` changed since the base, and no review of it has run) → the independent review belongs **here**, not only at the close's Step 7. Ask the operator to run `/code-review` on the slice now, or run a fresh-context agent over `git diff <base>...HEAD -- lib bin` under a stop rule agreed first, and put its findings in this pulse's entry. A review at the close reads code that has been built on for days: the fleet check and the review that ran mid-branch each found a branch-made defect (2026-11-04), the operator's `/code-review` of the first fix commit was the only check all session that found the regression (2026-11-06), and the close's review is still owed either way.
- **The first engine slice has landed and no pull request is open** (`lib/` or `bin/` changed since the base, and `gh pr list --head <branch>` exits 0 and prints nothing: an empty answer from a failed or signed-out `gh` is unknown, not "none") → ask the operator, with `AskUserQuestion`, whether to push the branch and open a **draft** pull request now. A logged "no" stands until `lib/` or `bin/` changes again after that pulse; then ask once more. CI runs only on a pull request into the base and on a push to the base (`.github/workflows/ci.yml`), so until a pull request is open the branch's code never runs on Linux or on the Node floor. Phase 3 dropped a `posixPath` in its first engine slice; Linux CI first ran a day later, when `/branch-close` opened PR #104 after every closing check, and the fix then changed `lib/` under that evidence (2026-11-29). Opening a pull request is the operator's call (`CLAUDE.md` § Git workflow), so ask every time and record the answer in this pulse's entry. On a yes, run `/secrets-scan` first (its cheap scan, before any push; the semantic review stays at the close), then push and open it as a draft; `/branch-close` Step 9 writes the real body and marks it ready:

  ```bash
  git push -u origin HEAD
  gh pr create --draft --base <base name> --title "<the objective, short>" --body-file - <<'EOF'
  Draft, opened at the first pulse so CI runs mid-branch. The intent is in planning/sessions/<this branch's file>; /branch-close writes this body.
  EOF
  ```

  At each later pulse, push the slices since, then read CI (`gh pr checks`): checks read only the last pushed head, so evidence from an older push describes older code. Treat a red leg as a finding of the slice it ran on.

- **New module added** → `/test-coverage-check` (advisory, no flag) to surface logic lacking a `test/unit/` sibling early, so the close's `--gate` mode never surprises. If a `lib/` module was added or removed, also run `npx vitest run test/aikb.test.js` — it fails on a missing or unlisted `AIKB/` doc.
- **Public API or generated output changed** → smoke-run the example that exercises it and look at what it wrote:

  ```bash
  timeout 20 node examples/6-sitemap/router.js
  ls -R examples/6-sitemap/public
  ```

  **Always bound an example with `timeout`.** Dev-mode examples and `node docs` start a livereload server and never exit on their own — running one bare hangs the session (`AIKB/testing.md` § Gotchas). Naming the artefact is this step's job; getting a human to look at it is **Step 4**, which is a stop rather than a bullet.

- **A regression test was added** → run it against the base, once per new test file, and paste the line it prints into this pulse's entry. Exit 0 means it failed there, which is what "seen to fail" requires; exit 1 means it passed at the base and proves nothing:

  ```bash
  node scripts/red-first.mjs test/unit/<new test>.test.js
  ```

- **The intent has a fleet criterion** (a real site built from the base and from the branch, `/branch-open` Step 3) → run it through the script, after committing, because it packs refs and never the working tree. It runs every site in `scripts/fleet-sites.json` in turn (CMS content fetched once per site, `--only <names>` for fewer), prints one verdict per site to paste into Step 7's entry, and exits 1 when anything differs; each difference gets explained there. A site whose folder may not be published is listed by a neutral name and gets its `dir` from the gitignored `scripts/fleet-sites.local.json`, so a fresh clone or worktree recreates that file first, or the run refuses that site. It takes well over ten minutes, so run it in the background:

  ```bash
  BASE=$(node scripts/base-branch.mjs) || exit 1
  node scripts/fleet-check.mjs --sites scripts/fleet-sites.json --base "$BASE"
  ```

  **Say what each site reached, not only that it was identical.** Each verdict's `Reached:` line names the features the run went through (purge, `{{image}}`, packages, consent, redirects, cache headers) and its page count. Security headers have no report section, so no verdict can show them. A site that reaches none of the code the branch changed is identical without being evidence of it, and a side that built no page is not evidence at all. Three logs running found an "identical" that compared less than it read as (2026-12-01 Dependabot round 3, 2026-12-01 record slug, 2026-12-02 learning packages).

  **Name what neither side runs.** Base and branch identical proves the branch changed nothing, not that a site's output is right. When a site runs something older than both sides, such as an older kiss locked in its `package-lock.json` or a dependency below a raised floor, either add a run on what it locks or say in the entry that it was not compared. A tarball install takes the newest version in range on both sides (2026-12-01 Dependabot round 3), and a feature with one real consumer was compared only from the base (2026-12-02 learning packages).

Speak in the supervision rubric's vocabulary (`.claude/skills/session-reflect/rubric.md`) — this beat exercises **Verification & ownership** and **Pushback & steering** above all.

### Step 4 — The operator's own eyes, while the artefact is warm

**This step exists because its predecessor failed eight times.** "Look at one built artefact yourself" was written in four reflections, retired into `/branch-close` Step 5a, and then deferred at four more closes (2026-09-12, 09-15, and twice on 09-16). The diagnosis in the 09-15 log is that the destination was wrong, not the lesson: by the close the artefact is cold and the session is five steps from a PR, so "not now" is always the cheaper answer. Here it is warm, nothing is waiting on it, and a deferral costs nothing but a line in the log.

Name **one** artefact this branch has changed that a gate structurally cannot judge, and give the exact command or path. One, not a list — a list gets skimmed:

- a built page under `public/` — `timeout 20 node examples/3-pages/router.js`, then open the HTML
- a `check --summary` line for a real site — the page list, or the count that should have moved
- a regenerated signature in `types/kiss.d.ts` that a consuming site will hover
- a rendered colour, a piece of copy, a live-reload round trip
- a performance claim re-measured while you watch — a number you only read is a report, not a check
- a shipped skill's `SKILL.md`, read end to end — on a branch that changes a skill this is the artefact, and it was left unread or deferred on three branches running (the information-architecture and writing skills, 2026-10-30; `kiss-seo` twice, 2026-11-01). When the operator is away from the desk, send the file to their device rather than taking "not now": the 2026-11-01 read happened on a phone

Then **stop and ask** with AskUserQuestion: did you look, and what did you see? Do not answer it for them, and do not accept your own summary as the answer — Claude reporting that Claude's output looks right is the loop this step breaks.

**If the operator hands the look back** ("I can't see it, check it yourself", "what do you think?"), first ask one question: **what should the look check?** ("that a diff of it shows the new tracker", "that the logo spacing holds"). A look with no question returns a general verdict that tests nothing (2026-11-15). Run that look, then send what it produced (the screenshot, the file) with `SendUserFile`, and ask again for a **verdict in a word**: "fine", or the thing that matters. A file sent and met with "what do you think" is still unanswered: twice in two days nobody said whether the Max Healthcare spacing was acceptable (2026-11-14). It is **looked** only once the operator has seen that file and given that word. Otherwise record **looked, by Claude**, never plain looked. Both rendered-page looks on 2026-11-14 were handed back this way, and Claude's look found two faults the operator never saw.

**If the operator is away from the desk**, send the artefact to their device with `SendUserFile` and ask for the word there before offering anyone else. A phone read is theirs; an advisor read is not (2026-12-01 record slug, 2026-12-02 learning packages: four and three advisor looks running). **If the operator cannot look at all**, offer the advisor as the reader: an independent read of the artefact against the question above, recorded as **looked, by the advisor**, with what it found. The operator asked for this on 2026-11-16 and said plainly that it worked. It is better than **declined**, because it puts a reader on the artefact who did not write it.

**The advisor stands in; it does not take over.** When the last pulse's look was the advisor's or Claude's, put this one to the operator first, naming the artefact, and offer the advisor only once they say they cannot look. The advisor is the same model family as Claude, so its read is not the operator's. Phase 3 recorded six advisor reads in a row (2026-11-29), and its follow-up handed the advisor the look the open had assigned to the operator (2026-11-30).

Record the answer verbatim in Step 7's pulse line, in one of three shapes, because `/branch-close` Step 5a reads this log rather than asking again:

- **looked** — what they saw, and whether it matched;
- **deferred** — where the item was written down (a `to-verify.md`, an issue) so it is tracked rather than lost. A deferral with a destination is an honest answer; one without is a non-answer.
- **declined** — recorded as declined.

The pulse continues either way. This is a stop for an answer, not a gate that blocks the branch.

### Step 5 — Drift check

Compare the trajectory against the **Non-goals**, the **Objective**, and the declared **Impact surface**. A branch opened as "engine internals" that has started editing `llms.txt` has moved surface — that is a real signal, not a formality, because it changes the version bump at close.

Then run the scope check, which lists every file the branch changed that the session file's `scope:` line does not cover:

```bash
node scripts/scope-check.mjs
```

Show its result to the operator, whatever it says. It exits 0 with nothing listed when everything is in scope, or when the file declares no `scope:` (it says so on stderr), 1 with the files outside the scope listed, and 2 when it could not run (no session file for the branch, or more than one). A listed file is either drift to undo or a widening of the scope to record: widen the `scope:` line and write the widening as an Amendment, never silently.

If the remit has _legitimately_ expanded (adjacent, shares the theme), append a dated entry to the intent file's `### Amendments` list — the one sanctioned channel for scope drift. If it looks like scope **creep** (a genuinely different subsystem or objective), say so and recommend stopping or deferring; never absorb it silently, and never spawn a new branch on initiative (the operator's call).

### Step 6 — Decide, out loud

State the call plainly, with its reason: **continue** (on track) / **adjust course** (re-steer, named correction) / **record amendment** (remit moved) / **ready to close** (criteria met, hand to `/branch-close`). This is the anti-rush, anti-abandon moment — the decision is deliberate, not drift.

**Before every decision, and always before "ready to close", list the open items.** Read the session file's Amendments and Pulse log, plus every report this branch received (a review, a clean room, a sweep, a subagent's caveats). List each item that is promised, "not fixed", "deferred", "left alone", "not yet" or "still open" and has not since been done. List each one in this pulse's entry with what will happen to it:

- **Done here**: the next step does it.
- **Asked**: put to the operator with `AskUserQuestion`, with "fix it here" recommended for anything inside the branch's theme.
- **Out**: a non-goal or a blocked item (waiting on a release, a freeze), named with its reason.

**Before "ready to close", run the close's finders here,** so the close confirms what this pulse found rather than discovering it:

```bash
node .claude/skills/docs-sweep/scripts/scope.mjs
node .claude/skills/corpse-collector/scripts/scan.mjs
node scripts/budgets.mjs --check
gh pr checks
```

Judge each triggered doc and each corpse row as the close would; a doc this branch made stale is fixed now, and a row it did not cause is named as such. Decide the version bump with the operator now (`/branch-close` Step 4a's table), and log it. With a pull request open, push first and read its checks green; a red or pending leg means not ready. Every finding joins the open-items list above. The operator asked for this on 2026-11-30: closes kept ending with "there's still more to do", because the sweeps that find the stragglers first ran at the close.

"Ready to close" is decided only when the list is empty or holds only **out** items. Phase 2 reached "ready to close" and its PR with four straggling items. The PR carried them as "What's deferred", and the operator had to open a second branch after the merge (2026-11-16). An Amendment's promise was likewise missed by two pulses (2026-11-14).

Then **offer one explanation**: name the single decision Claude took since the last pulse whose reasoning the operator is least likely to have seen — one sentence of what, one of why, one of what it would cost if wrong — and ask whether they want it explained further or overturned. One, not a digest. The operator was told twice to ask for an explanation (2026-09-05, 09-26) and did not; a lesson that depends on someone remembering to ask belongs in the beat that stops for them.

**Ask it with `AskUserQuestion`** (keep / explain / overturn), never as a closing sentence of the pulse report. An offer written in prose went unanswered twice (2026-10-07, 10-12), because a sentence at the bottom of a report reads as finished. If the operator still does not answer, log `Offer: unanswered` in Step 7 and open the next pulse with the same decision.

### Step 7 — Log the beat

Append one dated line to the intent file's `## Pulse log` section (the file `/branch-open` wrote, or the one just captured retrospectively in Step 1; create the section once if an older file lacks it), capturing the evidence, **the Step 4 eyeball answer** and the decision — e.g.:

```markdown
- **2026-09-05** — criteria 1–2 met (`test/unit/sitemap.test.js` green, 12 cases); criterion 3 not yet (llms.txt unwritten); no drift. **Eyeball: looked** — opened `examples/6-sitemap/public/sitemap.xml`, 12 `<loc>`s, all absolute. Decision: continue.
```

Do **not** tick the Intent block's `[ ]` checkboxes — status is reported live and logged here; the close's **Verdict** does the final tick against the pristine baseline. Then commit **only the session file** (never `-A` — keep code out of this commit):

```bash
git add planning/sessions/<that-file>
git commit -m "Pulse: <YYYY-MM-DD> <one-line decision>"
```

---

## Relationship to the other beats

| Beat               | Skill                  | Role                                                                           | Verification                                                     |
| ------------------ | ---------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **Frame**          | `/branch-open`         | Capture intent + success criteria as the baseline                              | —                                                                |
| **Steer**          | `/branch-pulse` (here) | Re-check criteria vs evidence; catch drift; decide continue/adjust/amend/close | Formative — `npm test`, advisory coverage, a bounded example run |
| **Verify & close** | `/branch-close`        | Verify against the original criteria + reflect + ship                          | Summative — the full `npm run gates` battery                     |

The pulse and the close are the formative/summative pair — the same split as `/test-coverage-check`'s advisory-vs-`--gate` modes. Evidence the pulse accrues in the `## Pulse log` is what `/branch-close` and `/session-reflect` read at the end, so the Verdict scores a criteria list that was checked all along, not one reconstructed cold.
