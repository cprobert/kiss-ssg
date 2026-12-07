---
branch: docs/maintained-libraries
base: main
status: closed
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

### Amendments

- **2026-12-07, the rule's two qualifications, and the audit (the operator's choices).** Asked whether Claude agreed with the principle, Claude agreed with two qualifications. "Well-maintained" has a test, because every dependency ships to every site, and hand-rolling needs a hard requirement written beside the code. The operator: "Add both". Asked whether the position changes anything on the road to 3.0, Claude named the hand-rolled modules a library could cover, consent's browser runtime first. The operator: "that all seems very sensible". So the roadmap's Phase 5 now opens with a measured audit of them (`ff1a89d`), and the non-goal "auditing hand-rolled modules" became the audit's place in the roadmap, not work on this branch.

## Pulse log

---

# Session Log — 2026-12-07: Maintained libraries over hand-rolled code

**What we shipped:** `219d598`, `1db793e` and `ff1a89d`, docs and plans only.

- The operator's principle in `CLAUDE.md` § Design philosophy, with its two qualifications.
- The roadmap's "10 or fewer runtime dependencies" withdrawn: it was Claude's provisional estimate, never re-set after Phase 3.
- A hand-rolled code audit as Phase 5's first step.

**Supervision:**

- **Who caught it:** the operator, by asking where the dependency rule came from. Claude had presented its own provisional estimate as a plan the operator owned ("Phase 5 is meant to bring that down"), and the roadmap's own text says the targets were never the operator's.
- **Level:** Active supervisor. The operator challenged the premise, asked for Claude's honest view of the new position, and had its qualifications written in.
- **Eyeball:** looked. The operator read the rule as written and answered "Fine".

**Feedback for next time:**

- **Claude — say whose decision a number is when you cite a plan.** "The roadmap's budget" read as the operator's target. It was Claude's provisional estimate, which the roadmap labels as such.
- **Claude — a provisional figure set to be re-set at a milestone needs a reminder at that milestone.** Phase 3's exit never re-set the budget targets. The Phase 5 audit now names the core-lines target as an estimate too.

**Did we achieve the objective?** **Met.**

- [x] The principle is in CLAUDE.md, with its qualifications.
- [x] The roadmap row and a dated amendment record the operator's decision.
- [x] `runtimeDeps` stays gated for direction.
- [x] The gates passed before every push.

Open: the Phase 5 audit itself.
