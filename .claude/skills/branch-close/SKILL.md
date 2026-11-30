---
name: branch-close
description: End-of-branch ritual. Checks branch safety and freshness, then /secrets-scan, /docs-sweep, /corpse-collector, the version bump, /test-coverage-check --gate, an operator eyeball on one changed artefact, the gates (`npm run gates`), an optional Codex review, /session-reflect, then pushes and opens the PR. Run this instead of manually pushing — it is the single command that replaces the manual sequence.
---

# Close Branch

## When to use

Run `/branch-close` when you are ready to open a pull request. This replaces manually running the gates, docs-sweep, retrospective, and `gh pr create`. It is the standard end-of-branch ritual.

> **Sub-agent / fork hard stop.** This skill MUST only be invoked by the human operator typing `/branch-close`, or by Claude Code's main session acting on an explicit human instruction to close. It MUST NOT be invoked autonomously by any sub-agent, fork, or agent running a plan step. If you are a fork or sub-agent — STOP here. Return your findings to the main session and surface them to the user. The human decides when the branch closes, not the plan.

`/branch-close` is the **Verify & close** beat — the summative end of the branch's work in the four-beat dev loop (**Frame** `/branch-open` → **Steer** `/branch-pulse` → **Verify & close**, here → **Tidy** `/branch-merged`, once the pull request has merged). The split is deliberate: the pulse is _formative_ (`npm test`, run often mid-branch); the close is _summative_ (the full `npm run gates` battery). If the branch was pulsed, its `## Pulse log` already holds evidence against the success criteria, so the verification here reads that trail rather than starting cold. A branch that reaches close having never been pulsed is doing all its verification in one batch at the boundary — exactly the drift the pulse exists to prevent.

Do not run if:

- You are on the base branch — Step 1 checks, and stops if so
- There are no commits since the base — nothing to PR
- A PR is already open for this branch — use `/docs-sweep` + `/session-reflect` alone to update it. A PR `/branch-pulse` opened as a draft at the first engine slice is the exception, drafted still or marked ready since: run the close as usual, and Step 9 takes it over

---

## On invocation

Before running any steps, output exactly:

```
"Goodbye, I'm gonna miss you. You had such a good potential. But then again, all good things must come to an end." — Q
```

Then proceed.

---

## Handling findings mid-ritual

The ritual is designed to surface issues before they reach the PR. Pausing to discuss, brainstorm, or resolve a finding is the ritual _working_ — not a failure. The steps are not a conveyor belt; they are checkpoints.

**Two types of findings, two responses:**

| Finding type                        | Examples                                                                                                                                                      | What to do                                                                   |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Hard blocker**                    | A gate fails; the test coverage gate fires (uncovered logic, no exemption)                                                                                    | Stop. Fix. Commit. Rerun `/branch-close` from the top.                       |
| **Soft finding requiring judgment** | Codex flags a potential bug; corpse-collector surfaces a real dead reference; docs-sweep reveals something complex; the secrets scan hits a suspicious string | Pause. Discuss with the operator. Resolve. Then apply the resume rule below. |

**Resume rule — simple and safe:**

- **You made new commits to resolve the finding** → rerun `/branch-close` from Step 1. A new commit must be scanned for secrets (Step 2), may have documentation implications (Step 3), may add logic that needs tests (Step 5), and must pass the gates (Step 6). The early steps are cheap and idempotent; the cost of rerunning is low.
- **You resolved by decision only** (false positive confirmed, historical breadcrumb accepted, "proceed anyway" agreed) → continue from the next step. No new code means no new risk.

**If a finding reveals significant scope drift** — something genuinely outside the original remit that warrants real design work — pause the ritual, record a dated **Amendment** in the branch's intent artefact (`planning/sessions/<date>-<slug>.md`), and decide with the operator whether to absorb the work on this branch or defer it. Do not silently expand scope and proceed.

---

## Execution instructions

### Step ordering rationale

The sequence follows two principles: **cheapest and most critical checks run first** (an early exit saves the most downstream work), and **fixes precede the gate that validates them** (so a single gate pass covers everything).

