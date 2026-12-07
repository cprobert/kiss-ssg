---
branch: ccr-1e9fa453-d8wyeg
base: main
status: open
opened: 2026-12-07
scope: planning/**
---

# Session — 2026-12-07: More candidates for the hand-rolled code audit

## Intent (captured at /branch-open)

**Objective:** Add the hand-rolled areas found in today's review to the roadmap's Phase 5 audit table, and record the operator's decision that every candidate, the consent manager included, is investigated before anything is adopted.

**Success criteria:**

- [ ] The roadmap's Phase 5 audit table names command-line argument parsing, the reading of built HTML (`lib/audit.js`, `lib/links.js`), `lib/html-split.js` and `lib/upgrade.js`'s version parsing, each with what was measured and what was not.
- [ ] The roadmap says, dated and as the operator's decision, that no candidate is presumed adopted, consent included.
- [ ] `npm run gates` passes before the push.

**Non-goals / out of scope:** the audit itself; any change to `lib/`, a dependency or `CLAUDE.md`.

**Impact surface:** tooling & docs — a planning document only, no version bump.

**Expected shape:** planned — two edits to one file.

**Assumptions:**

- Measured, 2026-12-07: `lib/dev-server.js` (125 lines) requires `connect`, `serve-static` and `livereload`, and `lib/watcher.js` requires `chokidar`, so neither is a candidate.
- Measured, 2026-12-07: `grep -n "function parse[A-Z][a-zA-Z]*Args\|function parseArgs" lib/*.js` lists seven argument parsers, in `check.js`, `css-audit.js`, `images-sweep.js`, `init.js`, `issue.js`, `speed.js` and `upgrade.js`.
- Measured, 2026-12-07: `grep -ln "htmlparser2\|domino" lib/*.js` lists five modules, and neither `lib/audit.js` nor `lib/links.js` is among them.
- Inferred: how `lib/audit.js` and `lib/links.js` extract what they read, how much of `lib/html-split.js` is parsing, and whether `util.parseArgs` covers what the seven parsers do. None was read.

**Delegation convention:** none: one session.

### Amendments

- **2026-12-07, the branch.** This cloud session may push only to `ccr-1e9fa453-d8wyeg`, which was level with `main`, so `/branch-open` adopted it and proposed no name.

## Pulse log

---

<!-- /branch-close → /session-reflect fills the Reflection below and flips status: closed -->
