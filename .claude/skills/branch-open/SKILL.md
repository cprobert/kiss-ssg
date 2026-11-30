---
name: branch-open
description: Start-of-branch ritual, the mirror of /branch-close. Run on the base branch before starting a piece of work — it interviews you to capture the intent (objective, success criteria, non-goals, impact surface, expected shape), writes that intent as a committed session-log artefact bound to the new branch, then creates the branch. The captured intent seeds the PR body and is the brief the closing reflection evaluates against. Use whenever you are about to start a new branch / piece of work, or when asked to "open a branch", "start a feature", "capture intent", or "spec this before we build".
---

# Open Branch

`/branch-open` is the front bookend of the dev loop. `/branch-close` evaluates whether we did what we set out to do — so something has to _record_ what we set out to do. That's this skill: capture intent up front, as a committed artefact, so the brief is real (not reconstructed from memory at the end), seeds the PR, and is the baseline the closing reflection scores against.

The captured intent lives in one `planning/sessions/<date>-<slug>.md` file per branch. `/branch-open` writes its **Intent** half; `/branch-close` → `/session-reflect` writes its **Reflection** half into the same file. Open and close are two ends of one artefact.

> **Why `planning/`, not `docs/`.** `docs/` is build output — `docs.js` empties it on every run (`cleanBuild: true`), so nothing hand-written survives there. Session logs live beside the specs and plans in `planning/`.

## When to use

Run `/branch-open` before you start a new piece of work — normally on the base branch, but also when the harness (mobile / web) has already dropped you on a fresh auto-created feature branch, in which case it **adopts** that branch rather than nesting a new one (Step 1). Do not run it once real work is already underway — use it at the clean starting line.

**Where the branch lives.** The first word of the arguments can choose:

- `/branch-open worktree` — a new worktree beside the repository (`../kiss-ssg-<slug>`), set up and ready (Step 4). Use it when this checkout is busy: another agent session is working in it, or a dev server or watcher holds its build folders.
- `/branch-open here` — this checkout. A busy checkout refuses it and offers a worktree.

With no mode, Step 1 asks. A worktree does not change **one open branch at a time** (`CLAUDE.md` § Git workflow): it gives the branch a folder of its own, not a licence for a second open branch.

---

## On invocation

Before the interview, pick **one of the quotes below at random** (vary it each time) and output it exactly — quote then attribution — then proceed:

- "Alone we can do so little; together we can do so much." — Helen Keller
- "While every love story comes to an end, I'm so glad we're only on chapter one."
- "Let's start from now and make a brand new ending." — Carl Bard
- "Coming together is a beginning, staying together is progress, and working together is success." — Henry Ford
- "I can do things you cannot, you can do things I cannot; together we can do great things." — Mother Teresa
- "If you want to go fast, go alone. If you want to go far, go together." — African Proverb
- "And suddenly you know: It's time to start something new and trust the magic of beginnings." — Meister Eckhart
- "A journey of a thousand miles begins with a single step." — Lao Tzu
- "It always seems impossible until it is done." — Nelson Mandela

---

## Execution instructions

### Step 1 — Confirm starting state

```bash
node scripts/base-branch.mjs --name
git branch --show-current
git status
```

`scripts/base-branch.mjs` resolves the integration branch — `main`, or the major line currently in development (`v2` today) — and `--name` prints its name. The second prints the current branch: nothing means a detached HEAD, and the base's name means this checkout is on the base. The comparison is between names, from `--name`: the plain script prints a ref, which is `refs/heads/v2` in this repository, where `v2` is a tag as well as a branch, and would never equal a branch name. Every step below that says "the base" means the name `--name` printed, which is also what the session file's `base:` holds: a name, never the ref the plain script prints, which is `refs/heads/v2` here, where `v2` is a tag as well, or `origin/main` in a clone with no local `main`. If it stops saying the base is not a branch, ask which branch the work merges into. Override it with `git config kiss.baseBranch <name>` if it guesses wrong.

Two starting cases:

- **On the base branch** — the normal case. You'll create a new branch in Step 4.
- **Already on a feature branch** — the harness (mobile / web) often auto-creates one before you ever reach `/branch-open`. Do **not** branch off it (no branch-of-a-branch). Instead **adopt the current branch in place**: capture intent onto it and skip Step 4's creation. Confirm first ("You're already on `<branch>` — I'll capture intent onto this branch rather than create a new one"). Adopt it only when it is this work's: the harness made it for this session, or the operator says so. A branch with work or an intent file of its own, or one nobody here can account for, is another session's, and the checkout is busy (below), which means a worktree. If you cannot tell which it is, ask before writing anything.