- **Secrets scan (Step 2)** is the cheapest possible check and the hardest possible stop. If a real credential is in the diff, nothing else matters.
- **Docs sweep (Step 3), version bump (Step 4a) and test coverage (Step 5)** all happen _before_ the gates so that documentation fixes, the bumped manifest, and any newly written tests are validated in the same gate pass — not in a second run.
- **Confirm the pulse-time eyeball (Step 5a)** reads the `## Pulse log` for the look that `/branch-pulse` Step 4 asked for while the artefact was warm. It sits before the gates so that anything it surfaces is fixed and re-validated in the same pass, and it only waits on a person in the fallback case where no pulse ever asked.
- **No open items (Step 5c)** comes after the sweeps and before the gates. The sweeps add to the list of open items, and anything it does is validated by the same gate pass.
- **Gates (Step 6)** validate the complete final state: code, docs, tests, and the bumped version in one authoritative pass.
- **Codex review (Step 7)** runs after the gates so expensive semantic review time is never spent on code a cheap gate would have rejected.
- **Retrospective (Step 8)** runs last among the checks — there is no value in reflecting on a branch that does not pass.

---

### Step 1 — Confirm branch state

```bash
node scripts/base-branch.mjs --name
git branch --show-current
BASE=$(node scripts/base-branch.mjs) || exit 1
git log "$BASE..HEAD" --oneline
git status
```

`scripts/base-branch.mjs` resolves the integration branch this work merges back into — `main`, or the major line currently in development (`v2` today). Every step below that says "the base" means whatever it printed.

The second prints the current branch: nothing means a detached HEAD, and the base's name means this checkout is on the base. The comparison is between names, from `--name`: the plain script prints a ref, which is `refs/heads/v2` in this repository, where `v2` is a tag as well as a branch, and would never equal a branch name. On a detached HEAD: stop, and ask which branch is being closed. On the base: stop, tell the user. If `--name` fails (an override naming a tag or a commit, so the base has no branch name), say so: the freshness check below is skipped, and Step 9 asks which branch the PR goes to. If there are uncommitted changes: tell the user and ask whether to commit first before continuing.

Then check whether the branch is behind the base:

```bash
git fetch origin
git rev-list --count "HEAD..refs/remotes/origin/<base name>"
```

`<base name>` is what `--name` printed. The count is against `origin/<base>`, not the local base: `git fetch` never moves a local branch, so a local base that was never pulled would count 0 while GitHub's base has moved on.

- If the count fails because origin has no `<base name>` (a base that exists only locally): say "origin has no `<base name>` — skipping freshness check" and continue.
- If `git fetch` fails (offline or no network): note "could not reach origin — skipping freshness check" and continue. Never block on this.
- If the count is 0: silent pass.
- If the count is > 0: warn — "This branch is N commit(s) behind `origin/<base name>`." Recommend merging (or rebasing onto) the base before continuing, so the rest of the ritual runs against an up-to-date base. This is the operator's call — never auto-merge.

### Step 2 — Secrets Scan

Invoke `/secrets-scan`. This scans the committed diff for key-shaped strings (always runs — cheap regex) and offers to invoke `/security-review` if the branch touches the modules that read the network or write outside the build directory (judgment call — the operator decides).

Runs here — before any other work — because a committed secret is the highest-severity stop condition. Discovering one after docs-sweep, coverage, and the gates would waste all of that work.

### Step 3 — Run /docs-sweep

Invoke `/docs-sweep`. This sweeps all commits on the branch for stale documentation — `AIKB/` module notes, the `CLAUDE.md` lookup table, `llms.txt`, `README.md` — and commits any fixes it makes. It runs **before** the gates so that anything it edits is validated by them, not pushed unchecked.

### Step 4 — Consider /corpse-collector (judgment call)

If the branch involved significant renames, module additions/removals, or public API changes, invoke `/corpse-collector` after docs-sweep. Skip for routine bug fixes. When in doubt, err toward running it — it is read-only and the cost is low.

Reason for running **after** docs-sweep: docs-sweep handles the targeted obligation-trigger updates (the things you knew to change); corpse-collector then catches the residual stale references the systematic pass missed. Any real corpse it surfaces that needs a fix is then caught by the gates below.

