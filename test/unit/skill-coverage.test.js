import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { CHECKS } from '../../lib/audit.js'
import { FORBIDDEN_PACKED } from '../../scripts/gates.mjs'

// The agent-facing counterpart of test/aikb.test.js. That file proves the
// shipped docs name every public method and helper; this one proves the
// skills an agent actually follows name the features they should be using.
// A feature can land fully documented in llms.txt and never reach the skill
// that would have used it — which is exactly what happened with {{link}} and
// .feed() before this table existed. Add a row when a public feature lands.
const root = path.resolve(import.meta.dirname, '../..')
const skill = (plugin, name) => `plugins/${plugin}/skills/${name}/SKILL.md`
// Since 2.9.0 a release's upgrade note lives in CHANGELOG.md under
// `### Upgrading`, which `kiss-ssg upgrade` prints to a site moving across
// that release, and kiss-site-migrate holds only the method. A row that used
// to pin a note in the skill pins it here instead. That makes it a record
// rather than a guard: a released entry is not rewritten, so the row says the
// note was carried across and keeps it from being cut, not that a new
// release remembered one (test/unit/changelog.test.js does that).
const CHANGELOG = 'CHANGELOG.md'
const WRITING = 'plugins/kiss-ssg/skills/kiss-writing-for-the-web/SKILL.md'
const BROWSER_PASS = 'plugins/kiss-ssg/skills/kiss-site-review/browser-pass.md'
const REVIEW_PROTOCOL =
  'plugins/kiss-ssg/skills/kiss-site-review/review-protocol.md'
const LEGAL = 'plugins/kiss-ssg/skills/kiss-legal-and-privacy/SKILL.md'
const LEGAL_UK =
  'plugins/kiss-ssg/skills/kiss-legal-and-privacy/references/uk.md'