If there are uncommitted changes: surface them and ask whether to stash/commit first.

**Is this checkout busy?** It is when it has uncommitted changes that are not this work, when it is on a branch another session is working on, or when `git worktree list` and the conversation say another session is using it. Do not `git checkout -b` in a busy checkout: switching branches pulls the files out from under the other session. Plan a worktree instead (Step 4). Ask if you cannot tell.

**Mode.** Take it from the arguments (`worktree` or `here`). With none, and no branch to adopt, ask: "Here, or in a new worktree?" — recommending the worktree when the checkout is busy. A busy checkout always gets a worktree: if the operator said `here`, say why not and offer one. An explicit `worktree` wins over adopting a fresh branch: a branch checked out here cannot also be checked out in a worktree, so leave it and make a new branch in the worktree.

### Step 2 — Weight the interview

Match the interview to the work:

- **Trivial** (typo, one-line fix, obvious chore): skip the interview — capture a one-line objective and go. Don't make a small change sit through a requirements session.
- **Substantial** (a feature, a refactor, anything ambiguous or with real blast radius): run the full interview below.

When unsure, ask one question: "quick chore, or something worth speccing?"

### Step 2a — Read back the Feedback, and count how often it has come back

```bash
node bin/kiss-ssg.js session --list
```

It lists every log, newest first by the date its name starts with, one per row: its path, `branch`, `status`, and the date it was `consolidated` (`-` for one never folded in). Read the first three rows' `## Feedback` sections — the recommendations the last three branches left for next time. Anything that appears in **two or more** of them is a lesson that has not stuck, and this branch inherits it: surface those items to the user before the interview and keep them visible through it, so the criteria can be written to hold them. A reflection nobody reads at the next open is a diary, not institutional memory.

The three-log read-back is the briefing. The **count** is the diagnosis, and it needs the whole history: every row of the listing, and the rows whose last column is `-`, the ones never folded in.

Skim **every** log's Feedback, not the last three, and tally which lessons recur — then say that you did. Three is too narrow a window to see the pattern: "look at one built page yourself" recurred across four logs in five days in this repo (2026-09-05, 09-06, 09-08, 09-09) and a window of three would have shown it as an ordinary one-off at any point along the way.

**Skip anything already listed in `.claude/skills/memory-consolidate/retired.md`.** A lesson in that table has been dealt with — it is a rule in `CLAUDE.md` or a step in one of these rituals now, not an outstanding recommendation — so re-surfacing it as inherited feedback is noise that trains the operator to skim the read-back.

**Recommend `/memory-consolidate` when either trigger fires**, before the interview, naming which one and the evidence:

- a lesson has recurred in **three or more** logs — nobody is going to learn it by being told a fourth time; it needs promoting to a rule or a ritual step;
- **five or more** logs lack `consolidated:` — the logs have outrun the read-back, and everything older than the last three is write-only.

It is a recommendation, not a gate: the user may open the branch anyway. **Do not run `/memory-consolidate` from here** — it is a separate beat, and its `CLAUDE.md` and skill edits do not belong in this branch's first diff.

**A recurring item that is a piece of work, not a habit, is a scheduling question — stop and ask it.** "Promote X to `scripts/`", "build a fixture for Y", "measure Z" cannot be learned by being read back; it only stops recurring when someone decides when it is done. When the read-back finds such an item in **two or more** logs, put it to the operator with `AskUserQuestion` before the interview: **this branch** (it joins the intent as a criterion), **the next branch** (it becomes that branch's objective, named now), or **dropped** (with the reason in one sentence, recorded in this session file's Amendments). The arm harness was asked for in five logs (2026-10-13, 10-21, 10-31, and twice on 11-01) and rebuilt in a scratchpad every time, because each read-back surfaced it and none asked when.

**List the open issues beside the read-back.** Client sites report to this repository with `kiss-ssg issue` (GUIDE.md § Reporting to kiss-ssg), so the issues are the sites' half of the Feedback:

```bash
gh issue list --state open --limit 20
```

