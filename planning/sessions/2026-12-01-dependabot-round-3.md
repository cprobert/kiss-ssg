---
branch: chore/dependabot-round-3
base: main
status: open
opened: 2026-12-01
scope: package.json, package-lock.json, CHANGELOG.md, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, planning/**, CLAUDE.md, .claude/skills/**
---

# Session — 2026-12-01: Dependabot round 3 (terser, vitest)

## Intent (captured at /branch-open)

**Objective:** take Dependabot PR #103's bumps (terser 5.51.2 → 5.51.4, a runtime dependency that minifies a site's copied JavaScript; vitest and @vitest/coverage-v8 5.1.0 → 5.1.1, dev only) onto `main` with evidence that no site's output moves, and carry the two unpushed consolidation commits (`4b41898`, `4a17a57`) into the same pull request.

**Success criteria:**

- [ ] `package.json` and `package-lock.json` carry the three bumps, and nothing else moves in the lockfile beyond their own trees
- [ ] `npm run gates` green, and CI green on all four legs (Ubuntu and Windows, the Node floor and 24)
- [ ] fleet: a1k9training (ships JavaScript, minified outside dev) built from `main` and from this branch, identical, or each difference explained
- [ ] a `CHANGELOG.md` entry and the version bump `/branch-close` proposes
- [ ] Dependabot closes #103 once its bumps are on `main`

**Non-goals / out of scope:** publishing (2.19.1 stays unreleased until 2.20, the operator's choice); any other dependency; Phase 4.

**Impact surface:** engine internals — terser runs in every non-dev build that copies JavaScript; nothing in the API changes.

**Expected shape:** planned — two prior rounds set the route.

**Assumptions:**

- terser is used only by `lib/asset-minify.js` (measured: `grep terser lib/*.js`, 2026-12-01).
- #103 is mergeable and its CI passed, but on two legs: it predates Node 24 in CI (measured: `gh pr view 103`, 2026-12-01).
- a1k9training ships one JavaScript file from `src/assets` (measured: `git ls-files`, 2026-12-01).
- The two consolidation commits change only `CLAUDE.md`, one ritual step, `retired.md`, four log stamps and `planning/budgets.json` (measured: `git show --stat`, 2026-12-01).

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-01 — vitest to 5.1.2, not #103's 5.1.1.** vitest and @vitest/coverage-v8 5.1.2 were published on 2026-11-25, after #103; dev-only, a patch apart, so this round takes the newest, as Dependabot would now, and #103 closes as superseded. `@vitest/coverage-v8` 5.1.2 pins `vitest` to exactly 5.1.2, so `npm update` left both at 5.1.0 ("up to date"); `npm install -D vitest@5.1.2 @vitest/coverage-v8@5.1.2` moved the pair and set their ranges to `^5.1.2`. Of every package the lockfile moved, terser alone is not marked `dev` (measured, a script over both lockfiles); `npm audit --omit=dev`: 0 vulnerabilities.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