### Step 4a — Version bump

kiss-ssg is a **published npm package**, and its version counts **generations, not breaks** (`CLAUDE.md` § Git workflow): the major is the library's generation and moves only when kiss is reinvented, as v1 → v2 was. The public API is: the methods on `Kiss` (`lib/kiss.js`), the `config` shape (`lib/config.js`), the built-in Handlebars helpers, the `utils` named export, `package.json`'s `files` whitelist, and `engines.node`. Anything a consuming site can observe.

Read the branch's **Impact surface** from its intent artefact (captured at `/branch-open`) — it was recorded to answer exactly this question. Then:

| Bump                  | When                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **patch** (x.y.**z**) | Small fixes and small increments — engine internals, bug fixes, dependency updates, tooling and docs, and a small addition a site may use. The default for most branches.                                                                                                                                                                                                                                                                         |
| **minor** (x.**y**.0) | Meatier work — a real feature, or a change existing sites must adapt to (a removed or renamed method, a changed default, a raised `engines.node` floor). A minor's `CHANGELOG.md` entry carries a `### Upgrading` note (or `### Nothing for a site to change`), the text `npx kiss-ssg upgrade` prints to a site on `^2`, which receives it unasked. The note goes in the changelog only, never into `kiss-site-migrate`, which holds the method. |
| **major** (**x**.0.0) | A new generation of the library — kiss reinvented, practically a new project, as v1 → v2 was. Never proposed because of one change, however breaking; it is the operator's call alone.                                                                                                                                                                                                                                                            |

**While the version carries a prerelease tag** (`2.0.0-alpha.0` today), the line is not yet published as stable and the bump is `npm version prerelease --preid alpha` regardless of surface — unless the operator is deliberately cutting the release, which is their call to make explicitly, never yours to infer.

State the proposed bump type and the reason, then confirm with the operator before proceeding. **If the operator picks a different bump, stop and ask for their reason in one sentence**: it goes into the Amendment and shapes the `CHANGELOG.md` entry. If none is given, the Amendment says "no reason given", never a reason Claude inferred (2026-10-26: 2.8.2 was chosen over a proposed 2.9.0 and recorded without one). Then run:

```bash
npm version <patch, minor, major, or prerelease --preid alpha> --no-git-tag-version
```

`--no-git-tag-version` edits `package.json` and `package-lock.json` without creating a git tag — the PR merge is the version event, and the release is a separate deliberate act of the operator's, after the merge: typing `/kiss-publish`, which pushes the tag `v<version>` on the merged commit and so runs `.github/workflows/publish.yml`, which stages the version on npm for the operator to approve. The tag names the commit a version on npm (and a plugin install of that version) came from. Never tag or push a tag from this ritual: only `/kiss-publish` does.

This version is carried by `package.json`, the marketplace manifest (`.claude-plugin/marketplace.json`) and every plugin's own `plugins/<name>/.claude-plugin/plugin.json`, and `test/unit/plugin-manifests.test.js` fails if they disagree. You do not have to edit them: npm's `version` lifecycle hook runs `scripts/sync-plugin-versions.mjs` as part of the command above — including under `--no-git-tag-version` — so the manifests move with the bump. `git add` them along with the manifest below.

User-visible changes also get an entry in `CHANGELOG.md` at the repo root, written for someone building a site with kiss-ssg, not for someone maintaining it. Create the file if it does not exist yet (newest version first, `## <version> — <date>` headings). **When the work fixes a reported issue**, the entry says so in the one form `kiss-ssg issue --status` reads as shipped, `Fixes [#<n>](https://github.com/cprobert/kiss-ssg/issues/<n>)`, which `test/unit/changelog.test.js` holds every issue link to. The session file names the issue:

```bash
node bin/kiss-ssg.js session --get issue
```

An empty answer means the work started from no issue; one it fixes anyway is still linked. `test/unit/changelog.test.js` fails the gates if the first heading is not the version `package.json` declares, so a bump without an entry — or an entry without a bump — cannot reach the PR.