Name any that the work about to start would close, and any that has waited long. When the arguments name an issue (a URL or `#<n>`), the work starts from it: read it, and let its title and body seed the Objective and criteria.

```bash
gh issue view <n> --comments
```

Record it in the session file's frontmatter as `issue: <n>` (Step 5): `/branch-close` reads it for `Fixes #<n>`. `gh` missing or signed out: say so and carry on without the list.

**Also list possibly abandoned work.** A row whose `status` is `open`, on a branch that is not the one you are about to work on, is a piece of work somebody walked away from. Name each one with its branch and its opened date and ask the user what it is — finished but never closed, still genuinely in flight elsewhere, or abandoned. Their call, not yours: do not close, delete or adopt any of them. If one names the branch you are adopting in Step 4, that is not abandoned work — that is this piece of work.

### Step 3 — Interview for intent

Elicit the fields below. Use AskUserQuestion for the structured choices (impact surface, expected shape) and open dialogue for the objective and criteria. Ask only what actually shapes the work — questions that reduce real ambiguity, not interrogation theatre. If the user already stated something clearly, reflect it back rather than re-asking.

- **Objective** — one sentence: what are we doing and why.
- **Success criteria** — the checkable conditions for "done". This is the keystone: it becomes the PR test plan, the reviewer's acceptance list, and the reflection's "did we achieve the objective?" verdict. Push for criteria that are observable, not vibes.
  **When the branch changes something an agent or a person in a consuming project follows** — a shipped skill, `llms.txt`, `README.md`, `GUIDE.md`, an example, a CLI command — propose one **clean-room criterion**: a fresh sub-agent, given only what ships (the packed tarball, the docs a user would read), starts in an empty folder and reaches a result that passes `kiss-ssg check`, reporting every place it had to guess. Write it into the criteria here, not at the close: it was recommended in four reflections (2026-09-06, 09-10, 09-16, 09-26) and ran on two of those branches — both times because someone chose to, and on 09-26, where it was a criterion from the open, it found three gaps every gate had passed.
  **When the branch changes what a consuming site's build runs** (a `lib/` module, a runtime dependency, `engines.node`), propose one **fleet criterion**: one of the operator's real sites, built from a packed tarball of the base and then of the branch, back to back, with `kiss-ssg check` on each, the two reports compared with `lib/check.js`'s `diffReports` and key by key (durations aside), and the two build folders byte for byte. `node scripts/fleet-check.mjs <site folder> --base <base>` is how it runs: it clones the site into the OS temp (never the site's own folder), installs each tarball rather than a link, and exits 1 when anything differs. This repo's examples and docs site resolve kiss from the working tree, so they cannot show what a site installing from npm gets. Each difference gets explained. A report kept from earlier is not a baseline: the same tarball gave different page hashes hours apart (2026-11-06). Write it into the criteria here: it found a branch-made defect when it ran mid-branch (2026-11-04), went unrun on a branch where it was only offered, leaving that branch's changelog claim ("nothing in a site changes") without evidence (2026-11-06, security bumps), and ran clean as a criterion on the next (2026-11-06, Dependabot round 1).
- **Non-goals / out of scope** — what we are deliberately not doing. Guards against scope creep and tells the reviewer what not to expect.
- **Impact surface** — which layer this work touches. kiss-ssg is a published npm package, so this is not decoration: it decides the version bump `/branch-close` proposes at Step 4a, and which docs `/docs-sweep` will hold you to.
  - **Public API** — anything a consuming site can observe: `lib/kiss.js`'s methods, the `config` shape, the built-in helpers, the `files` whitelist. Obliges `llms.txt` + `README.md`, and a patch or minor bump by size (the major is reserved for a new generation of the library — `CLAUDE.md` § Git workflow).
  - **Engine internals** — a `lib/` module's implementation with the API unchanged. Obliges that module's `AIKB/` doc, and a patch bump.
  - **Tooling & docs** — tests, skills, `scripts/`, the docs site under `src/`, `planning/`. Patch bump, or none.
- **Expected shape** — planned (the destination known up front, the route largely mapped) or emergent (the goal and route revealed as we go). Both are valid; naming it sets expectations and lets the reflection's Reflect section compare actual vs expected.
- **Assumptions** — what the brief takes as true about the code and the world, each marked **measured** (a command run or a line read, and when) or **inferred** (reasoned, not checked). A substantial brief with no assumptions is not opened: ask until there are some, because an unstated assumption is the one nobody checks.
- **Scope** — the paths the branch may change, as glob patterns on one line separated by commas (the `scope:` key in the template). Optional: a trivial chore may omit it, and `node scripts/scope-check.mjs` then says it checked nothing.