const COVERAGE = [
  // 2.18.0, the command runs the build: a new site's scripts are the commands
  // themselves, and an older kiss-ssg is recognised by the command it lacks.
  {
    feature:
      "a new site's build and dev scripts are `kiss-ssg build` and `kiss-ssg dev`",
    pattern: /`kiss-ssg build`[^\n]*`kiss-ssg dev`/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature:
      'an `unknown command` answer from `npx kiss-ssg build --help` means the installed kiss-ssg is too old',
    pattern: /npx kiss-ssg build --help[^\n]*unknown command/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  // 2.16.0, partial transforms: the operator asked for the release to be
  // promoted, to new sites through the skills that build them and to
  // existing ones through the upgrade routine.
  {
    feature:
      'a .md partial is a template first, so {{link}} and partial calls work in it',
    pattern: /`\.md` partial[^\n]*compiled as a template/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
    ],
  },
  {
    feature:
      'content with a shape of its own gets a file type of its own, through config.transforms',
    pattern: /config\.transforms/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
    ],
  },
  {
    feature:
      'example 15 is the exemplar for a site teaching kiss its own file types',
    pattern: /examples\/15-partial-transforms/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature:
      'an "Upgrading: worth adopting" note is offered after the upgrade, as its own change',
    pattern: /Upgrading: worth adopting[\s\S]*after the upgrade commit/,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  // The feedback loop (planning/plans/2026-11-08-feedback-loop.md): four
  // a1k9training reflections said "file it against kiss-ssg" and none did,
  // because no step at the close drafted it and no tool existed.
  {
    feature:
      'a kiss item at the close is drafted as an issue and put to the user',
    pattern: /npx kiss-ssg issue (bug|feature)[\s\S]*filed: <URL>/,
    skills: [skill('kiss-memory', 'kiss-branch-close')],
  },
  {
    feature: 'the read-back says which filed issues have shipped',
    pattern: /npx kiss-ssg issue --filed/,
    skills: [skill('kiss-memory', 'kiss-branch-open')],
  },
  {
    feature: 'consolidation carries a filed: line into site.md',
    pattern: /`filed: <URL>` line is carried/,
    skills: [skill('kiss-memory', 'kiss-memory-consolidate')],
  },
  // 2.13.0: `ids: 'path'` gives every page an id from where it is served, for
  // a site whose pages share views (diploma-msc: 123 of 686 had none), and a
  // controller's id built from a slug has to use the slug kiss writes.
  {
    feature: "ids: 'path' — a page's default id is where it is served",
    pattern: /`ids: 'path'`[\s\S]*`c\/acute`/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
    ],
  },
  // 2.13.0: a video embed reads as a video with a self-hosted still, and the
  // provider's thumbnail URL is the request the box exists to prevent.
  {
    feature: '{{embed}} poster= is a still from src/, never the provider URL',
    pattern: /poster="img\/[\s\S]*\{\{image\}\}/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature:
      '{{embed}} wording (load=/notice=/open=, embeds.text) and autoplay on Load',
    pattern: /`autoplay=false`[\s\S]*`load=`[\s\S]*`embeds: \{ text \}`/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // Move 4 (2026-12-05): a page's `schema` fails a record that does not
  // match, so the skill that adds a record to a fan-out has to say the
  // record is what gets fixed.
  {
    feature: 'a new record must match its registration’s schema',
    pattern: /`schema`[^\n]*`schema: <file>: <field>[^\n]*never the `schema`/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  {
    feature: 'an id built from a slug uses utils.toSlug (id-slug-mismatch)',
    pattern: /utils\.toSlug\(slug\)[\s\S]*id-slug-mismatch/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  // 2.8.6: a Disallow: / under a training-only token no longer counts as the
  // site leaving search, so the skill that answers "stop AI scraping us" has
  // to tell the training tokens from the search crawlers, and a sitemap's
  // lastmod comes from the page's own date, which the skill must keep honest.
  {
    feature:
      'AI crawlers: training tokens are not search crawlers, blocked with .robots({ agents })',
    pattern:
      /`GPTBot`[\s\S]*`ClaudeBot`[\s\S]*`OAI-SearchBot`[\s\S]*`Claude-SearchBot`[\s\S]*\.robots\(\{ agents/,
    skills: [skill('kiss-ssg', 'kiss-seo')],
  },
  {
    feature:
      'a page date moves only with its content: updated / date / lastmod',
    pattern: /`<lastmod>`[^\n]*`updated`[^\n]*never the build time/,
    skills: [skill('kiss-ssg', 'kiss-seo')],
  },
  // 2026-11-01, the operator: the fleet's other sites are in an unknown
  // state, so the skill is one tick-box list of the research's key findings,
  // built to and reviewed against, every box reported.
  {
    feature:
      'kiss-seo checklist: robots allow-all, lastmod, doorways, nothing for AI, structured data types, the off-site hand-over',
    pattern:
      /report every box[\s\S]*## Checklist[\s\S]*- \[ \] `robots\.txt` allows every crawler[\s\S]*- \[ \][^\n]*<lastmod>[\s\S]*- \[ \] No page per town[\s\S]*add nothing "for AI"[\s\S]*- \[ \] No `FAQPage`[\s\S]*- \[ \] It names the owner's off-site work/,
    skills: [skill('kiss-ssg', 'kiss-seo')],
  },
  // Learning packages: a page added to a course's lesson joins its package by
  // naming it, needs an id (the LMS keeps learners' records by it), and in a
  // SCORM package does not link to its fellow members. The skill that adds a
  // page is where an agent meets that.
  {
    feature: 'a page in a learning package: package, a stable id, scormBridge',
    pattern: /`package`[\s\S]*`id`[\s\S]*scormBridge/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  // 2.8.0: under an LMS page still loading, `resumed` is null until the
  // bridge decides, so a page that restores a place does it in ready().
  {
    feature: 'a page that restores a place waits on kissScorm.ready()',
    pattern: /`resumed`[\s\S]*kissScorm\.ready\(/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  // 2026-10-26: a SCORM lesson page reports its own completion (the bridge's
  // default since then), and example 13's quiz is the pattern for questions in
  // one. An agent adding a lesson page with questions should start from it.
  {
    feature: 'a SCORM lesson page: status(completed), and the quiz pattern',
    pattern: /status\('completed'\)[\s\S]*quiz-script\.hbs/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  // 2.7.5: every HTML page gets a Markdown copy converted from its <main>, so
  // a layout without one ships its chrome into every copy and nothing reports
  // it. The skills that write or inherit a layout have to say so.
  {
    feature: 'Markdown copies are converted from <main> — wrap the content',
    pattern: /Markdown copy[\s\S]*<main>/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-import'),
      skill('kiss-ssg', 'kiss-site-review'),
    ],
  },
  {
    feature: 'the 2.7.5 upgrade note: .md copies, and llms.txt links them',
    pattern:
      /2\.7\.5[\s\S]*`llms\.txt` now links the copies[\s\S]*markdownCopies: false/,
    skills: [CHANGELOG],
  },
  // The 2026-09-27 clean-room agent: router.js uses import and top-level
  // await, and `npm init -y` writes "type": "commonjs", so a literal follower's
  // build script did not run until it guessed.
  {
    feature:
      'the build script needs an ES-module package, and check/aikb scripts',
    pattern: /^(?=[\s\S]*"type": "module")(?=[\s\S]*`check` and `aikb`)/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'kiss-ssg init — a starter to grow, not a site to preserve',
    pattern: /Started by `npx kiss-ssg init`[\s\S]*grow/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'current output collision lifecycle',
    pattern:
      /active producers[\s\S]*resolved collision disappears[\s\S]*configured build-folder spelling/,
    skills: [skill('kiss-ssg', 'kiss-build-check')],
  },
  {
    feature: 'advisory structured output collisions',
    pattern:
      /outputs\.collisions[\s\S]*advisory[\s\S]*do not change the exit code/,
    skills: [skill('kiss-ssg', 'kiss-build-check')],
  },
  {
    feature: 'output collision ownership',
    pattern: /output collision warning[\s\S]*last successful writer/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'watcher reconciliation and intentional empty saves',
    pattern: /asset additions and deletions[\s\S]*intentionally empty saves/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'folder safety — dedicated source and no cleanup-policy bypass',
    pattern: /dedicated[\s\S]*cleanBuild: false/,
    skills: [skill('kiss-ssg', 'kiss-site-new'), CHANGELOG],
  },
  // Found on six of six sites during the 2.5.0 fleet upgrade: after a `file:`
  // link is repinned to a range, a plain `npm install` keeps the link. Since
  // 2.9.0 `kiss-ssg upgrade` installs in a way that replaces it and fails
  // with this line when one survives; the skill has to tell an agent that
  // line is the fix to run, not noise to work past.
  {
    feature:
      'upgrade: a file: link that survives the install is the command failing, not noise',
    pattern: /FAILED: node_modules\/kiss-ssg is still a link/,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  // The 2026-11-01 arms: "commit … as one upgrade" in step 5 sent one agent
  // to `git commit` unasked (a deny list stopped it); another read the same
  // words and asked first. Keeping the upgrade apart is the rule; committing
  // is the owner's call.
  {
    feature:
      'upgrade: one commit of its own when asked, never committed unasked',
    pattern: /never commit unasked/i,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  // 2.9.0: the command is the upgrade. Run by version (the site's own older
  // bin has none), read with --plan first, and told --from where it cannot
  // tell: a fleet site junctioned to a working tree, or one npm update moved.
  {
    feature:
      'kiss-ssg upgrade: by version, --plan first, --from when it cannot tell',
    pattern:
      /^(?=[\s\S]*npx kiss-ssg@latest upgrade --plan\n)(?=[\s\S]*--plan --from)(?=[\s\S]*unknown command)/,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  // 2.5.1: a page can name another URL as its canonical. The page-add skill is
  // where an agent adding a mirrored page would otherwise hand-roll a helper.
  {
    feature: 'a page can name another URL as its canonical',
    pattern: /canonical: 'https:\/\//,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  // 2.5 fails builds that used to pass, in three places. Each break has to be
  // findable in the upgrade note by the error text the author is actually
  // looking at — not by a description of it. The note `kiss-ssg upgrade`
  // prints is the one a consuming agent reads when a site breaks on upgrade.
  {
    feature: 'upgrade: a missing {{asset}} path now fails the build',
    pattern: /is not in the build/,
    skills: [CHANGELOG],
  },
  {
    feature: 'upgrade: a Sass compile error now fails the build',
    pattern: /<sass:/,
    skills: [CHANGELOG],
  },
  {
    feature: 'upgrade: a _-prefixed Sass file is no longer compiled standalone',
    pattern: /do not compile standalone/,
    skills: [CHANGELOG],
  },
  {
    feature: 'upgrade: run `kiss-ssg check` before changing anything',
    pattern: /kiss-ssg check .*--summary/,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  {
    feature: '{{link — link between pages by identity',
    pattern: /\{\{link\b/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-build-check'),
      skill('kiss-memory', 'kiss-site-brief'),
    ],
  },
  {
    feature: 'links: { canonical: true } — the pretty form on every link',
    pattern: /canonical: true/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    feature: 'aliases → _redirects',
    pattern: /\baliases\b/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-migrate'),
      skill('kiss-ssg', 'kiss-build-check'),
    ],
  },
  {
    feature:
      'links: { trailingSlash } — the host decides the directory-index URL',
    pattern: /trailingSlash/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    feature: 'redirects: { format } — no default host, and it takes a list',
    pattern: /redirects: \{ format/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    feature: '.robots() — robots.txt, and the Sitemap: line',
    pattern: /\.robots\(/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: '.feed()',
    pattern: /\.feed\(/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'the broken-link finding',
    pattern: /broken link:/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-migrate'),
      skill('kiss-ssg', 'kiss-build-check'),
      skill('kiss-memory', 'kiss-site-brief'),
      skill('kiss-memory', 'kiss-branch-close'),
    ],
  },
  {
    feature: 'links.hostServed',
    pattern: /hostServed/,
    skills: [skill('kiss-ssg', 'kiss-build-check')],
  },
  {
    feature: 'the rename findings',
    pattern: /moved without redirect:|removed without redirect:/,
    skills: [
      skill('kiss-ssg', 'kiss-build-check'),
      skill('kiss-memory', 'kiss-site-brief'),
      skill('kiss-memory', 'kiss-branch-close'),
    ],
  },
  {
    feature: 'the note findings',
    pattern: /note missing:/,
    skills: [
      skill('kiss-ssg', 'kiss-build-check'),
      skill('kiss-memory', 'kiss-branch-close'),
      skill('kiss-memory', 'kiss-memory-consolidate'),
    ],
  },
  {
    // 2026-11-04 (the operator): closing a site's branch opens its pull
    // request, against the base the session names, rather than only when asked.
    feature: 'the close opens the pull request against the base',
    pattern: /gh pr create --base <base>/,
    skills: [skill('kiss-memory', 'kiss-branch-close')],
  },
  {
    feature: 'the record command',
    pattern: /kiss-ssg aikb/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-memory', 'kiss-site-brief'),
      skill('kiss-memory', 'kiss-branch-open'),
      skill('kiss-memory', 'kiss-branch-close'),
    ],
  },
  {
    // The convention itself, not just the filename: a skill that says
    // `router.js` without saying when a site earns `helpers/` teaches the
    // folder and not the rule, which is how a four-page site ends up with an
    // index.js composing two registrars over one helper.
    feature: 'the router convention (router.js, and the extraction thresholds)',
    pattern: /router\.js/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    feature: 'the tiers that decide when to extract helpers/ and config/',
    pattern: /The build script/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    // Added after `folders.helpers` shipped and both skills kept telling an
    // agent to put helpers under `src/` — the shape kiss now warns about. The
    // row above matches `/router\.js/`, which stayed true while the prose
    // around it went wrong, so presence of the filename was never enough: a
    // skill has to name the config key to have said anything about it.
    feature:
      'folders.helpers — where helpers live, and that kiss registers them',
    pattern: /folders\.helpers/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-migrate'),
    ],
  },
  {
    // `kiss-site-migrate` is the upgrade skill for every version boundary,
    // not only v1 -> v2, and the only thing that makes a point upgrade
    // legible is the CHANGELOG between the depended-on version and the
    // installed one. A skill that skips it can only find the breakages it
    // was written knowing about.
    feature: 'the CHANGELOG as the list of what an upgrade changed',
    pattern: /CHANGELOG\.md/,
    skills: [skill('kiss-ssg', 'kiss-site-migrate')],
  },
  // The launch-readiness audit. The review skill is where an agent turns a
  // finding into a fix, so it has to name every check id — built from CHECKS,
  // so a check added to lib/audit.js fails here until the skill says what to
  // do about it — plus the ignore list. The report-before-fixing rule moved to
  // the shared review protocol on 2026-10-30 (its row is below).
  {
    feature: 'the launch-readiness audit: every check id, audit.ignore',
    pattern: new RegExp(
      [...CHECKS.map((id) => `\`${id}\``), 'audit\\.ignore']
        .map((needle) => `(?=[\\s\\S]*${needle})`)
        .join(''),
    ),
    skills: [skill('kiss-ssg', 'kiss-site-review')],
  },
  // 2026-09-27: example 11 served from the repo root by VS Code Live Server
  // showed ten false 404s; served from its build folder, none.
  {
    feature: 'the judgement pass serves the build folder as the site root',
    pattern: /build folder as the site root[\s\S]*Live Server/,
    skills: [BROWSER_PASS],
  },
  // 2026-09-30: an operator rule, not an audit check — so the skill is the only
  // place it lives, and this row is what keeps it there.
  {
    feature: 'external links open in a new tab, with noopener and a cue',
    pattern:
      /target="_blank"[\s\S]*noopener noreferrer[\s\S]*opens in a new tab/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2026-10-12, the taste-skill trial on the docs site and Pro Plumbing: the
  // checks that held up on both, measured rather than argued from taste, and
  // the rule that stopped twelve of the trialled skill's findings from undoing
  // decisions the sites had already recorded. No audit check covers any of
  // them, so this row is what keeps them in the skill.
  // 2026-10-30: the craft pass moved into the domain skills that own each
  // check; the needles are the same, split by owner.
  {
    feature:
      'the accessibility checks: 3:1 edges, said changes, reduced motion, sticky bars',
    pattern:
      /^(?=[\s\S]*3:1)(?=[\s\S]*aria-live)(?=[\s\S]*prefers-reduced-motion)(?=[\s\S]*scroll-padding-top)/,
    skills: [skill('kiss-ssg', 'kiss-accessibility')],
  },
  {
    feature: 'the design checks: weights that render, balanced headings',
    pattern: /^(?=[\s\S]*`font-weight`)(?=[\s\S]*text-wrap: balance)/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  // 2026-11-08, #78's reporter: a poster restyle repeated 'Play video' in CSS,
  // which a load= change would silently contradict.
  {
    feature:
      'a restyled embed button reads its words from data-kiss-embed-label',
    pattern: /attr\(data-kiss-embed-label\)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature: 'the front-end checks: 100dvh is for an app shell',
    pattern: /100dvh/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature: "the personal-details line is the writing skill's",
    pattern: /personal details/,
    skills: [skill('kiss-ssg', 'kiss-writing-for-the-web')],
  },
  // 2026-11-02, a1k9training: kiss-site-review found one legal issue and a
  // separate compliance check found seventeen more
  // (planning/reviews/2026-11-02-a1k9-legal-feedback.md). The legal rules now
  // live once, in kiss-legal-and-privacy; the three task skills open it, and
  // the skills that keep a trigger sentence link it for what to do.
  {
    feature: 'the task skills open kiss-legal-and-privacy through its SKILL.md',
    pattern: /\]\(\.\.\/kiss-legal-and-privacy\/SKILL\.md\)/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-review'),
      skill('kiss-ssg', 'kiss-page-add'),
    ],
  },
  {
    feature:
      'the trigger sentences link kiss-legal-and-privacy for what the notice says',
    pattern: /\]\(\.\.\/kiss-legal-and-privacy\/SKILL\.md\)/,
    skills: [
      WRITING,
      skill('kiss-ssg', 'kiss-seo'),
      skill('kiss-ssg', 'kiss-front-end'),
    ],
  },
  {
    feature:
      'the legal skill: jurisdiction first, thirdParty and its blind spot, the three checks, storage measured in a browser, four lanes, not legal advice',
    pattern:
      /^(?=[\s\S]*Ask the jurisdiction first)(?=[\s\S]*`thirdParty`)(?=[\s\S]*An empty `thirdParty` proves nothing)(?=[\s\S]*`privacy-link-missing`)(?=[\s\S]*`checkbox-prechecked`)(?=[\s\S]*`placeholder-left`)(?=[\s\S]*\]\(\.\.\/kiss-site-review\/browser-pass\.md\))(?=[\s\S]*<mark>\[to confirm: …\]<\/mark>)(?=[\s\S]*four lanes)(?=[\s\S]*not legal advice)/,
    skills: [LEGAL],
  },
  {
    feature:
      'a click-to-load {{embed}} for video and maps: youtube-nocookie.com is not storage-free',
    pattern: /\{\{embed [\s\S]*youtube-nocookie\.com[\s\S]*localStorage/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2.11.0, the consent manager (planning/plans/2026-11-02-consent-manager.md
  // §10): a site with analytics, an ads tag or an embed declares its services
  // in config.consent and gates them, so the skills that build one, decide
  // the legal side of one and write its embeds all say so.
  {
    feature: 'config.consent: a site with third parties declares them',
    pattern: /config\.consent/,
    skills: [
      LEGAL,
      skill('kiss-ssg', 'kiss-front-end'),
      skill('kiss-ssg', 'kiss-site-new'),
    ],
  },
  {
    feature:
      'a video or map on a consent site is {{embed}}; site code waits with kissConsent.when',
    pattern: /^(?=[\s\S]*\{\{embed )(?=[\s\S]*kissConsent\.when)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2.12.0: the 2026-11-04 clean room hand-built a facade on a site with no
  // banner, because the embed helper existed only under config.consent.
  // {{embed}} works on any site, so each skill that puts a video on a page
  // names it, Instagram among the presets.
  {
    feature:
      '{{embed}} on any site, with no config.consent and no banner, Instagram included',
    pattern:
      /^(?=[\s\S]*\{\{embed "youtube")(?=[\s\S]*no `config\.consent`)(?=[\s\S]*`instagram`)/,
    skills: [
      skill('kiss-ssg', 'kiss-front-end'),
      skill('kiss-ssg', 'kiss-site-new'),
    ],
  },
  {
    feature:
      'kiss-front-end is found by "add a video" and "embed a map" (its description)',
    pattern: /^description:[^\n]*"add a video"[^\n]*"embed a map"/m,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature:
      'a page that adds a video sends the agent to kiss-front-end for it',
    pattern: /kiss-front-end[^\n]*any video, map or post it embeds/,
    skills: [skill('kiss-ssg', 'kiss-page-add')],
  },
  {
    feature:
      'the layout of a consent site: consentHead, consentBanner, consentSettings, the cookies page',
    pattern:
      /\{\{consentHead\}\}[\s\S]*\{\{consentBanner\}\}[\s\S]*\{\{consentSettings\}\}[\s\S]*\{\{consentTable\}\}/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature:
      'the visitor’s consent history: {{consentRecord}} on the privacy page, linked from the dialog by ui.history',
    pattern: /^(?=[\s\S]*\{\{consentRecord\}\})(?=[\s\S]*`ui\.history`)/,
    skills: [skill('kiss-ssg', 'kiss-legal-and-privacy')],
  },
  {
    feature:
      'the legal skill: the eight consent ids, report.consent, embed as the fix, records via endpoint and aikb before deploy, a certified CMP for AdSense, 182 days',
    pattern: new RegExp(
      [
        ...CHECKS.filter((id) => id.startsWith('consent-')).map(
          (id) => `\`${id}\``,
        ),
        '`report\\.consent`',
        '\\{\\{embed\\}\\}',
        '`endpoint`',
        'kiss-ssg aikb[^\\n]*\\*\\*before\\*\\*',
        'Google-certified CMP',
        '182 days',
      ]
        .map((needle) => `(?=[\\s\\S]*${needle})`)
        .join(''),
    ),
    skills: [LEGAL],
  },
  {
    feature:
      "the UK reference: the regulator's six months, and Google's records and certified-CMP terms",
    pattern:
      /^(?=[\s\S]*six months)(?=[\s\S]*182 days)(?=[\s\S]*the date and time)(?=[\s\S]*Google-certified)/,
    skills: [LEGAL_UK],
  },
  {
    feature:
      'the protocol: legal P1 examples, every audit check that is a WCAG failure or a legal duty at P1 (2026-11-05 clean room: missing alt was ranked P2), the accepted-risk record',
    pattern:
      /^(?=[\s\S]*storage before consent)(?=[\s\S]*are P1 by the rule above: `img-alt-missing`, `viewport-zoom-lock`, `privacy-link-missing`, `checkbox-prechecked`, `placeholder-left` and every `consent-\*`)(?=[\s\S]*## Accepted risks)/,
    skills: [REVIEW_PROTOCOL],
  },
  // 2026-10-20, the six-repo design-skill evaluation: the lessons taken in, not
  // the skills. The review runs as two passes, and each new craft check is one
  // that was measured in Chromium before its wording shipped
  // (planning/plans/2026-10-20-craft-learnings.md § Critique and answers).
  // 2026-10-21 clean room: an unindented paragraph inside check 10 ended the
  // list, and prettier folded checks 11–20 into one 5,800-character line, so an
  // agent could not find them by number. Every gate passed it. Each check
  // starting its own line is what this row holds.
  {
    feature: 'the ten accessibility checks are each their own list item',
    pattern: new RegExp(
      `^${Array.from({ length: 10 }, (_, i) => `(?=[\\s\\S]*^${i + 1}\\. \\*\\*)`).join('')}`,
      'm',
    ),
    skills: [skill('kiss-ssg', 'kiss-accessibility')],
  },
  {
    // Each check is matched by its number and its own opening words: the
    // file's other numbered lists (the interactivity ladder, the design
    // lift's steps) would satisfy a bare `1. **` to `5. **` on their own.
    feature: 'the five front-end checks are each their own list item',
    pattern:
      /^(?=[\s\S]*^1\. \*\*`100vh`)(?=[\s\S]*^2\. \*\*Transitions name)(?=[\s\S]*^3\. \*\*A hover that changes the box)(?=[\s\S]*^4\. \*\*Nothing is `width: 100vw`)(?=[\s\S]*^5\. \*\*A list fed by a model)/m,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature: 'the five design checks are each their own list item',
    pattern:
      /^(?=[\s\S]*^1\. \*\*Every weight)(?=[\s\S]*^2\. \*\*A colour that means)(?=[\s\S]*^3\. \*\*Every link and control acknowledges)(?=[\s\S]*^4\. \*\*No heading or paragraph)(?=[\s\S]*^5\. \*\*Running text stops)/m,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  // 2026-10-21, the Pro Plumbing pilot: its sticky bar is a call bar at the
  // bottom of the phone screen, forward Tab hid two controls under it, and the
  // top-header-only wording would have passed the site.
  {
    feature:
      'a sticky bar at the bottom hides forward Tab: scroll-padding-bottom',
    pattern: /^(?=[\s\S]*`scroll-padding-bottom`)(?=[\s\S]*bottom bar)/,
    skills: [skill('kiss-ssg', 'kiss-accessibility')],
  },
  // 2026-10-31, code review round 9: every nav asked isActive twice per link
  // to tell the section's mark from aria-current="page"; `{{@current}}` is the
  // exact page, so one call answers both. The two skills that teach the nav.
  {
    feature:
      'one isActive call per nav link: {{active}} marks the section, {{@current}} carries aria-current',
    pattern: /^(?=[\s\S]*`\{\{@current\}\}`)(?=[\s\S]*aria-current="page")/,
    skills: [
      skill('kiss-ssg', 'kiss-accessibility'),
      skill('kiss-ssg', 'kiss-information-architecture'),
    ],
  },
  {
    feature: 'the review runs the domain reviews, then offers the design lift',
    pattern:
      /^(?=[\s\S]*### 2\. Ask which reviews to run, then run each one's review mode)(?=[\s\S]*### 5\. The design lift)/,
    skills: [skill('kiss-ssg', 'kiss-site-review')],
  },
  {
    feature:
      'the 2026-10-20 accessibility checks: focus, targets, skip link, current page, no-JS, 200%',
    pattern:
      /^(?=[\s\S]*`:focus-visible`)(?=[\s\S]*Shift\+Tab)(?=[\s\S]*2\.5\.8)(?=[\s\S]*Skip to content)(?=[\s\S]*aria-current="page")(?=[\s\S]*JavaScript off)(?=[\s\S]*200%)/,
    skills: [skill('kiss-ssg', 'kiss-accessibility')],
  },
  {
    feature:
      'the 2026-10-20 front-end checks: transitions, touch hover, 100vw, 0 and 1',
    pattern:
      /^(?=[\s\S]*`transition: all`)(?=[\s\S]*\(hover: hover\))(?=[\s\S]*`100vw`)(?=[\s\S]*--hide-scrollbars)(?=[\s\S]*at 0 and at 1)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature: 'the 2026-10-20 design check: line length',
    pattern: /characters a line/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature: 'a hero is 100svh; 100dvh is for an app shell',
    pattern: /`100svh`[\s\S]*app shell/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2026-10-30: the reporting rules moved out of kiss-site-review into one
  // shared file, so a domain skill run on its own reports the same way
  // (planning/plans/2026-10-30-domain-skills.md, rule 10). The review links it.
  {
    feature:
      'the review protocol: report first, a P0–P3 priority, one row per cause, recorded decisions and the ask exception',
    pattern:
      /^(?=[\s\S]*Report first)(?=[\s\S]*\| Priority \|)(?=[\s\S]*\*\*P0:\*\*)(?=[\s\S]*\*\*P3:\*\*)(?=[\s\S]*One row per cause)(?=[\s\S]*look for the decision)(?=[\s\S]*\*\*ask\*\*)/,
    skills: [REVIEW_PROTOCOL],
  },
  {
    feature: 'the review reports to the shared protocol',
    pattern: /\]\(\.\/review-protocol\.md\)/,
    skills: [skill('kiss-ssg', 'kiss-site-review')],
  },
  {
    feature:
      'the design lift: decisions, a read, preserve mode, proposals in a scratch copy, the protected contract',
    pattern:
      /^(?=[\s\S]*design read)(?=[\s\S]*one step bolder)(?=[\s\S]*[Pp]reserve, improve, remove)(?=[\s\S]*scratch copy)(?=[\s\S]*protected contract)(?=[\s\S]*gets `aliases`)(?=[\s\S]*do not attempt the lift)/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature: 'the accessibility build floors, pointing at its review checks',
    pattern:
      /^(?=[\s\S]*skip link)(?=[\s\S]*`:focus-visible`)(?=[\s\S]*aria-current)(?=[\s\S]*`user-scalable=no`)(?=[\s\S]*16px)(?=[\s\S]*`autocomplete`)(?=[\s\S]*`tabindex`)(?=[\s\S]*review check)/,
    skills: [skill('kiss-ssg', 'kiss-accessibility')],
  },
  {
    feature: 'the front-end build floors, pointing at its review checks',
    pattern:
      /^(?=[\s\S]*`100svh`)(?=[\s\S]*\(hover: hover\))(?=[\s\S]*empty state)(?=[\s\S]*review check)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2026-10-30: the task skills are thin handlers; each names every domain
  // skill it hands the expertise to.
  {
    feature: 'the task skills hand each domain to its skill',
    pattern:
      /^(?=[\s\S]*`kiss-writing-for-the-web`)(?=[\s\S]*`kiss-accessibility`)(?=[\s\S]*`kiss-front-end`)(?=[\s\S]*`kiss-seo`)(?=[\s\S]*`kiss-design`)(?=[\s\S]*`kiss-information-architecture`)/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-site-review'),
    ],
  },
  // 2026-10-31: a page added to a site, and an import that replaces published
  // pages, take their place in the site's structure from the IA skill.
  {
    feature: 'a new page and a replacing import call the IA domain skill',
    pattern: /`kiss-information-architecture`/,
    skills: [
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-import'),
    ],
  },
  {
    feature: 'the 2.8.0 upgrade note: three audit checks, advisory',
    pattern:
      /### Upgrading: three more audit checks[\s\S]*`viewport-zoom-lock`[\s\S]*`href-hash`[\s\S]*`fragment-missing`/,
    skills: [CHANGELOG],
  },
  // 2026-10-12, from the same trial: the floors a new site keeps whatever
  // look frontend-design chooses. The first exists because frontend-design
  // tells an agent to "come up with copy and placeholder content", and the
  // trialled skills prescribe invented data ("organic, messy data",
  // "+1 (312) 847-1928"): on a real business's site that is a false claim.
  // 2026-10-30: the rule against invented facts moved to
  // kiss-writing-for-the-web, which owns it; kiss-site-new keeps a one-line
  // floor and calls the skill for the words.
  {
    feature:
      'whatever the look: the no-invention floor and the writing skill, labelled fields, sized images',
    pattern:
      /^(?=[\s\S]*Never invent a fact)(?=[\s\S]*`kiss-writing-for-the-web`)(?=[\s\S]*placeholder)(?=[\s\S]*<label>)(?=[\s\S]*`width` and `height`)(?=[\s\S]*loading="lazy")/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature:
      'a fan-out section gets no placeholder item: it would publish a URL',
    pattern: /no placeholder item[\s\S]*sitemap/,
    skills: [WRITING],
  },
  {
    feature: 'the task skills call the writing skill for the words',
    pattern: /`kiss-writing-for-the-web`/,
    skills: [
      skill('kiss-ssg', 'kiss-site-review'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-import'),
    ],
  },
  {
    feature:
      'the writing skill reviews demo copy and the personal-details line, to the shared protocol',
    pattern:
      /^(?=[\s\S]*Placeholder, demo and scaffold copy)(?=[\s\S]*personal details)(?=[\s\S]*\]\(\.\.\/kiss-site-review\/review-protocol\.md\))/,
    skills: [skill('kiss-ssg', 'kiss-writing-for-the-web')],
  },
  // 2026-10-12 bake-off: the same brief built three ways. kiss-site-new alone
  // produced frontend-design's own list of AI defaults (cream, serif,
  // terracotta, dotted caps labels, identical cards); with frontend-design,
  // both builds looked designed. So the skill says so when it is missing.
  // Both frontend-design builds then made up example menu items and sample
  // news, and every build hit step 6's skill-only instruction and the init
  // marker left in a grown site.
  {
    feature: 'no frontend-design: say so, and point at the install lines',
    pattern:
      /^(?=[\s\S]*When it is not installed, say so before you set the look)(?=[\s\S]*Optional: Anthropic's `frontend-design` skill for the look)/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature: 'never invent: empty marked slots, never example items',
    pattern:
      /^(?=[\s\S]*never example items)(?=[\s\S]*visible on the page)(?=[\s\S]*read off the domain)/,
    skills: [skill('kiss-ssg', 'kiss-writing-for-the-web')],
  },
  {
    feature: 'step 6 has a command fallback, and the init marker goes',
    pattern:
      /^(?=[\s\S]*npx kiss-ssg check <site-script> --summary)(?=[\s\S]*delete that first line)/,
    skills: [skill('kiss-ssg', 'kiss-site-new')],
  },
  {
    feature: 'the audit is advisory and hands off to kiss-site-review',
    pattern: /`audit`[\s\S]*advisory[\s\S]*kiss-site-review/,
    skills: [skill('kiss-ssg', 'kiss-build-check')],
  },
  // A minor reaches every ^2 site unasked, and this one adds lines to every
  // build log and a key to every record. In the changelog the ignore list is
  // the config block (`ignore: [`) and an unknown id "throws when the site
  // starts", the same facts the skill stated as `audit: { ignore` and
  // "throws at construction".
  {
    feature:
      'upgrade: the launch-readiness audit — log lines, report key, ignore',
    pattern:
      /^(?=[\s\S]*launch-readiness audit)(?=[\s\S]*`Audit: )(?=[\s\S]*last-build\.json)(?=[\s\S]*ignore: \[)(?=[\s\S]*audit: false)(?=[\s\S]*throws when the site\s+starts)/,
    skills: [CHANGELOG],
  },
  // Operator decision 2026-09-27, found by the audit: the default title was
  // "Index" on every page that set none. A site that relied on it sees every
  // such page's <title> change on upgrade, and has to be told why.
  {
    feature: 'upgrade: the default page title is the page’s own slug',
    pattern: /default title `Index`[\s\S]*own slug/,
    skills: [CHANGELOG],
  },
  // Operator decision 2026-09-27: Anthropic's frontend-design skill is an
  // optional companion. It sets the look; kiss keeps the structure — and never
  // a single-file page, which is the shape that skill reaches for on its own.
  {
    feature:
      'frontend-design sets the visual direction, kiss keeps the structure',
    pattern:
      /^(?=[\s\S]*`frontend-design`)(?=[\s\S]*visual direction)(?=[\s\S]*structure)(?=[\s\S]*single-file page)/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  // Operator decision 2026-10-13: Anthropic's webapp-testing skill is an
  // optional companion too, recommended against a trial that measured no gain
  // for reviewing (both arms found all four planted defects; the arm with it
  // installed never invoked it) because the case for it is building. Three of
  // its defaults are wrong for a kiss site, all measured: its static-HTML
  // route and example use file://, which breaks root-relative links; its
  // with_server.py left `npm run dev` listening on Windows after "Server 1
  // stopped", twice; and its examples assume a port kiss does not use.
  {
    feature:
      'webapp-testing for the browser pass: HTTP not file://, own server, own port',
    pattern:
      /^(?=[\s\S]*`webapp-testing`)(?=[\s\S]*Not `file:\/\/`)(?=[\s\S]*Not `with_server\.py` on Windows)(?=[\s\S]*Not port 3001 by assumption)(?=[\s\S]*pip install playwright)/,
    skills: [BROWSER_PASS],
  },
  {
    feature:
      'webapp-testing for a look at what was built, served over HTTP not file://',
    pattern:
      /`webapp-testing`[\s\S]*over HTTP[\s\S]*not from `file:\/\/`|`webapp-testing`[\s\S]*over HTTP[\s\S]*Never use `file:\/\/`/,
    // kiss-site-new links the shared browser pass instead (2026-10-30), and
    // plugin-manifests.test.js checks that link resolves.
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature: "the site map's Id column as the link targets",
    pattern: /\bId\b.*column|`Id`|\*\*Id\*\*/,
    skills: [
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-memory', 'kiss-site-brief'),
    ],
  },
  // The splitter, and the things about a conversion an agent gets wrong by
  // reaching for the obvious instead of the documented behaviour.
  {
    feature:
      'splitDocument does the mechanical half; the stylesheet stays whole, inline',
    pattern: /splitDocument[\s\S]*stays whole, inline/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'lifting inline assets is an improvement, not the conversion (cascade, url(), timing)',
    pattern: /Lifting them into files is an \*\*improvement\*\*/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'the import starts from a link (an artifact or share), and a fetched loader shell is not the page',
    pattern: /Most often you are given a link[\s\S]*loader/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature: 'the stylesheet is not Sass — Sass reads plain CSS differently',
    pattern: /Do not rename the stylesheet `\.scss`/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'the proposed region names are markup names — rename them to meaning',
    pattern: /proposes a name per region[\s\S]*Rename every region/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'inline assets are reported, not removed — the lift is the caller’s',
    pattern: /reports.{0,40}inline assets, it does not remove them/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'commit the source artifact — the precedent did not and nothing can be diffed',
    pattern: /never committed its source/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // Found by running GUIDE.md's own snippet against a real artifact: a
  // four-name list on a seven-region page silently named the wrong regions,
  // because `names` is positional. Both docs carried the misleading shape.
  {
    feature: 'splitDocument names are positional, and a short list misnames',
    pattern: /BY INDEX[\s\S]*short list/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // The 2026-10-01 clean-room run. Every row below is a mistake it actually
  // made, or a silent failure it only avoided by reading example 12 unprompted.
  {
    feature: '{{@root.config}} inside a partial handed a model slice',
    pattern: /@root\.config[\s\S]*renders \*\*empty\*\*/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'read examples/12-from-a-single-file — it is this job already done',
    pattern:
      /examples\/12-from-a-single-file\/`? ?—? ?.{0,20}it is this job, already done/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'title/description are page options; an untitled page ships as Index',
    pattern: /<title>Index<\/title>/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature: 'a converted project needs "type": "module" and the four scripts',
    pattern: /"type": "module"[\s\S]*MODULE_TYPELESS_PACKAGE_JSON/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'flag an unverifiable guess rather than making it silently (host, siteUrl)',
    pattern: /do not guess silently[\s\S]*TODO/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'verify the whole document, the assets and the <title> — the body comparison covers none of them',
    pattern:
      /Compare the whole document[\s\S]*Compare the assets, and check the `<title>`/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // The 2026-10-02 clean-room run importing a LIVE page. Each row is a place
  // the skill sent it wrong or left it guessing.
  {
    feature:
      'a live page is build output: strip host injections, restore what the host took',
    pattern: /Strip the injections[\s\S]*Restore what the host took/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'a live page may be one page of a larger site — ask for the source repo first',
    pattern: /Ask first whether a source repository exists/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature: 'a page that is not the home page passes its pageName',
    pattern: /pageName/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      "the layout's <head> is the imported page's — template it before a second page inherits it",
    pattern: /The layout's `<head>` is this page's head/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature: 'JSON-LD values need a triple-stash, and nowhere else does',
    pattern: /application\/ld\+json[\s\S]*\{\{\{ \}\}\}/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  {
    feature:
      'the skills this one points at ship from the marketplace and may be absent',
    pattern: /may not be installed/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // From the branch's security review. `{{` in a document kiss is about to
  // compile is the module's one injection surface AND a data loss on any page
  // using Alpine or Vue — which is ordinary for a page written in a chat. An
  // agent that does not know to read `expressions` carries either through
  // without noticing, because neither shows up in a body comparison.
  {
    feature:
      'read result.expressions — {{…}} in the source is escaped, and says what kind of page it is',
    pattern: /expressions[\s\S]*escapeExpressions: false/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // The second security review. `warnings` is where the two shapes the
  // conversion cannot reproduce are reported, and a report an agent does not
  // read is the same as no report.
  {
    feature:
      'read result.warnings — the conversion names what it could not do losslessly',
    pattern: /non-empty `warnings`[\s\S]*between two sections/,
    skills: [skill('kiss-ssg', 'kiss-site-import')],
  },
  // 2026-11-04, the operator: a full review brings back a lot, so after the
  // audit the operator chooses which groups of domain reviews run, as one
  // multi-select question, with a plain-text list where the agent has no
  // such tool (Codex), and every group not chosen named in the report.
  {
    feature:
      'kiss-site-review asks which review groups to run: five, multiSelect, recommended by the audit, a plain-text fallback, not run named',
    pattern:
      /^(?=[\s\S]*`multiSelect: true`)(?=[\s\S]*\*\*Content & discovery\*\*)(?=[\s\S]*\*\*Interface & usability\*\*)(?=[\s\S]*\*\*Legal & compliance\*\*)(?=[\s\S]*\*\*Speed & performance\*\*)(?=[\s\S]*\*\*Security\*\*)(?=[\s\S]*`\(Recommended\)` when the audit found)(?=[\s\S]*numbered list in plain text)(?=[\s\S]*\*\*not run, not chosen\*\*)/,
    skills: [skill('kiss-ssg', 'kiss-site-review')],
  },
  // 2027-01-02: every review looked for a site's recorded look, and no skill
  // told an agent to record one.
  {
    feature:
      'the look is recorded in BRAND.md, its values as custom properties, and never overwritten',
    pattern:
      /^(?=[\s\S]*### Record the look in `BRAND\.md`)(?=[\s\S]*custom properties)(?=[\s\S]*never overwritten)/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature: 'BRAND.md is written with a new site and read before a new page',
    pattern: /`BRAND\.md`/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
    ],
  },
  {
    feature:
      'a look without frontend-design: a fallback method, after telling the owner',
    pattern:
      /say so before you set the look[\s\S]*### Without `frontend-design`[\s\S]*fallback/,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature: 'the design review: one action stands out on a page',
    pattern: /^6\. \*\*One action stands out/m,
    skills: [skill('kiss-ssg', 'kiss-design')],
  },
  {
    feature:
      'a form: the number keypad without type="number", one send per press, failure said, real submissions never sent in a test',
    pattern:
      /^(?=[\s\S]*`inputmode="numeric"`)(?=[\s\S]*never `type="number"`)(?=[\s\S]*`pageshow`)(?=[\s\S]*`response\.ok`)(?=[\s\S]*Never send a test through the owner's real form)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  {
    feature:
      'phone details: a table scrolls in its own box, a value stays on one line, safe area only under viewport-fit=cover',
    pattern:
      /^(?=[\s\S]*`overflow-x: auto`)(?=[\s\S]*`white-space: nowrap`)(?=[\s\S]*`viewport-fit=cover`)(?=[\s\S]*`env\(safe-area-inset-bottom\)`)/,
    skills: [skill('kiss-ssg', 'kiss-front-end')],
  },
  // 2026-11-04: kiss-performance, built from two verified research passes
  // and the fleet's measured headers (planning/research/). The rules an agent
  // most often gets backwards: lazy on the first image, an unsized image, a
  // font service, a blocking script, a year on an unhashed file, and a lab
  // run reported as the site's verdict.
  {
    feature:
      'kiss-performance: first image never lazy, fetchpriority, sized images, self-hosted fonts, defer, immutable only when hashed, lab is not the verdict',
    pattern:
      /^(?=[\s\S]*Never `loading="lazy"` on the first image)(?=[\s\S]*`fetchpriority="high"`)(?=[\s\S]*`width` and `height` on every other `<img>`)(?=[\s\S]*\*\*Self-hosted\*\*)(?=[\s\S]*`defer` on every script)(?=[\s\S]*Never `immutable`, or a year, on a file that is not hashed)(?=[\s\S]*lab measurement, never the site's verdict)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  // 2026-11-04, the operator: run Lighthouse before any edit and after, so
  // the skill yields measurable KPIs. kiss-ssg speed takes a build folder,
  // never a script, and Lighthouse is installed only when the owner agrees.
  {
    feature:
      'kiss-performance measures with kiss-ssg speed before the first edit and --against it after the last',
    pattern:
      /^(?=[\s\S]*## Measure first, and last)(?=[\s\S]*npx kiss-ssg speed public[^\n]*--out )(?=[\s\S]*npx kiss-ssg speed public[^\n]*--against )(?=[\s\S]*ask the owner before installing it)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  // 2026-11-04, the operator: the skill is about bundling, minification and
  // tree shaking as much as images and caching, and a skill states the best
  // practice whether or not kiss does it itself. Measured: Bootstrap's CSS
  // 94% unused; PurgeCSS 13.4 KB → 3.4 KB br; one lodash function 3.4 KB.
  {
    feature:
      'kiss-performance: kiss minifies; purge a framework with assets.purge; the platform before a library; bundle for the import chain; recipes linked',
    pattern:
      /^(?=[\s\S]*### Ship less CSS and JS)(?=[\s\S]*\*\*Minifying is kiss's\.\*\*)(?=[\s\S]*\*\*A framework stylesheet copied whole is purged\*\* with `assets: \{ purge:)(?=[\s\S]*\*\*A library is the last resort\.\*\*)(?=[\s\S]*\*\*Bundle for the import chain, not the request count\.\*\*)(?=[\s\S]*\[the pipeline recipes\]\(references\/pipeline-recipes\.md\))/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  {
    feature:
      'the recipes: assets.purge with a safelist and the open-every-component check, esbuild with no --minify',
    pattern:
      /^(?=[\s\S]*purge: \{\n\s*files: \['css\/bootstrap\.css'\])(?=[\s\S]*safelist:)(?=[\s\S]*\*\*Open every interactive component in the browser after turning this on\.\*\*)(?=[\s\S]*npx esbuild src\/scripts\/main\.js --bundle --format=esm)(?=[\s\S]*No `--minify` needed)/,
    skills: [
      'plugins/kiss-ssg/skills/kiss-performance/references/pipeline-recipes.md',
    ],
  },
  // 2026-11-07, item 13 of the deferred security items: `markdown.html` is
  // true by default, so a `<script>` in Markdown a CMS serves is written into
  // the page as the site's script. `html: false` is the opt-out, and the
  // security skill is where an agent building a CMS-fed site meets it.
  {
    feature:
      'kiss-security: Markdown a CMS serves renders its HTML; markdown: { html: false }',
    pattern: /`markdown\.html`[\s\S]*`markdown: \{ html: false \}`/,
    skills: [skill('kiss-ssg', 'kiss-security')],
  },
  // 2026-11-05, the operator: fonts self-hosted through Fontsource, which
  // gives a font service's per-script split without the third party. Run as
  // written through a kiss build and loaded in Chromium: one Latin file
  // downloaded, 'Inter Variable' in use, the Capsize fallback loaded.
  {
    feature:
      'kiss-performance: fonts self-hosted via Fontsource, system stack, variable for 3+ weights, Capsize fallback, recipes linked',
    pattern:
      /^(?=[\s\S]*### Fonts)(?=[\s\S]*\[the font recipes\]\(references\/fonts\.md\))(?=[\s\S]*Fontsource package, copied into a folder named with the package version)(?=[\s\S]*\*\*A system font stack when the design allows it\*\*)(?=[\s\S]*three or more weights is one variable font)(?=[\s\S]*generated by Capsize, never guessed)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  {
    feature:
      'the font recipes: Fontsource files copied into a versioned folder, @font-face per script, a site _headers rule, Capsize createFontStack',
    pattern:
      /^(?=[\s\S]*npm install @fontsource-variable\/inter)(?=[\s\S]*'\.\/node_modules\/@fontsource-variable\/inter\/files',\n\s*'\.\/public\/fonts\/inter-5\.3\.0')(?=[\s\S]*unicode-range:)(?=[\s\S]*Do not link the package's own `index\.css`)(?=[\s\S]*\/fonts\/\*\n\s*Cache-Control: public, max-age=31536000, immutable)(?=[\s\S]*createFontStack\(\[inter, arial\]\))/,
    skills: ['plugins/kiss-ssg/skills/kiss-performance/references/fonts.md'],
  },
  // 2026-11-05, the operator: images are kiss's to encode, through {{image}}
  // at build time into a committed cache, with `kiss-ssg images` as the
  // sweep. Measured on a fleet photo: 504 KB original, 4.9 KB 480 px AVIF.
  {
    feature:
      'kiss-performance: a photo is {{image}}, eager=true for the first, sizes from the CSS, the committed cache and the images sweep, recipes linked',
    pattern:
      /^(?=[\s\S]*\*\*A photo is `\{\{image\}\}`\*\*)(?=[\s\S]*\[the image recipes\]\(references\/images\.md\))(?=[\s\S]*`eager=true` does both)(?=[\s\S]*\*\*`sizes` says how wide the image shows\*\*)(?=[\s\S]*`\.kiss-cache\/images`, which the site commits)(?=[\s\S]*npx kiss-ssg images router\.js)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  // 2026-11-05, the operator: the research's top recommendations checked
  // against the skill. Redirects and the back/forward cache were missing
  // (verified at web.dev's optimize-ttfb and bfcache articles), and so were
  // domain sharding and modulepreload (research pass 1 and 3).
  {
    feature:
      'kiss-performance: no redirect on the way to a page, the back/forward cache (no unload, no no-store) with its browser check, no domain sharding, modulepreload',
    pattern:
      /^(?=[\s\S]*\*\*No redirect on the way to a page\.\*\*)(?=[\s\S]*\*\*Keep the back\/forward cache working\*\*)(?=[\s\S]*Never an `unload` listener)(?=[\s\S]*`Cache-Control: no-store`)(?=[\s\S]*Back\/forward cache → Run test)(?=[\s\S]*domain sharding)(?=[\s\S]*rel="modulepreload")/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  // 2026-11-05, the operator: CSS sprites asked about. A shared icon set is
  // one SVG of <symbol>s drawn in currentColor (measured in Chromium: an
  // external same-origin sprite renders and takes the text colour); never a
  // raster CSS sprite or an icon font.
  {
    feature:
      'kiss-performance: an icon set is one SVG <symbol> sprite in currentColor, same origin; never a raster CSS sprite or an icon font',
    pattern:
      /^(?=[\s\S]*\*\*A set of icons used on most pages is one SVG of `<symbol>`s\*\*)(?=[\s\S]*fill="currentColor")(?=[\s\S]*<use href=)(?=[\s\S]*Never a CSS sprite of raster images)(?=[\s\S]*never an icon font)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  {
    feature:
      'the image recipes: which images, alt and sizes required, eager once, commit the cache, the sweep then --write after asking, img-not-responsive one at a time',
    pattern:
      /^(?=[\s\S]*## Which images)(?=[\s\S]*\*\*`sizes`\*\* is required)(?=[\s\S]*\*\*`eager=true`\*\* on the first image a visitor sees, and on no other)(?=[\s\S]*## Commit the cache)(?=[\s\S]*npx kiss-ssg images router\.js --write)(?=[\s\S]*show the list to the owner)(?=[\s\S]*one image at a time, never by search and replace)/,
    skills: ['plugins/kiss-ssg/skills/kiss-performance/references/images.md'],
  },
  // 2026-11-05, the operator: a CSS partitioning strategy (site, page type,
  // inline for one page), audited the same way every time by kiss-ssg css.
  {
    feature:
      'kiss-performance: CSS in three tiers by who uses it, never a one-page stylesheet, the CSP caveat, audited by kiss-ssg css',
    pattern:
      /^(?=[\s\S]*### Where CSS goes)(?=[\s\S]*\*\*The site stylesheet\*\*)(?=[\s\S]*\*\*A stylesheet per page type\*\*)(?=[\s\S]*\*\*Inline, for one page's own styling\*\*)(?=[\s\S]*\*\*Never a stylesheet for one page\*\*)(?=[\s\S]*\*\*A strict Content Security Policy blocks inline CSS\.\*\*)(?=[\s\S]*npx kiss-ssg css public --out)/,
    skills: [skill('kiss-ssg', 'kiss-performance')],
  },
  {
    feature:
      'the task skills send images, fonts and scripts to kiss-performance',
    pattern: /\[`kiss-performance`\]\(\.\.\/kiss-performance\/SKILL\.md\)/,
    skills: [
      skill('kiss-ssg', 'kiss-site-new'),
      skill('kiss-ssg', 'kiss-page-add'),
      skill('kiss-ssg', 'kiss-site-review'),
      skill('kiss-ssg', 'kiss-front-end'),
    ],
  },
]

describe('every skill names the features an agent following it should use', () => {
  for (const { feature, pattern, skills } of COVERAGE) {
    it.each(skills)(`${feature} — %s`, (file) => {
      const text = fs.readFileSync(path.join(root, file), 'utf8')
      expect(text, `${file} never mentions ${feature}`).toMatch(pattern)
    })
  }
})

// The mention test above has a known blind spot, and it has now been hit
// twice: a row asserting a skill NAMES a feature stays green while the prose
// around it says the opposite. `folders.helpers` was named in `kiss-site-new`
// while the same file still told an agent the router holds "one
// registerHelpers(kiss) call" — and a clean-room agent followed it and wrote
// the redundant call the whole feature exists to remove.
//
// A contradiction cannot be caught by asking what a document mentions. It can
// be caught by banning the sentence. Each entry below was a real defect in a
// real consumer-facing file, not a hypothetical.
const CONTRADICTIONS = [
  {
    why: "2.17.0: the Markdown renderer is markdown-it, as kiss.markdown, and kiss.remarkable is gone; a sentence sending a site to kiss.remarkable or to Remarkable's options is the API that replaced",
    patterns: [
      /kiss\.remarkable\.use\(/,
      /rendered through `kiss\.remarkable`/,
      /github\.com\/jonschlinkert\/remarkable/,
    ],
    allowedIn: ['CHANGELOG.md'],
  },
  {
    why: '2.16.0: a .md partial is compiled as a template and then rendered as Markdown, per page, so {{link "x"}} and {{> "nav"}} work in it; a sentence saying kiss renders it to HTML at registration, or that Markdown escapes the quotes Handlebars needs, is the behaviour that replaced',
    patterns: [
      /renders `\.md` partials to HTML as it registers them/,
      /Markdown that kiss renders as it registers it/,
      /kiss renders it to HTML when it registers it/,
      /rendered to HTML \*\*when they are registered\*\*/,
      /Markdown escapes `"` and `>` before Handlebars reads them/,
      /`\.md` files are rendered to HTML _at registration time_/,
    ],
  },
  {
    why: "2.20.0 (#90): a record's own slug names its .pages() page with no controller, so a sentence saying it is ignored, or that a controller is a necessity for a fan-out's slugs, is the rule that replaced",
    patterns: [
      /A record's own `slug` is ignored/,
      /a necessity when passing an array of models/,
      /appended unless the controller sets an explicit `slug`/,
    ],
    allowedIn: ['CHANGELOG.md'],
  },
  {
    why: '#78: a purge of a Tailwind stylesheet keeps its classes whole and still removes what its own scan over-included (11% after Brotli on one site), so a sentence saying Tailwind needs no purge is the advice that replaced',
    patterns: [/Tailwind needs none of this/, /Tailwind needs no purge/],
  },
  {
    why: '2.14.0: a model that cannot be resolved fails the build, named by its view, once per page; a sentence saying it is logged and the page skipped is the behaviour that replaced',
    patterns: [
      /A bad model is not a build failure/,
      /Model failures are _not_ build failures/,
      /keep(s)? (the documented |its )?log-and-skip behaviour/,
    ],
  },
  {
    why: "2.13.0: a site with no config.consent sets its embed wording with `embeds: { text }`, or one embed's with load=, notice= and open=, so a sentence saying the wording can only be changed through config.consent is the rule that replaced",
    patterns: [/to change it, use `config\.consent`/],
  },
  {
    why: '2026-11-05, the clean room: the protocol ranked the audit page checks P2 with three exceptions, so a clean-room agent put missing alt text (a WCAG failure, P1 by the rule above it) at P2; the exception list now names every WCAG and legal check',
    patterns: [
      /the audit's page checks, except `privacy-link-missing`, `checkbox-prechecked` and `placeholder-left`, which are P1/,
    ],
  },
  {
    why: '2026-11-05 (the operator): kiss encodes images itself, through {{image}} at build time into a committed cache, so a sentence sending encoding to a pipeline step, or making the resized fallback optional, is the rule that replaced',
    patterns: [
      /image encoding is not kiss's/,
      /AVIF or WebP, through a pipeline step/,
      /with a JPEG or PNG fallback in a `<picture>` only when the site has a reason/,
    ],
  },
  {
    why: '2026-11-05 (the operator): CSS goes in three tiers by who uses it (the site stylesheet, one per page type, inline for one page), so a sentence telling an agent to ship one stylesheet for everything is the rule that replaced',
    patterns: [/\*\*One stylesheet, linked in `<head>`, and small\.\*\*/],
  },
  {
    why: '2026-11-04: images, fonts, scripts and caching moved from kiss-front-end to kiss-performance, so speed has one home; a sentence that still sends image sizes or performance to kiss-front-end is the second copy that drifts',
    patterns: [
      /Add `loading="lazy"` to images below the first screen, never to the first image a visitor sees/,
      /\[`kiss-front-end`\][^\n]*`width` and `height` on every image/,
      /\[`kiss-front-end`\][^\n]*image sizes/,
      /performance \(kiss-front-end\)/,
      /Use for "front-end", "performance"/,
    ],
  },
  {
    why: '2026-11-04 (the operator): kiss-branch-close opens the pull request as part of the close; a sentence saying it does so only when asked is the instruction that replaced',
    patterns: [
      /Opens a pull request only when asked/,
      /Open a pull request only if the user asks/,
      /PR only when asked/,
    ],
  },
  {
    why: '2026-11-03 (D1, planning/specs/2026-11-03-kiss-consent.md): the consent id is made at every choice, endpoint or not, because the browser log and the history page carry it; a doc saying it exists only with an endpoint tells a site its visitors are unidentified when the cookie holds an id',
    patterns: [
      /without one, nothing identifies the visitor/,
      /visitor id exists only with an endpoint/i,
      /With an endpoint set, the cookie also carries a random `id`/,
    ],
  },
  {
    why: "2.9.0: a release's upgrade note lives in CHANGELOG.md, which `kiss-ssg upgrade` prints, and kiss-site-migrate holds the method only; a per-release section in the skill, or a doc sending a reader to one, is the second unchecked copy that grew the skill to 31k characters",
    patterns: [
      // The old skill's per-release headings (§ 0, § 0a … § 0j).
      /^### 0[a-z]?\. /m,
      /`kiss-site-migrate` skill's §/,
      /kiss-site-migrate[^\n]*with the upgrade note each version/,
    ],
  },
  {
    why: '2026-10-31: isActive exposes {{@current}}, the exact page, beside {{active}}, so a nav link asks it once; a doc that says to ask it twice teaches the shape that replaced',
    patterns: [
      /asks? `?isActive`? twice/i,
      /isActive`? is asked twice/i,
      /It asks twice: with the item/,
      /It is asked twice: with `folderMatch`/,
      // Round 12: the instruction before that, which with `folderMatch` put
      // aria-current="page" on every page in a section. The walk reads .md and
      // .js only; a grep of every .hbs found none when this was added.
      /\{\{#if active\}\}\s*aria-current/,
      // Round 14: the exact page is private data, `@current`; a context key
      // `current` inside the block is the site's own, or nothing.
      /\{\{#if current\}\}\s*aria-current/,
      // Round 21: a missing href names no page, so it is not ''.
      /absent `href` is treated as `''`/,
    ],
  },
  {
    why: '2026-10-30: the rule against invented facts and the copy checks live once, in kiss-writing-for-the-web; a second full copy in a task skill drifts from it, and the task skills keep a one-line floor that names the skill',
    allowedIn: [WRITING],
    patterns: [
      /Never fill it with example items or sample posts/,
      /A design skill or a template that asks for "realistic"/,
      /A design skill that asks for "realistic" or "organic" sample data/,
      // The rule, not one wording of it: the owner's copy uses a colon and
      // "for the owner to confirm", and either form elsewhere is a copy.
      /Placeholder, demo and scaffold copy/,
      /mark every claim for (them|the owner) to confirm/i,
      /would publish a placeholder post as a real URL/,
    ],
  },
  {
    why: '2026-10-30: the reporting rules live once, in the shared review protocol, so a domain skill run alone reports the same way; a second copy in kiss-site-review or a domain skill drifts from it',
    allowedIn: [REVIEW_PROTOCOL],
    patterns: [
      /\*\*One row per cause, not per instance\.\*\*/,
      /\*\*First, look for the decision\.\*\*/,
    ],
  },
  {
    why: '2026-11-02: the law on reviews (DMCC Act 2024) lives once, in the legal skill\'s UK reference; kiss-seo keeps "no review stars on the business itself" and links the skill, and a second copy of the legal clause drifts from the dated, sourced one',
    allowedIn: [LEGAL_UK],
    patterns: [/illegal in the UK if fake or filtered/],
  },
  {
    why: "2026-11-02: what a form's line and the privacy notice say lives once, in kiss-legal-and-privacy; kiss-writing-for-the-web keeps the trigger (a form that collects personal details says what happens to them) and links the skill for the contents",
    allowedIn: [LEGAL],
    patterns: [
      /who receives the details and that the visitor can ask for them to be deleted/,
    ],
  },
  {
    why: '2026-11-02: kiss-legal-and-privacy is the seventh domain skill, so a review that says "which of the six ran" names a list one short',
    patterns: [/which of the six ran/],
  },
  {
    why: '2.8.0: Markdown copies are written only when the build calls .llms() (markdownCopies.write defaults to "llms"); from 2.7.5 every page had one, and a doc saying every page gets one tells an agent to expect a .md that a build without .llms() never writes',
    patterns: [
      /Every HTML page gets a Markdown copy/,
      /Every page gets a `\.md` beside it/,
      /it is on by default, so an agent reading your site/,
      /`config\.markdownCopies`, on by default/,
    ],
  },
  {
    why: '2026-10-21 pilot: "a forward Tab … never hid one" was measured under a top header only; under a bottom call bar a forward Tab is exactly the direction that hides controls, and the sentence read as a general pass',
    patterns: [
      /forward Tab brings each link in from the bottom of the screen and never hid one/,
    ],
  },
  {
    why: '2026-10-21 clean room: a news section whose items are their own pages gets no placeholder item, because a placeholder post is published as a real URL in the sitemap and the feed; it builds empty and shows its empty state. The old rule put news beside the menu, under marked slots, and the agent had to choose between the two',
    patterns: [/a team or a news section with no items given/],
  },
  {
    why: '2026-10-20: `100dvh` resizes as the address bar collapses, so on a marketing hero it shifts the layout mid-scroll; the craft pass now says `100svh` for a hero and `100dvh` for an app shell, and a sentence calling dvh simply "the screen the visitor sees" reads as advice for every case',
    patterns: [/`100dvh` is the screen the visitor actually sees/],
  },
  {
    why: "llms.txt links each page's Markdown copy (2.7.5, the llmstxt.org convention) and not the page, so it is no longer one of the URLs that equal the canonical or follow links.trailingSlash; a doc saying it still is sends an agent looking for a page URL that the file does not contain",
    patterns: [
      /so every URL is the page's `\{\{canonical\}\}`/,
      /same registry, same titles, same URLs, a different reader/,
      /the `llms\.txt` entry, the feed and every alias target move together/,
    ],
  },
  {
    why: '2.8.6 (planning/reviews/2026-11-01-seo-best-practices-2026.md, C1): a sitemap entry states a lastmod only when the page knows a date, and a priority only when the page sets one, because Google uses lastmod only when it is verifiably accurate and ignores priority; a doc promising the build time or 1.00 as the default describes the file every site used to publish',
    patterns: [
      /`sitemapLastmod` \(default: the current time/,
      /default `sitemapLastmod` changes on every build/,
      /`sitemapPriority` \(default `'1\.00'`\)/,
      /lastmod` defaults to `now`/,
    ],
  },
  {
    why: '2026-11-01 (the same review, C2): no search or answer engine documents reading llms.txt, Google says AI features need no "AI text files", and a study of about 300,000 domains found no link to AI citations; a doc saying an answer engine reads it sells an agent convenience as SEO',
    patterns: [
      /the file an answer engine reads/,
      /recommended to an answer engine/,
      /the llmstxt\.org index an answer engine/,
      /a crawler\s+and an answer engine are told the same thing/,
    ],
  },
  {
    why: 'complete() is awaited in dev too: measured 2026-09-27, the if (!dev) guard made a dev server that could not bind exit 0, and awaiting in dev keeps serving',
    patterns: [
      /if \(!dev\) \{(?:\s*\/\/[^\n]*)*\s*await kiss/,
      /inside `if \(!dev\) \{ … \}`/,
    ],
  },
  {
    why: 'the skill\'s eight are decisions a site makes, not habits; "habits" is llms.txt\'s five working practices, and two lists under one name read as one stale list',
    patterns: [/Seven habits to build in/, /five of the seven habits/],
  },
  {
    why: 'found by the 2026-09-27 clean-room run: the build-script contract has yes/no triggers rather than thresholds, and the feature reference is examples 1–6 and 10',
    patterns: [
      /carries the extraction thresholds/,
      /Examples 1–6, the feature reference/,
    ],
  },
  {
    why: 'llms.txt was cut to an index under 16,000 characters on 2026-10-06 (capped in test/aikb.test.js); a doc still calling it long, or sending an agent to a section it no longer has, sends them looking for rules that now live in GUIDE.md',
    patterns: [
      /over 100 KB/,
      /some lines run to several kilobytes/,
      /llms\.txt`? § Migrating from v1/,
      /llms\.txt`? § trailing slashes/,
    ],
  },
  {
    why: 'every example and llms.txt end the chain with await kiss.complete().catch(reportBuildFailure); kiss-site-new prescribed a try/catch the recipe it cited does not contain',
    patterns: [/inside a `try`\/`catch` that prints every entry/],
  },
  {
    why: 'kiss-site-new announced "Four habits" over seven, and claimed example 11 runs them all; it runs five',
    patterns: [
      /Four habits to build in/,
      /All four run together in/,
      /exemplar for the four habits/,
    ],
  },
  {
    why: 'plugins install at project scope, and init prints the commands; a bare user-scope /plugin install line is the instruction this replaced',
    patterns: [
      /^\/plugin install kiss-(?:ssg|memory)@kiss-ssg`?$/m,
      /`\/plugin install kiss-(?:ssg|memory)@kiss-ssg`/,
    ],
  },
  {
    why: 'the plugins serve Claude Code AND Codex (measured 2026-10-02, Codex CLI 0.157.1: codex plugin marketplace add reads the same marketplace) — a doc calling them Claude Code\'s, or Codex "another agent", sends a Codex user to llms.txt alone when init prints the three codex plugin lines',
    patterns: [
      /the plugins are Claude Code's/i,
      /If you are an agent in Claude Code, two plugins/,
      /\*\*Other agents\*\* \(Codex/,
    ],
  },
  {
    why: 'Codex DOES have a project layer (re-measured 2026-10-02, Codex CLI 0.157.1, with a well-formed trust entry): a trusted project\'s .codex/config.toml enables plugins for that folder, and init writes one. What is per user is the install, and codex plugin add also enables them everywhere. "No project scope" was written into five files from a test whose trust key was malformed',
    patterns: [/no project scope/i],
  },
  {
    why: 'redirects.format is unset by default (no host file until a site names one); GUIDE.md still marked netlify as the default in the same table that said otherwise, found by the Claude clean room 2026-10-02',
    patterns: [
      /'netlify'`\s*_\(default\)_/,
      /the default writes a file those hosts ignore/,
    ],
  },
  {
    why: 'there are twelve examples since example 12 (a single-file page converted); kiss-site-new still said eleven, found by the Claude clean room 2026-10-02',
    patterns: [/eleven runnable sites/i],
  },
  {
    why: 'Claude Code does not offer plugins a settings file declares (probe, 2026-09-26) — a doc must not promise that opening the folder installs them',
    patterns: [/Claude Code offers them the next time it opens/i],
  },
  {
    why: 'splitStylesheet was removed before 2.7.0 shipped (2026-10-02): the stylesheet stays whole, because Sass reads plain CSS differently in more places than a translation could keep up with. A doc still telling an agent to split it names a function that does not exist',
    patterns: [/splitStylesheet/, /parseStylesheet/],
  },
  {
    why: 'lifting inline <style>/<script> into files is an improvement, not part of the conversion (2026-10-02): merging reorders the cascade around an external <link>, moves relative url() resolution, and `defer` changes when a script runs. The two instructions that made it a conversion step are banned, because each looked like a safe default and Codex found a way each changed the page',
    patterns: [
      /referenced with `<script src="\/\{\{asset "js\/site\.js"\}\}" defer>/,
      /copy their `content` in whole to `src\/assets\/css\/site\.css`/,
      /write their `content`, in order and joined with a newline, to `src\/assets\/css\/site\.css`/,
    ],
  },
  {
    why: "escaping {{ is ON by default and the whole point: unescaped, a foreign document's braces are COMPILED — an Alpine page evaluates to empty, and a hostile one gets {{config.…}} into an attribute of the built page. A doc saying the option defaults to false tells an agent the surface is closed when it is open, which is worse than saying nothing",
    patterns: [
      /escapeExpressions[^\n]{0,60}default[s]?[^\n]{0,20}`?\*{0,2}false/i,
      /escapeExpressions:\s*false[^\n]{0,30}\(default\)/i,
    ],
  },
  {
    why: 'a node written between two sections is MOVED, not kept in place — chrome lives in the layout and sections render at one content block. The first round of fixes stopped it being dropped and its own commit message then claimed "in place", which is the overclaim this ban exists to stop being re-copied',
    patterns: [
      /comment or stray text node between two sections is not quietly dropped/,
      /between two sections[^.\n]{0,40}(?:kept|stays|survives) in place/i,
    ],
  },
  {
    why: "the module's invariant now rests on six choices, not four or two — two security reviews measured it false on fourteen shapes between them, and each round added to the list. The count and the phrase 'one stated exception' are both banned because both were true once and a later edit re-copies the sentence it remembers; there are three exceptions now, two of them reported in warnings",
    patterns: [
      /[Tt]wo choices (?:exist to keep it true|keep it true)/,
      /[Ff]our choices (?:exist to keep it true|keep it true)/,
      /\bone stated exception\b/i,
    ],
  },
  {
    why: 'a fact in config/ read as plain {{config.…}} inside a partial handed a model slice renders EMPTY — the slice replaces the context. Both the skill and GUIDE.md said the plain spelling while telling you to slice, in the same step',
    patterns: [
      /spread into `new Kiss\(\)` and read as `\{\{config\./,
      /read as `\{\{config\.business\.phone\}\}`/,
    ],
  },
  {
    why: 'splitDocument REPORTS inline <style>/<script> and leaves the document whole; an earlier shape removed them and silently dropped a real page’s script tags. A doc claiming it lifts them teaches an agent not to do the lift itself',
    patterns: [
      /splitDocument (?:also )?(?:lifts|extracts|removes|strips) (?:the )?inline/i,
      /`?assets\.styles`? (?:has|holds) the (?:stylesheet|CSS) (?:it|that it) removed/i,
    ],
  },
  {
    why: 'non-dev whole-site watch replays check links after cleanup',
    patterns: [
      /in dev, on a watch rebuild, and under/i,
      /on a dev build, on a watch rebuild and under/i,
      /and therefore on every watch rebuild:/i,
    ],
  },
  {
    patterns: [
      /They accumulate during an instance/,
      /These observations accumulate for the instance/,
    ],
    why: 'Resolved output collisions leave the current report',
  },

  {
    why: 'Sass changes compare retained fingerprints, not a plain file hashing has moved',
    patterns: [
      /comparing the previous compiled CSS bytes with the new bytes/,
      /This comparison reads CSS only, not every image or font/,
    ],
  },
  {
    why: 'reloads follow changed emitted URLs and reconcile is the only manifest writer',
    patterns: [
      /Hashed assets re-render all pages even for Sass partial edits/,
      /The `record` primitive remains available for direct callers/,
    ],
  },
  {
    why: 'intentionally empty saves are delivered after a bounded grace period',
    patterns: [
      /on an empty file is dropped, not forwarded/i,
      /a file deliberately left empty is not seen until it gains content/i,
    ],
  },
  {
    why: 'kiss loads config.folders.helpers itself; a build script that also calls the registrar runs it twice',
    patterns: [
      /^\s*registerHelpers\(kiss\)\s*$/m, // a line the reader would copy
      /one `?registerHelpers\(kiss\)`? call/i, // the 2.4.0 wording
    ],
  },
  {
    why: 'an .html partial IS compiled as a Handlebars template — "inserted as-is" reads as "not compiled" and a clean-room agent wrote a .html partial expecting its {{ }} to be literal',
    patterns: [/`?\.html`? is inserted as-is/i],
  },
  {
    why: 'config.redirects.format is unset by default — kiss writes redirects.json and no host file until you name one',
    patterns: [
      /`?redirects\.format`?,? default `?'netlify'`?/i, // the 2.3 default, changed in 2.4
      /`?<build>\/_redirects`? by default/i,
    ],
  },
  {
    why: 'kiss-ssg is not three methods, and a first example that stops at .generate() ships a broken site on exit 0',
    patterns: [
      /kiss-ssg has 3 methods/i,
      /^\s*kiss\.generate\(\)\s*\n```/m, // a copyable block that ends before .complete()
    ],
  },
  {
    why: 'file length is never the trigger for extracting helpers/ — llms.txt § The build script says the first custom helper is, explicitly "not a proportion of the file"',
    patterns: [
      /correct up to roughly \d+ lines/i,
      /helpers\/`? is earned when the custom helpers pass about a third/i,
    ],
  },
  {
    why: 'a Sass failure fails the build — the pre-R8 "logged and dropped" wording outlived the behaviour it described',
    patterns: [/leaves the copy successful/i],
  },
  {
    why: 'report() is refreshed between settles now — the "leaves the last report standing" wording was true for two commits and is the kind of half-truth a consumer builds a check on',
    patterns: [
      /settle no build, so they leave the last report standing/i,
      /does not reach `?report\(\)`? until the next settle/i,
    ],
  },
  {
    why: '{{asset}} on a path no copy emitted fails the build now — warn-and-render shipped a 404 on a green build, which is the gap kiss own bar exists to close',
    patterns: [
      /rather than failing the page/i,
      /checked to different depths, so do not read them as one promise/i,
    ],
  },
  {
    why: 'partials are registered in FIVE passes, not four — the .txt pass this branch added kept going missing from half of its own doc',
    patterns: [
      /four times in sequence/i,
      /Registration order is html, then md, then hbs/i,
    ],
  },
  {
    why: 'examples 4 and 11 hand-type two hrefs on purpose (a build opened off the file system cannot use a root-relative {{link}}); claiming otherwise is falsified by the example itself',
    patterns: [/Not one view in this site writes a URL/i],
  },
  {
    why: "2026-10-26: the SCORM bridge leaves completion to the page by default; complete-on-load made Moodle reopen every later launch in review mode, so a page that bookmarks saved nothing after its first launch. A doc calling `seen` the default tells an agent its resumable page needs no status('completed')",
    patterns: [
      /`complete="seen"` \(the default\)/,
      /page is complete when (it is )?seen \(`complete="manual"`/,
      /With no `complete`, a page is complete/,
      /complete when it is seen; `\{\{scormBridge complete="manual"\}\}`/,
    ],
  },
  {
    why: '2.11.0: kiss has a consent manager, so on a site with config.consent an embed is {{consentEmbed}}, which honours the stored choice and the cookie table; a hand-built facade is only for a site without one. The legal skill sent every embed to a facade, and a sentence saying a banner is not the job of kiss would send an agent to a third-party CMP',
    patterns: [
      /The fix is a click-to-load facade \(`kiss-front-end`\)\./,
      /no third-party embed that stores anything before a click: a facade instead/,
      /A video or a map is a click-to-load facade\*\*/,
      /(cookie|consent) (banner|manager)s? (is|are) (out of scope|not part of kiss|not kiss's)/i,
      /kiss (has|ships|provides|includes) no (cookie|consent) (banner|manager)/i,
      /out of scope[^\n.]*(cookie|consent) (banner|manager)/i,
    ],
  },
  {
    why: '2.12.0: {{consentEmbed}} became {{embed}}, which works on any site. The 2026-11-04 clean room followed "one video may use a click-to-load facade and no banner" and hand-built 32 lines of facade on a site with no config.consent (planning/reviews/2026-11-04-embed-clean-room.md); a sentence sending an agent to a hand-built facade, or naming the old helper, is the instruction that replaced',
    patterns: [
      /\{\{consentEmbed/,
      /may use a click-to-load facade and no banner/,
      /hand-built click-to-load facade/i,
      /Only on a site without `config\.consent` is it a hand-built/,
      /uses a hand-built click-to-load facade instead/,
    ],
  },
  {
    why: '2.18.0: `kiss-ssg build` and `kiss-ssg dev` run the script and own its failure and its mode, so a script ends with `await kiss.complete()`, passes no `dev` of its own and parses no `--dev`; a sentence sending an agent to the `reportBuildFailure` boilerplate or to `node router.js --dev` is the instruction that replaced',
    patterns: [
      /complete\(\)\.catch\(reportBuildFailure\)/,
      /node router\.js --dev/,
      /process\.argv\.includes\('--dev'\)/,
    ],
    // AIKB/init.md names the old scripts `init` still recognises as its own,
    // and AIKB/upstream.md records a measured leftover process from one.
    allowedIn: ['CHANGELOG.md', 'AIKB/init.md', 'AIKB/upstream.md'],
  },
]

const consumerFacing = () => {
  const files = ['llms.txt', 'README.md', 'GUIDE.md']
  // `AIKB/` ships in the tarball on purpose — an agent in a consuming project
  // reads `node_modules/kiss-ssg/AIKB/` for the per-module notes — so it is a
  // consumer-facing document set and gets the same contradiction check. It was
  // left out, and a bullet in `AIKB/assets.md` sat there asserting the
  // pre-R8 behaviour ("leaves the copy successful") beside the bullet that
  // replaced it.
  for (const dir of ['plugins', 'examples', 'AIKB']) {
    const walk = (d) => {
      for (const e of fs.readdirSync(path.join(root, d), {
        withFileTypes: true,
      })) {
        const rel = `${d}/${e.name}`
        // What ships, and nothing else: an example's build output never
        // does, and since every built page has a Markdown copy beside it,
        // walking `public/` read a page's rendered text as if it were a doc.
        // The pack gate's own list, so the two cannot disagree about it.
        if (FORBIDDEN_PACKED.some((pattern) => pattern.test(`${rel}/`)))
          continue
        if (e.isDirectory()) walk(rel)
        else if (/\.(md|js)$/.test(e.name)) files.push(rel)
      }
    }
    walk(dir)
  }
  return files
}

// A rule that moves to another file leaves its sentence banned where it was
// and allowed where it went: an entry's `allowedIn` names the files that own
// the sentence now, as paths from the repo root. Without it every ban ran on
// every shipped file, so moving a rule from a task skill into a domain skill
// and banning it in the task skill would have failed the domain skill too.
const offenders = (entry, pattern, files, read) =>
  files.filter(
    (f) => !(entry.allowedIn ?? []).includes(f) && pattern.test(read(f)),
  )

describe('a CONTRADICTIONS entry can name the files that own its sentence', () => {
  const text = { 'owner.md': 'the moved rule', 'left.md': 'the moved rule' }
  const read = (f) => text[f]
  const both = ['owner.md', 'left.md']

  it('bans the sentence everywhere but the files that own it', () => {
    const entry = { allowedIn: ['owner.md'] }
    expect(offenders(entry, /moved rule/, both, read)).toEqual(['left.md'])
  })

  it('bans it everywhere when no owner is named', () => {
    expect(offenders({}, /moved rule/, both, read)).toEqual(both)
  })

  it('names only owners that exist, so a renamed owner cannot drop its ban', () => {
    const missing = CONTRADICTIONS.flatMap(
      (entry) => entry.allowedIn ?? [],
    ).filter((f) => !fs.existsSync(path.join(root, f)))
    expect(missing).toEqual([])
  })
})

describe('no consumer-facing file contradicts the convention it documents', () => {
  const files = consumerFacing()

  it('has files to check, so a broken walk cannot pass silently', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')
  for (const entry of CONTRADICTIONS) {
    it.each(entry.patterns)(`${entry.why} — %s`, (pattern) => {
      expect(offenders(entry, pattern, files, read)).toEqual([])
    })
  }
})

// llms.txt is how an agent in a consuming project learns which skills exist,
// and its two lists named five after a sixth (kiss-site-import) had shipped —
// the clean-room import run found the skill it was following missing from the
// contract it was told to read. Every plugin skill must be named in every
// list. Since the 2026-10-06 cut to an index there is one list, not two.
describe('llms.txt names every skill the plugins ship', () => {
  const llms = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8')
  const shipped = fs.readdirSync(path.join(root, 'plugins/kiss-ssg/skills'))
  it.each(shipped)('names %s where it lists the kiss-ssg skills', (name) => {
    const lists = llms
      .split('\n')
      .filter(
        (line) => /kiss-site-new/.test(line) && /kiss-page-add/.test(line),
      )
    expect(lists.length).toBeGreaterThanOrEqual(1)
    for (const line of lists) expect(line).toContain(`\`${name}\``)
  })
})

// 2027-01-02: kiss-site-review promised "these four options" above a table of
// five. Claude's question tool takes two to four options a question, and one
// to four questions a call, so an agent had to drop a group or fail.
describe("kiss-site-review's questions fit the question tool", () => {
  const text = fs.readFileSync(
    path.join(root, skill('kiss-ssg', 'kiss-site-review')),
    'utf8',
  )
  const rows = text
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
  const head = rows.findIndex((cells) => cells.includes('Option'))
  const options = []
  for (const cells of rows.slice(head + 2)) {
    if (cells.length !== rows[head].length || !/^\*\*/.test(cells.at(-2))) break
    options.push(cells)
  }
  const column = rows[head].indexOf('Question')
  const perQuestion = new Map()
  for (const cells of options) {
    const question = column === -1 ? 'the one question' : cells[column]
    perQuestion.set(question, (perQuestion.get(question) ?? 0) + 1)
  }

  it('reads all five groups, so a changed table cannot pass silently', () => {
    expect(options).toHaveLength(5)
  })

  it('asks one to four questions of two to four options each', () => {
    expect(perQuestion.size).toBeLessThanOrEqual(4)
    for (const [question, count] of perQuestion) {
      expect(count, question).toBeGreaterThanOrEqual(2)
      expect(count, question).toBeLessThanOrEqual(4)
    }
  })
})

// 2026-10-31, on a1k9training: kiss-site-review named the six domain skills
// with a line each, and the agent following it opened none of them. It worked
// from the one-line summaries and missed what only the skill's measurement
// finds (focus hidden under the sticky header). kiss-page-add named five, and
// that agent opened none either. Both agents did open every support file that
// was a Markdown link (review-protocol.md, browser-pass.md). So a task skill
// that hands work to a domain skill links that skill's SKILL.md, which is the
// form agents were seen to follow, in Claude Code and Codex alike.
const DOMAIN_SKILLS = [
  'kiss-writing-for-the-web',
  'kiss-information-architecture',
  'kiss-seo',
  'kiss-accessibility',
  'kiss-front-end',
  'kiss-performance',
  'kiss-design',
  'kiss-legal-and-privacy',
]
describe('a task skill links the SKILL.md of every domain skill it names', () => {
  const dir = path.join(root, 'plugins/kiss-ssg/skills')
  const shipped = fs.readdirSync(dir)
  const tasks = shipped.filter((name) => !DOMAIN_SKILLS.includes(name))

  it('knows every domain skill, and they all ship', () => {
    for (const name of DOMAIN_SKILLS) expect(shipped).toContain(name)
  })

  it.each(tasks)('%s links each domain skill it names', (task) => {
    const text = fs.readFileSync(path.join(dir, task, 'SKILL.md'), 'utf8')
    const named = DOMAIN_SKILLS.filter((d) =>
      new RegExp(`\\b${d}\\b`).test(text),
    )
    const unlinked = named.filter((d) => !text.includes(`](../${d}/SKILL.md)`))
    expect(unlinked).toEqual([])
  })
})