**Before the entry is committed, a fresh-context agent checks it against the code.** Give the agent the entry text and the branch's diff (`git diff <base>...HEAD`). Ask it to mark each sentence as held by the diff and `lib/`, wider than they hold, or false, citing `file:line`. Then fix every sentence it does not mark held. The agent must not be the session that wrote the entry: a changelog sentence written from a draft the operator approved passed Claude's own review and the docs sweep, and went out wider than the code each time. This happened on 2026-11-16, where Codex caught it, and on 2026-11-18, where this check caught it. Record what the agent found in the pulse log or the reflection, even when it is "nothing".

Write the entry alongside the bump, then commit both:

```bash
git add package.json package-lock.json CHANGELOG.md \
  .claude-plugin/marketplace.json plugins/*/.claude-plugin/plugin.json
git commit -m "chore: bump version to <the version npm version printed>"
```

The bumped version is validated by the gates in Step 6 — the `pack` gate in particular, which proves `llms.txt` and `AIKB/` still ship in the tarball.

### Step 5 — Test Coverage

Invoke `/test-coverage-check --gate`. This detects modules added on this branch that lack a matching `test/unit/` test and checks for inline `// @test-exempt: <reason>` justifications. In `--gate` mode it is a **hard blocker**: if uncovered logic files remain without an exemption marker, stop — write the missing tests and re-run `/branch-close`, or add `// @test-exempt: <reason>` near the top of each file, then re-run `/branch-close`. Branches with no new modules pass trivially.

Runs **before** the gates so that any tests written in response to this check are validated by the gate pass that follows — not in a separate re-run.

Use `/test-coverage-check` (no flag) mid-branch for advisory suggestions on what tests to write.

### Step 5a — Confirm the pulse-time eyeball

**This step no longer asks for the look; it confirms one happened.** It used to ask, and was deferred at four consecutive closes after already being retired into the ritual once (2026-09-12, 09-15, and twice on 09-16). The 09-15 log diagnosed the destination rather than the lesson: by the close the artefact is cold and a PR is five steps away, so "not now" is always the cheaper answer. The look now lives in **`/branch-pulse` Step 4**, where the artefact is warm and nothing is waiting on it.

Read the intent file's `## Pulse log` for an **Eyeball:** entry:

```bash
grep -n "Eyeball:" planning/sessions/<this-branch's-file>.md
```

- **`Eyeball: looked`** — quote what they saw into the close's report and carry it to Step 8. Done.
- **`Eyeball: deferred`** — name where it was written down (`to-verify.md`, an issue) and carry that forward as an open item on the PR. A tracked deferral is an honest outcome, not a failure.
- **`Eyeball: declined`** — record it verbatim.
- **No entry at all** — the branch was never pulsed, or was pulsed without the step. Say so plainly: **"no pulse-time eyeball happened on this branch"**, and ask once, here, with AskUserQuestion — the old behaviour, as the fallback rather than the norm. If the answer is again "not now", record it verbatim as **"unanswered — proceeding on the ritual's defaults"** and continue.

A branch that reaches this step with a `looked` entry has had the check done at the moment it was cheap. A branch that reaches it with nothing has skipped a beat, and the report should say which.

Either way the ritual continues: this is a stop for an answer, not a gate that blocks the close.

### Step 5b — Scope check

```bash
node scripts/scope-check.mjs
```

Show its result to the operator. It lists every changed file the session file's `scope:` line does not cover, exiting 1 when there is one; with no `scope:` line it says it checked nothing and exits 0; it exits 2 when it could not run. Each listed file is drift to undo or a widening of the scope: widen the `scope:` line and record the widening as an Amendment in the session file, then continue. Like Step 5a, a stop for an answer, not a gate that blocks the close.

### Step 5c — No open items

