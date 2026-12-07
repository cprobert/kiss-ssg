---
branch: docs/maintained-libraries
base: main
status: open
opened: 2026-12-07
scope: CLAUDE.md, planning/**
---

# Session — 2026-12-07: Maintained libraries over hand-rolled code

## Intent (captured at /branch-open)

**Objective:** Write down the operator's principle, "we should be using well trodden well maintained libraries rather than hand rolling our own", where it governs work, and replace the roadmap's provisional "10 or fewer runtime dependencies" target, which was Claude's estimate and pulled the other way.

**Success criteria:**

- [ ] `CLAUDE.md` § Design philosophy states the principle, in the operator's terms, with what it means for a new dependency.
- [ ] The roadmap's budget row for runtime dependencies records the operator's decision in place of "10 or fewer", dated, and its decisions table says the target was set by the operator, not left to Claude's estimate.
- [ ] `runtimeDeps` stays gated, so each added dependency is re-recorded in its own commit with the reason (the operator's choice: "Rule + drop the target").
- [ ] Gates before every push.

**Non-goals:** auditing hand-rolled modules against libraries (the operator chose not to, this time); changing any code or dependency.

**Impact surface:** tooling & docs — no version bump.

**Expected shape:** planned.