Three more fields, **asked only for a substantial branch** — a chore does not need any of them, and asking anyway is the interrogation theatre this step warns against:

- **Delegation convention** — who briefs and who implements, and what the agents may do. Say it once here rather than re-deciding it per task: normally the main session briefs and reviews, sub-agents implement inside a named scope, and **agents never commit** — the operator's diff review is the checkpoint, and a sub-agent that commits removes it. Record whatever this branch actually agrees, including "no delegation, one session".
- **Independent review** — ask only when the branch will change `lib/` or `bin/`. Settle now who reviews and when: Codex (check it has credit) or `/code-review`, at the first engine slice (`/branch-pulse` Step 3) and at the close (`/branch-close` Step 7). Record the answer, including "closes without Codex" and the operator's reason. Left to the close, the call is made there under pressure: Codex was out of credit twice on 2026-11-08 and that branch merged with a review gap; Phase 0 decided "no Codex" at its widening and reversed it at the close, where the Codex round found two real defects a mid-branch review would have found cheaper (2026-11-11).
- **Contract** — ask only when more than one workstream is expected. Name the `planning/plans/<date>-<slug>.md` the workstreams build against: the one document that says what each workstream owns, which files it may touch, and where the seams are. It is amended **in place**, with a dated section, when the design moves — never forked into a second plan, or the workstreams start building against different documents without anyone noticing. Write the file (or confirm it exists) before the first workstream starts, and put its path in the session file so the reflection can be read against it. **Then critique it before a line is built against it** — spend one fresh-context agent on an adversarial read of the contract alone, asking of every artefact it names: what writes this, when, and what moves its baseline? A contract's load-bearing flaws are findable from the document by someone who has not been in the conversation that produced it, and they are an order of magnitude cheaper to find there than in the workstreams. This has paid twice (`2026-09-10`, where the first design's baseline flaw was findable from the contract alone and was not found; `2026-09-12`, where the critique ran and fifteen blockers came out before any code).

### Step 4 — Name and create the branch (only when starting from the base branch)

**Adopting an existing branch (Step 1):** skip this — you are already on it. Use the current branch name in the session-file frontmatter.

**Starting from the base:** propose a branch name from the objective (`feat/…`, `fix/…`, `chore/…`, `refactor/…`) and a kebab-case slug. Confirm with the user, then:

- **Here** (the checkout is free):

  ```bash
  git checkout -b <branch-name>
  ```

- **Worktree** (asked for, or the checkout is busy). First choose its start point: a worktree does not move the main checkout's branch, so the local base can be out of date, or ahead of `origin`.

  ```bash
  git branch --show-current
  node scripts/base-branch.mjs --name
  ```

  `base-branch.mjs` works the base out from this checkout's HEAD, which is right when the checkout is on the base. **If it is on another branch** (the usual reason for a worktree), the base printed is that branch's base, a guess from someone else's work: confirm it with AskUserQuestion, the printed base first. If `--name` says the base is not a branch (an override naming a tag or a commit), stop and ask which branch to start from. Then, with the base's name written in:

  ```bash
  git fetch origin
  node bin/kiss-ssg.js base --base <name> --start
  git rev-parse --show-toplevel
  ```

  `base --start` prints the ref to start from, in full: `refs/remotes/origin/<name>`, unless the local base has commits `origin` lacks (they are kept) or only the local one exists. When the two have diverged it exits 1 and says so: stop and ask. The last command prints the repository's root, and the worktree goes beside it:

  ```bash
  git worktree add --no-track -b <branch-name> <the root>/../kiss-ssg-<slug> <the ref --start printed>
  git worktree list
  ```

  The path starts from the repository's root, not the current folder, so the worktree lands beside the repository wherever this runs. `git worktree list` shows its absolute path: that is the path for the session file's `worktree:` line, so it means the same thing wherever `/branch-merged` runs. `--no-track` keeps the start point from becoming the branch's upstream, so `/branch-close` pushes the branch to its own name. If the folder exists, choose another slug; never reuse or delete a folder.

  A new worktree has no `node_modules`. Run `npm ci` in it, which installs exactly what `package-lock.json` says and never rewrites it (a plain `npm install` can, and `/branch-merged` removes a worktree only when it is clean), and **wait for it to finish** before Step 6: the pre-commit hook runs in the worktree too, and its format check imports `prettier` from the worktree's own `node_modules`, so a commit made before the install fails. The gates, the examples and `node docs` need it as well. If it fails, report it and stop; never commit past the hook with `--no-verify`. Every later step, and the rest of the branch, happens in the worktree: tell the operator its path, to open it in its own editor window and agent session, and that `/branch-merged` removes it once the pull request has merged.

