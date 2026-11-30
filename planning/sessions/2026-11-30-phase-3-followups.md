---
branch: chore/phase-3-followups
base: main
status: open
opened: 2026-11-30
worktree: C:/Code/kiss-ssg-phase-3-followups
scope: lib/rebuild.js, lib/watcher.js, AIKB/rebuild.md, AIKB/watcher.md, AIKB/testing.md, test/integration/watch.test.js, test/unit/rebuild.test.js, scripts/fleet-check.mjs, test/unit/fleet-check.test.js, .claude/skills/branch-pulse/SKILL.md, .claude/skills/branch-close/SKILL.md, CLAUDE.md, CHANGELOG.md, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, planning/**
---

# Session — 2026-11-30: Phase 3 follow-ups (the watch flake, whole-report fleet check, draft PR at the first slice)

## Intent (captured at /branch-open)

**Objective:** Close the three items Phase 3 (PR #104, 2.19.0) left open: find and fix the cause of the `watch.test.js` flake, promote the whole-report comparison into `scripts/fleet-check.mjs`, and have `/branch-pulse` offer a draft PR after the first engine slice so CI runs on Linux mid-branch.

**Success criteria:**

- [ ] `test/integration/watch.test.js` "settles rapid asset and page edits together": the cause is named with evidence (the test or the engine). The fix has a red-first test or a measured before/after failure rate. After the fix: 0 failures in at least 30 runs under the same load that gave 1 in 15 on `main`.
- [ ] `scripts/fleet-check.mjs` reports whole-report deep equality (timings normalised) beside `diffReports`, and exits 1 when either differs. Its unit tests were seen to fail on planted breaks. It has run once on one fleet site.
- [ ] `/branch-pulse` offers a draft PR at the first pulse after a `lib/` or `bin/` slice when no PR is open. The operator decides each time.
- [ ] `npm run gates` green; CI green on all four legs.

**Non-goals / out of scope:** rotating the Orchard token (the operator's); issue #90; other flaky tests; Phase 4 API work, including the captured-at-construction getter idea.

**Impact surface:** tooling & docs, or engine internals if the flake's cause is in `lib/rebuild.js` or `lib/watcher.js`. A patch bump, or none.

**Expected shape:** between. The fleet-check and `/branch-pulse` items are planned; the flake is emergent until its cause is found.

**Assumptions:**

- The flake rate on `main` is about 1 in 15, and 1 in 29 on the Phase 3 branch (measured 2026-11-29/30, Phase 3 session file, quiet machine, interleaved runs).
- The flake is load-sensitive timing (inferred, 2026-11-16: it passed 4 of 4 alone in WSL).
- The flake has been raised in four logs: 2026-09-26, 11-03, 11-15 and 11-29 (measured: grep of `planning/sessions/`, 2026-11-30).
- The case is at `test/integration/watch.test.js:787` (measured, 2026-11-30).
- `report-compare.mjs` exists only in the Phase 3 session's scratchpad, 2,938 bytes (measured, 2026-11-30); `scripts/fleet-check.mjs` is 684 lines (measured).
- `/branch-pulse` is a single `SKILL.md` (measured).
- CI does not run on a branch push without a PR (inferred from Phase 3: Linux CI first ran when PR #104 opened).

**Delegation convention:** the main session briefs, implements and reviews; sub-agents only for read-only search or a fresh-context review; agents never commit.

**Independent review:** Codex, read-only, when the flake fix lands if it touches `lib/`, and again at `/branch-close`. Not needed if `lib/` is untouched. The operator's choice, 2026-11-30.

**Eyeball:** chosen at the open, per Phase 3's Feedback: the operator reads the new `/branch-pulse` draft-PR step before the close.

**Recurring feedback inherited:** offer `/branch-pulse` after the first slice, not only at the close (2026-11-16, 11-18).

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-11-30 — scope widened to `AIKB/testing.md`.** The flake's cause is the test, not the engine: the rule it broke ("a failed read inside a `waitFor` is not yet") lives in `AIKB/testing.md`, so the finding is recorded there and its Known knowns entry leaves `AIKB/rebuild.md`. `lib/` is untouched, so Codex is not needed for this slice (per the Independent review line).
- **2026-11-30 — scope widened to `.claude/skills/branch-close/SKILL.md` and `CLAUDE.md`.** A draft PR opened at a pulse met two rules that assumed no PR before the close: `/branch-close` refused to run with a PR open, and `CLAUDE.md` said "Never push for a PR without it". The close now takes a pulse's draft over at Step 9 (`gh pr edit`, then `gh pr ready`), and the `CLAUDE.md` bullet allows the draft, with the bytes paid for inside the same bullet so `claudeMdBytes` does not grow.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
