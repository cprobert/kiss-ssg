---
branch: fix/linux-watch-tests
base: main
status: open
opened: 2026-12-07
scope: lib/watcher.js, lib/rebuild.js, lib/asset-copy.js, lib/assets.js, test/**, AIKB/**, CHANGELOG.md, package.json, package-lock.json, .claude-plugin/marketplace.json, plugins/*/.claude-plugin/plugin.json, planning/**
---

# Session — 2026-12-07: The two intermittent Linux watch tests

## Intent (captured at /branch-open)

**Objective:** Find and fix the causes of the two watch tests in `AIKB/rebuild.md`'s Known knowns that fail intermittently on Linux CI. Each failure is reproduced on Linux before it is fixed, so the fix can be shown to be one.

**Success criteria:**

- [ ] **"copies new assets, removes renamed/deleted outputs and preserves unrelated files"** (`test/integration/watch.test.js`): its failure is forced on Linux (WSL Ubuntu, Node 22.23.4), by load, timing or injected event order. The forced failure matches CI's `waitFor: timed out` at the wait after `fs.remove(src/assets)`. The cause is named from evidence, such as the watcher's events and the rebuild's log. The fix makes the forced run pass, in the test or in the engine wherever the cause lies.
- [ ] **"dispatches every kind of edit under the relative folder defaults"**: the same, forced, explained and fixed. If its failure cannot be forced within this branch, the Known knowns entry is rewritten with what was tried and how much, and it is not guessed at.
- [ ] Each fixed entry leaves `AIKB/rebuild.md`'s Known knowns. When the cause is the engine's, the module's AIKB note says what changed.
- [ ] A new or changed test is seen failing first, on Linux where the failure is Linux-only.
- [ ] When `lib/` changes, the fleet is identical, main against the branch, with each `Reached:` line read.
- [ ] Gates before every push; `gh pr checks` read after it.

**Non-goals / out of scope:**

- The other timing-bound process tests (`run-dev`, `pipeline` "really ends the tool"), unless a cause found here is shared.
- `scripts/check-staged-format.mjs`'s bare `process.exit(1)`.
- Phase 5.

**Impact surface:** engine internals or tooling: a test-only fix leaves no version bump; an engine fix in `lib/watcher.js` or `lib/rebuild.js` is a patch.

**Expected shape:** emergent: the causes are unknown, and one test has never been reproduced.

**Assumptions:**

- Measured, 2026-12-06: the asset test failed on Ubuntu (Node floor) at `056a676` with `waitFor: timed out` at `watch.test.js:700`, after `fs.remove(src/assets)`. That wait wants `public/new.txt` and `public/moved.txt` gone.
- Measured, 2026-12-06: the relative-folders test failed on Ubuntu three times (`a500d65`, `dec16e6`, `3e8c4a6`), each in under 400 ms. It did not fail in 30 isolated and 7 full-suite Linux runs, 3 of them on two cores.
- Measured, 2026-12-07: `lib/watcher.js` handles `unlinkDir` for the assets root (lines 242 and 266), so a removed assets folder is meant to reach a rebuild.
- Measured, 2026-12-06: since `e857462`, the gates print a failing test's whole output in CI, so a red leg now shows its assertion.
- Inferred: both failures are races on Linux's inotify event order or timing, not logic faults that would fail every run.

**Delegation convention:** one session investigates and implements. Fresh-context agents review. Agents never commit.

**Independent review:** Codex after the first engine change and at the close, the operator's choice as recommended. If no engine change lands, the close's run alone.

### Amendments

<!-- Where adjacent scope drift is absorbed: if the remit legitimately expands
     mid-branch, append a dated note here and stay on the branch — a new branch is
     the operator's call, never spawned on initiative. Good drift gets recorded;
     it is not silent scope creep. -->

- **2026-12-07, the stop rule, set with the advisor before more forcing.** Read the CI evidence first, then at most two forcing experiments, then put the choice to the operator. Load was dropped as the lever: CI waited the full 10 s, so it was a missing trigger, not slowness.
  - **The CI evidence:** a copy failed at 147 ms with `ENOENT` on `old.txt`, and the trace had no info lines.
  - **Forcing 1, load:** 40 isolated runs, 20 starved, 15 whole-file. Nothing failed.
  - **Forcing 2, injection:** a 150 ms delay in fs-extra's `copyFile` forced CI's `ENOENT` 3 of 3, and kiss recovered every time.
  - **The finding that mattered:** CI's trace had no info lines because an earlier test's `kiss.logger.info = vi.fn()` replaced `tracing.info` for the rest of the file. A forced failure of the whole file showed the same locally.

  Put to the operator: "Harvest from CI (Recommended)". Eight rounds of both Ubuntu legs at `d361139` were all green. Put again: "Close with the trace fix (Recommended)".

  **Neither test's failure was forced in the end,** so neither cause is fixed. Both stay in Known knowns, and their next failure now prints its full trace.

- **2026-12-07, at the close: the advisor's look at the new gotcha.** The guard no longer guarded, because the test before it had been given its own logger. A test that replaces `tracing.info` on purpose now precedes it. With `installTracing()` taken out of `beforeEach`, the guard failed; put back, it passes.

## Pulse log

<!-- Appended by /branch-pulse, one dated line per mid-branch checkpoint:
     criteria status + evidence + the continue/adjust/amend/close decision.
     Append-only — the Intent above stays immutable; criteria are ticked only at close. -->

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