### Step 5 — Write the intent artefact

Create `planning/sessions/<date>-<slug>.md` using the template below — in the worktree, if Step 4 made one, with its path in `worktree:`: that line is how `/branch-merged` knows which worktree this session made, and it removes no other. `<date>` is today. The frontmatter binds the file to the branch — that is how `/branch-close` later finds _this_ session among many (match `branch:` to the current branch; `status: open`). Leave the Reflection half as a marked placeholder for the close.

### Step 6 — Commit the intent

```bash
git add planning/sessions/<date>-<slug>.md
git commit -F - <<'EOF'
Open branch: <objective, short>

Intent captured at branch-open.
EOF
```

Then tell the user: branch created, intent captured — start the work, run `/branch-pulse` to take stock against the criteria as you go, and run `/branch-close` when done. **Name when the first pulse is due** — after the first slice of work lands, and at minimum once per working session the branch stays open. Claude offers the pulse rather than waiting to be asked for it. Remind them this is now the **single active branch**: work stays here until close, scope drift is recorded as a dated **Amendment** in this file (not split into a new branch), and you will not create another branch on your own initiative — only when they explicitly ask.

---

## Session-file template

```markdown
---
branch: <branch-name>
base: <the base name Step 1 printed>
status: open
opened: <YYYY-MM-DD>
worktree: <the worktree's absolute path, as `git worktree list` shows it, only when Step 4 made one; else omit the line>
issue: <the GitHub issue number this work fixes, only when there is one; else omit the line>
scope: <the paths the branch may change: glob patterns on one line, separated by commas, e.g. `lib/a.js, test/unit/a.test.js, docs/**`; else omit the line>
---

# Session — <YYYY-MM-DD>: <Descriptive Title>

## Intent (captured at /branch-open)

**Objective:** <one sentence>

**Success criteria:**

- [ ] <observable condition for done>
- [ ] <…>

**Non-goals / out of scope:** <what we are deliberately not doing>

**Impact surface:** public API | engine internals | tooling & docs — <one line why>

**Expected shape:** planned | emergent | between — <one line why>

**Assumptions:** <each a claim about the code or the world, marked measured (what was run or read, and when) or inferred; substantial branches only>

**Delegation convention:** <who briefs, who implements, what the agents may not do — or "none: one session"; substantial branches only>

**Contract:** <path to the `planning/plans/` document the workstreams build against, amended in place with dated sections — omit when there is only one workstream>

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
```

---

## How it fits the dev loop

The branch runs as four beats, all reading this one session file: **Frame** (`/branch-open`, here) → **Steer** (`/branch-pulse`, repeated mid-branch) → **Verify & close** (`/branch-close`) → **Tidy** (`/branch-merged`, once the pull request has merged).

- **`/branch-pulse`** reads this file's **Success criteria** mid-branch and checks progress against them with evidence, logging each checkpoint to the `## Pulse log` section — so drift is caught while the work is warm, not discovered cold at the close.
- **`/branch-close` → `/session-reflect`** finds this file by its `branch:` frontmatter, writes the Reflection beneath the marker (reading **Intent** for the Reflect section, the **Pulse log** for accrued evidence, and checking **Success criteria** in the Verdict — "did we achieve the objective?"), and flips `status: closed`.
- **`/branch-close` PR body** seeds its Summary and Test plan from the captured **Objective** and **Success criteria**, so the reviewer sees the original intent beside the diff. Its version bump reads the **Impact surface**.
- **`/branch-merged`** reads this file from the branch, after the pull request has merged, for its `worktree:` line: the only worktree it will remove.
- A branch not opened with `/branch-open` simply has no intent file — `/branch-pulse` falls back to asking what to check, and `/session-reflect` falls back to creating a fresh reflection, so this is additive, not required.