**This one blocks the close.** Make the same list `/branch-pulse` Step 6 makes. Read the session file's Amendments and Pulse log, plus every report the branch received and this ritual's own steps so far (the docs sweep's "left alone", the corpse collector, the secrets scan's follow-ups, a subagent's caveats). List every item that is promised, "not fixed", "deferred", "left alone", "not yet" or "still open". Then for each one:

- **Do it now.** Commit it, then rerun `/branch-close` from Step 1, as for any finding fixed with new commits.
- **Or ask** the operator with `AskUserQuestion`, with "fix it here" recommended for anything inside the branch's theme.
- **Or name it out**, as a non-goal or blocked (waiting on a release, a freeze), with the reason.

The close goes on only when every item is done or out. Only the **out** items may appear in the PR's "What's deferred", and each one carries its reason. Phase 2 opened PR #97 with four straggling items in that section, and the operator had to open a second branch to finish them after the merge (2026-11-16).

### Step 6 — Run the gates

**Stop any preview or watcher over the repo first** — VS Code's Live Server, an example's `--dev`, `node docs --dev` (`npm run dev`). It holds build folders open on Windows, so example 7's atomic promote fails inside the test run (2026-09-27), and a build can overwrite the folder it is serving (2026-10-01). If one is running, ask before stopping it.

```bash
npm run gates
```

`scripts/gates.mjs` runs six gates — **test** (`vitest run`, which includes `test/aikb.test.js`'s docs-sync check), **lint** (`eslint .`), **typecheck** (`tsc -p tsconfig.check.json` — checks `lib/`, `scripts/` and `bin/` against their JSDoc, never emits), **format** (`prettier --check` on the files this branch changed), and **pack** (`npm pack --dry-run`, proving `lib/`, `llms.txt` and `AIKB/` are all still in the published tarball), and **budgets** (`scripts/budgets.mjs --check`, the feature freeze: any budget in `planning/budgets.json` that grew fails it, and the two watched numbers, `AIKB/` bytes and session logs, only print; growth the branch earns is re-recorded with `--record` in its own commit, saying why) — printing a compact pass/fail line per gate with its whole output on failure, and exiting non-zero if any fail.

CI runs the same script on every push and PR (`.github/workflows/ci.yml`), so green here is green there — running it now just means you find out in seconds rather than after the push. Treat a red gate as a hard stop: fix, commit, and re-run `/branch-close` (docs-sweep is idempotent and corpse-collector is read-only, so re-running the earlier steps is cheap). Do not run the retrospective or push until green.

### Step 7 — Codex review (judgment call)

**The default is to run it whenever the branch changed `lib/` or `bin/`**, and a close that skips it there says why in its report — "this session reviewed it" is not a reason, because an author reviewing its own diff has the author's blind spots. Four reflections asked for exactly this before it was the default (2026-09-06, 09-16, 09-21, 09-26), and on the two where one ran (09-21, 09-26) it found defects the gates and the session's self-check had passed. Otherwise skip it for docs-only or trivial branches, where a code review is a multi-minute round trip that finds nothing (the same judgment call as `/corpse-collector`). Skip it too — noting why in the close — if the Codex plugin isn't installed or authenticated in this environment: it needs per-user OpenAI auth that committed config can't supply, so not every operator will have it, and a missing reviewer must never block the ritual.

```bash
ls -d ~/.claude/plugins/cache/openai-codex/codex/*/scripts/codex-companion.mjs
BASE=$(node scripts/base-branch.mjs) || exit 1
node <the companion of the newest version ls listed> review --wait --base "$BASE" --scope branch
```

Read the version folders as versions, not as text: `1.0.10` is newer than `1.0.9`, though `ls` sorts it first.

Call the companion script directly — **not** `Skill({ skill: "codex:codex-cli-runtime" })`. That skill declares itself for use only inside the `codex:codex-rescue` subagent and explicitly forbids `review` through that path (it is a `task`-only forwarder), so invoking it here loads a contract that refuses the request. The other slash command, `/codex:review`, has `disable-model-invocation` set and can only be triggered by the operator typing it. The companion script is therefore the one model-invocable route, and listing it keeps it working across plugin version bumps rather than pinning a path like `1.0.2/`.

Pass `--wait` so the review runs **synchronously** and the close blocks until the findings are back. The async `--background` pattern is for fire-and-forget work — it doesn't fit a linear ritual where this step gates the next. The review is **read-only**: it reports, it never edits.

It runs **after** the gates on purpose. Codex is the _semantic_ complement to the gates' _mechanical_ checks — it reads the diff for logic and design issues that test/lint/format/pack structurally can't see — so reviewing **known-green** code means an expensive review is never spent on code a cheap gate would have rejected.

**A review covers the diff it saw, not the branch.** If one already ran — the operator typed `/codex:review` mid-ritual, or an earlier close round reviewed — compare its commit with `HEAD`: if commits followed, run it again here, over the branch or at least from the reviewed commit to `HEAD`. Four commits after a mid-ritual review went unreviewed by anything but the author (2026-10-06), and a fix landed after a rate-limited review with only its tests behind it (2026-10-03). If the reviewer is unavailable, name the unreviewed range in the close's report and the PR (`<reviewed>..HEAD — no independent review`); a fresh Claude agent may add findings, but it does not close that gap.

**Check what the review actually read before calling it a review of the branch.** A Codex pass that opened five files of a fifty-file branch (2026-11-04) is not one, and a whole-branch diff over about 1 MB, most of it generated `docs/` and `types/`, overflows the companion before Codex sees anything (`spawnSync … ENOBUFS`, 2026-11-05). Split it by commit range (`--base <commit>`), or give a read-only Codex `task` a prompt that names the range and the paths (`git diff <base>...<commit> -- lib bin`). Agree the scenarios that count with the operator first (CLAUDE.md § Rules, the review-loop stop condition), and name in the report which ranges were reviewed and which were not.

Surface the findings and triage them **with the operator**: Codex output ranges from real bugs to nits and false positives, so this is a human call, not an auto-fail. **Fix-now** (commit the fix, then re-run the gates and this step) or **proceed** — the operator decides; a finding neither silently blocks nor silently passes.

### Step 8 — Run /session-reflect

Invoke `/session-reflect`. This writes the supervised-collaboration reflection to `planning/sessions/` and commits it (filling the branch's intent artefact if `/branch-open` created one). It runs **after** the gates deliberately — there's no point reflecting on a branch that doesn't pass. Hand it the Step 5a outcome — `looked` and what they saw, `deferred` and where to, `declined`, or "no pulse-time eyeball happened on this branch" — so the reflection reads **Verification & ownership** from what a human actually checked rather than from Claude's own summary. Scope that drifted during the branch and was recorded as **Amendments** in the intent artefact is legitimate emergent work — the reflection weighs it as good drift vs scope creep, not as a failure to match the original remit verbatim.

### Step 9 — Push and open PR

Push all commits (including any added by docs-sweep and the retrospective):

```bash
git push -u origin HEAD
```

Then open the PR **against the base branch** — while `v2` is the line of development, a PR opened against `main` would propose the entire v2 rewrite as its diff. **If this branch has an intent artefact** (from `/branch-open` — the `planning/sessions/` file whose `branch:` frontmatter matches), seed the Summary from its **Objective** and the Test plan from its **Success criteria**, so the reviewer reads the original intent beside the diff. Otherwise write them from the diff.

The PR body is the same in every case:

```markdown
## Summary

<1-3 bullet points — seed from the intent's Objective if present>

Fixes #<n> <one line per issue this work fixes: the session file's `issue:`, and any other the CHANGELOG entry links; omit when none>

## What's deferred

<only Step 5c's **out** items: each a non-goal or blocked, with its reason; if none, omit this section>

## Test plan

- [ ] `npm run gates` passes (test, lint, typecheck, format, pack, budgets)
- [ ] <the intent's Success criteria, if captured, each as a checkbox>
```

**A pull request is already open** (`/branch-pulse` opened a draft at the first engine slice; `gh pr list --head <branch> --state open --json number,isDraft` shows it, a draft or one the operator has since marked ready): do not open a second. Write the body above into it, so the reviewer reads the same body either way:

```bash
gh pr edit <number> --title "<concise title, under 70 chars>" --body-file - <<'EOF'
<the body above>
EOF
```

Then, only when `isDraft` was true, mark it ready:

```bash
gh pr ready <number>
```

**Otherwise, how you open it depends on the surface.** `/branch-open` explicitly supports being run on the mobile / web harness, so the close must not assume a desktop CLI. Check what's available and take the first that applies:

1. **`gh` CLI present** (`command -v gh`) — the normal desktop path:

   ```bash
   BASE_NAME=$(node scripts/base-branch.mjs --name) || exit 1
   gh pr create --base "$BASE_NAME" --title "<concise title, under 70 chars>" --body-file - <<'EOF'
   <the body above>
   EOF
   ```

   The body goes in on stdin through `--body-file -`, as CLAUDE.md asks of every PR body: a quoted heredoc, never a double-quoted argument.

   `Fixes #<n>` closes the issue when the PR merges into the repository's **default** branch (`main`). Against a base that is not the default (a `v2`-style line), it closes nothing: say so in the report, and close the issue by hand when that line is released.

   `--name` prints the base branch's own name, which `--base` needs. If it says the base is not a branch (an override naming a tag or a commit), the block stops before `gh` runs: ask which branch the PR goes to.

2. **No `gh`, but GitHub MCP tools are available** — the mobile / web harness case. Create the PR with the MCP `create_pull_request` tool, passing the same title and body, with this branch as head and the base branch as base. Do not try to shell out to `gh` first to "check" — its absence is the signal, and a failed command in the transcript is noise.

3. **Neither** — do not fail silently and do not leave the operator guessing. The push in this step has already succeeded, so the work is safe. Print the exact title and the complete body as a copy-paste block, plus the compare URL (`https://github.com/cprobert/kiss-ssg/compare/<base>...<branch>?expand=1`), and tell the operator the PR is the one remaining manual step.

### Step 10 — Report

Return the PR URL to the user. One line confirming: gates passed, docs swept, the operator eyeball answered (or unanswered), retrospective committed, PR open.

Then name the next step: once the pull request has merged, `/branch-merged` deletes the local branch and prunes. **If the branch is in a worktree** (the session file's `worktree:`), say so with its path, and that it stays until the merge — review fixes go there — and `/branch-merged` removes it then. Never remove it now.

Then check whether the logs themselves are due a sweep — the close keeps one branch's memory honest, and nothing in it keeps the whole set honest:

```bash
node bin/kiss-ssg.js session --list
```

Its last column is the date each log was consolidated, `-` for one never folded in.

**Recommend `/memory-consolidate` when either trigger fires** — the same rule `/branch-open` reads back against:

- a Feedback item has recurred in **three or more** logs, counting the one `/session-reflect` just wrote against every earlier log and skipping anything already in `.claude/skills/memory-consolidate/retired.md`;
- **five or more** logs lack `consolidated:`.

Add one line to the report naming the trigger and its evidence — the lesson and its dates, or the count. **Do not run it here**: it edits `CLAUDE.md` and the ritual skills, and those edits have no business in the diff you just verified and pushed.

---

## Relationship to other gates

| Gate                                  | Automated?                                                                                            | When                       |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------- |
| `/secrets-scan`                       | Invoked by `/branch-close`                                                                            | Secrets Scan step          |
| `/docs-sweep`                         | Invoked by `/branch-close`                                                                            | Docs Sweep step            |
| `/corpse-collector`                   | Invoked by `/branch-close` (judgment call)                                                            | Corpse Collector step      |
| `/test-coverage-check --gate`         | Invoked by `/branch-close`                                                                            | Test Coverage step         |
| Operator eyeball (AskUserQuestion)    | Asked by `/branch-pulse` Step 4, while the artefact is warm; **confirmed** at `/branch-close` Step 5a | Pulse-time, then the close |
| `npm run gates` (`scripts/gates.mjs`) | Run by `/branch-close`                                                                                | Gates step                 |
| `codex-companion.mjs review --wait`   | Run by `/branch-close` (judgment call)                                                                | Codex Review step          |
| `/session-reflect`                    | Invoked by `/branch-close`                                                                            | Retrospective step         |

The pre-commit hook and CI cover formatting and the gate battery on their own. Everything else in this table — the secrets scan, the docs sweep, the coverage gate, the version bump, the operator eyeball, the reflection — runs only because this ritual runs it. Pushing without `/branch-close` skips all of those.
