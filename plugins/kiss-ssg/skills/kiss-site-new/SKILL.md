---
name: kiss-site-new
description: Build a new kiss-ssg site from a description, or add a whole new section with its own model, controller and view. Use for "make a site with kiss", "set up kiss-ssg", "initialise a kiss-ssg site", "write the build script for this site". For one page on an existing site, use kiss-page-add; for a working page or artifact to keep, kiss-site-import.
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# New kiss-ssg site

Build the site from the package's own shipped docs. They are the contract; this skill only sequences them, so read them rather than trusting a summary — including this one.

**First, check you are the right skill.** If the person already has a working page and wants it to become a site — including one they hand you as a link to a Claude artifact, a ChatGPT share or a live page — this is the wrong one: rebuilding from a description throws away a look they have already approved, and nothing can then tell your improvements from your mistakes. Use `kiss-site-import`, which decomposes the page they have and proves the result still renders the same. This skill is for a site that does not exist yet.

## Execution instructions

### 1. Confirm the engine is there

`node_modules/kiss-ssg/package.json` must exist; read its `version` so you know which API you are coding against. If it is missing, `npm install kiss-ssg --save-dev` before writing a line of build script.

If the folder was set up with `npx kiss-ssg init`, step 2's import is already in `CLAUDE.md` and the engine is usually installed — but not after `--no-install`, a failed npm run, or when `package.json` already asked for a version, so the check above still decides. Say which you found and move on. `init` also drops a one-page starter: a `router.js` whose first line reads `` // Started by `npx kiss-ssg init` ``. That file is a starter to grow, not a site to preserve — edit its config and add to `src/` in place rather than writing a second build script beside it. Once it has grown into the site, delete that first line: left in place, it tells the next agent the file is a starter to throw away. A `router.js` **without** that line is somebody's site: build around it.

### 2. Point every future session at the contract

Open the project's `CLAUDE.md` (create it if the project has none) and make sure it carries this line:

```markdown
@node_modules/kiss-ssg/llms.txt
```

That import makes every later Claude Code session in the project read the API contract without being asked — the skill you are running now only helps the session that invoked it. Add the line if it is missing, keep it if it is there, and say which you did.

### 3. Read the contract

Read `node_modules/kiss-ssg/llms.txt` whole. It is the index of the API that ships in the tarball, short enough to read in one go (the site's `CLAUDE.md` usually imports it already). It names what exists and the traps nothing reports, and points at the `node_modules/kiss-ssg/GUIDE.md` section that holds each rule. Read those sections for the parts of the site you are building:

| `GUIDE.md` section                                                 | What you need from it                                                                                                       |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| § .page(), § .pages(), § Controller                                | Which of `.page()` / `.pages()` / `.scan()` fits each part of the site, and what a controller may return                    |
| § Cleaning the build folder, § Remote models, § Assets             | `folders`, `cleanBuild`, `siteUrl`, `fetch`, `assets`: set these deliberately, do not inherit defaults by accident          |
| § Helpers                                                          | `markdown`, `asset`, `canonical`, `absUrl`, `isActive`, `link`, `env` and friends: use the built-in before writing your own |
| § .sitemap(), § .llms(), § .feed(), § .robots(), § Host URL policy | The site-level files, and the two settings that depend on the host                                                          |

Per-module detail, if you need it, is in `node_modules/kiss-ssg/AIKB/`.

Use a dedicated `folders.src`, normally `./src`, never the project root (`./`).
Read the folder-safety rules in `GUIDE.md` § Cleaning the build folder before overriding paths: output must
be separate from every configured content folder, including helpers and AIKB.
The constructor rejects overlap before touching files, even with `cleanBuild: false`.

Treat an output collision warning as a configuration issue: remove the duplicate static file or generated writer deliberately. Generated output takes precedence over later asset copies; cleanup respects the last successful writer.

During development, use the installed watcher contract: asset additions and deletions are reconciled, configured content outside `src` is watched, and intentionally empty saves take effect after a short grace period. Restart when changing the build script or a cached imported module.

### 4. Copy an exemplar by shape

`node_modules/kiss-ssg/examples/README.md` lists fifteen runnable sites in two tiers. Pick the one whose _situation_ matches and copy its structure — its folder layout, its script shape, its controller pattern — never its content.

| Shape                                                                      | Exemplar                                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| One build per edition/season/version, each into its own folder             | `node_modules/kiss-ssg/examples/7-versioned-outputs/router.js`                                                            |
| Pages fanned out from data you do not control, validated in the controller | `node_modules/kiss-ssg/examples/8-data-fed-site/router.js`                                                                |
| A v1 project being moved to v2                                             | `node_modules/kiss-ssg/examples/9-migrated-from-v1/router.js` — and use the `kiss-site-migrate` skill instead of this one |
| A blog, a news or events section — anything dated, paginated or tagged     | `node_modules/kiss-ssg/examples/11-blog/` — also the exemplar for five of the eight decisions in step 5 below             |
| Content the owner keeps as a spreadsheet, a recipe, a code sample          | `node_modules/kiss-ssg/examples/15-partial-transforms/` — its own file type through `config.transforms`                   |
| A single narrower question (which call, which option, which helper)        | Examples 1–6, 10 and 13–15, the feature reference                                                                         |

The same table read by **router shape** — how much a site has had to split up, which is the other
axis `examples/README.md` indexes. An agent arrives at one example rather than reading the set, so
pick on both axes:

| How complex is the site?                                      | Look at                                                                                                                                  |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| One file is plenty — a handful of pages, no custom helpers    | Any of examples 1–8 and 10. Every one is tier 0, and each router's header says why it was _not_ split                                    |
| It has one custom helper                                      | `node_modules/kiss-ssg/examples/9-migrated-from-v1/` — one helper, and therefore a `helpers/` folder. One is the trigger, not three      |
| A fact appears in both the markup and the feed or the JSON-LD | `node_modules/kiss-ssg/examples/11-blog/` — a `config/` seam, earned by duplication rather than by length                                |
| It teaches kiss a file type of its own (`config.transforms`)  | `node_modules/kiss-ssg/examples/15-partial-transforms/` — tier 0 plus `transforms.js` beside the router, so the transforms can be tested |
| Several custom helpers of different kinds                     | The same shape, one module per kind — `llms.txt` § The build script. No shipped example is that big                                      |

Run the exemplar before you change anything, so you know what its output and exit code are meant to look like. Example 8 exits 1 on purpose.

### 5. Write the build script

Call it `router.js`, at the project root, and point `package.json`'s `main` at it. Its `build` and `dev` scripts are `kiss-ssg build` and `kiss-ssg dev`, which run `router.js` by default, and `check` and `aikb` sit beside them (`kiss-ssg check router.js`, `kiss-ssg aikb router.js`). An installed kiss-ssg that does not know the commands is an older one: `npx kiss-ssg build --help` answering `unknown command` means upgrade first (`npx kiss-ssg@latest upgrade`). `router.js` uses `import` and top-level `await`, so `package.json` needs `"type": "module"` — `npm init -y` writes `"commonjs"`, and a starter from `npx kiss-ssg init` already has all of this. `node_modules/kiss-ssg/llms.txt` § The build script is the contract — read it, because it carries the yes/no triggers for extracting `helpers/` and `config/` and this is only the summary: the file is a router (config, the `.page()`/`.pages()`/`.scan()` table, the terminal chain, `await kiss.complete()`) — note that it does **not** register helpers: kiss imports `config.folders.helpers` and calls its `registerHelpers` export itself. A site earns a **`helpers/` folder beside `router.js`** — not under `src/` — the moment it has its **first** custom helper, one not three, because a helper inside `router.js` cannot be imported and so cannot be tested, which is as true of the first as of the fourth. `config.folders.helpers` defaults to `./helpers`, kiss registers what its `index.js` exports, and in dev an edit to that **entry** re-imports and re-renders (a module the entry imports cannot be evicted from the ESM cache, so kiss asks for a restart instead of pretending the edit landed). Keep it out of `src/`: `src` is watched for content, and a module in any folder under it that is not one of the six derived ones triggers a whole-site replay that cannot pick the edit up. The same goes for the `config/` module a site earns the moment one fact appears in both the markup and the JSON-LD. The two triggers are independent: a site can have `config/` and no `helpers/`.

Name it `router.js` from the first commit even while the whole site fits in that one file. A site at tier 0 is not a site that got it wrong — splitting a 120-line router makes it harder to read — but renaming the file later silently orphans whatever names it: a CSS toolchain's source globs, `package.json`, the host's build command, a `npx kiss-ssg check <script>` invocation. None of those fails loudly. The name costs nothing now and is a grep-the-repo job later.

End the build with `await kiss.complete()` — written as its own statement after the chain, in dev as well as in a build, with no `.catch` and no failure reporter: `kiss-ssg build` and `kiss-ssg dev` print every entry of `err.failures` and set the exit code themselves. Every example's `router.js` has this shape (`node_modules/kiss-ssg/examples/1-scan/router.js` is the shortest, and a starter from `npx kiss-ssg init` already has it). Do not wrap it in `if (!dev)`: awaited in dev it resolves after the first build and the server keeps serving, while behind the guard a dev server that cannot bind its port exits 0 instead of 1. Pass no `dev` key to `new Kiss` and parse no `--dev`: the command that ran the script is the mode. A choice that depends on the mode, such as a build folder or `cleanBuild`, reads `Kiss.mode` (`'dev'` or `'build'`) before `new Kiss`. The recipe is `GUIDE.md` § The build script; running code is `node_modules/kiss-ssg/examples/9-migrated-from-v1/src/pages/await-complete.hbs` (its README indexes the recipes by built page name).

If the site will be handed on — to a colleague, or to you in two years — record its knowledge base once it builds green: `npx kiss-ssg aikb <site-script>` (documented in `node_modules/kiss-ssg/llms.txt`) runs the build staged and discarded, publishes nothing, and writes `AIKB/site-map.md`, `AIKB/site-map.json` and `AIKB/last-build.json` — the pages, models, controllers, partials and pipeline steps the build actually saw — into `config.folders.aikb` (default `./AIKB`). Commit that folder. It takes no change to the build script, a failed build is refused, and recording once is what opts the site in: from then on `kiss-ssg check` diffs against the record by default, and the sibling `kiss-memory` plugin's skills read it back as a briefing and as the baseline for a piece of work.

Nine decisions to make while the views are still being written — things each site settles once, as distinct from the five working **habits** in `llms.txt` § Building a site well (never hand-write an internal URL, repeated content is data, never invent a fact about the business, `check` is the bar, record the knowledge base), which apply throughout and are not repeated here. Five of the decisions — linking by identity, page `id`s, `.robots()`, `.feed()` and `aliases` — run together in `node_modules/kiss-ssg/examples/11-blog/`, which is the exemplar to read for them; two more, `links.canonical` and `links.trailingSlash`, are statements about the host that example 11 leaves at their defaults, one is where each page's own content sits in the layout, and the last is which file each piece of content lives in (`node_modules/kiss-ssg/examples/15-partial-transforms/`):

- **Link between pages by identity, never by a typed path.** `{{link "about"}}` is root-relative (`/about.html`, or `/about/` on an `extensionLess` site), `{{link "about" absolute=true}}` is the absolute URL an `og:url` or a feed needs, and `{{link "about" canonical=true}}` is the pretty form the sitemap and `{{canonical}}` emit. A typed `/about.html` is a guess about `extensionLess`, `path` and `slug`; `{{link}}` renders the path the build actually wrote, and an id no page claims fails the build naming the id and the view that asked. A site served from a path prefix (`siteUrl: 'https://example.com/docs/'`) writes `absolute=true` on every internal link, because a root-relative `/about.html` is the origin's page, not the site's; the check reports each one it misses as a broken link.
- **A host that serves pretty URLs wants `links: { canonical: true }` set once.** If the site is not `extensionLess` and the host 301s `/about.html` to `/about`, every bare `{{link}}` ships a redirect hop, and `canonical=true` at each call site is a rule nothing enforces — forgetting it once is invisible in dev and wrong only on the deployed site. Set the config key instead; a per-call `canonical=false` still opts one link back out, and `canonical` with `absolute=true` gives the absolute pretty URL. (`extensionLess: true` solves it too and is better on a greenfield site, but it changes every output path, so on an existing site it is a migration with `aliases` attached, not a flag.)
- **Every page already has an `id` to be linked by** — the view's route without its extension (`about.hbs` → `about`, `blog/listing.hbs` → `blog/listing`), and for a `.pages()` fan-out item `<view route>/<slug>` (or `<registration id>/<slug>` when the registration sets one). Set an explicit `id` where one view is rendered twice — a paginated listing at `/blog/` and `/blog/page/2/` — because two pages arriving at one default id both withdraw from it and neither can be linked until you name them. **A site where many pages share views** (a catalog that picks the view per item, pagination throughout) sets `ids: 'path'` in the config from the start: every page's default id is then where it is served (`c/acute.html` → `c/acute`), and none needs an explicit one. Choose it before the first `{{link}}`, since switching later changes ids (GUIDE.md § .pages()).
- **Chain `.robots()` beside `.sitemap()`, and let it write the `Sitemap:` line.** A hand-written `robots.txt` in `src/assets/` is the usual thing and it is almost always missing that line — this repo's own shared example fixture was, for every example that generates a sitemap. `.robots()` with no arguments writes `User-agent: * / Allow: /` plus the sitemap URL, built by the same join as every `<loc>` so it cannot drift. When to `disallow` and when to `noindex` is the `kiss-seo` skill's.
- **A site with news, posts or events gets a feed.** Put `.feed({ section: 'blog', title: 'Site — the blog' })` beside `.sitemap()` in the chain: one RSS item per page carrying a date, newest first, from the same registry the sitemap and `llms.txt` are built from, so it can never name a URL the site does not serve. `section` limits it to one top-level `path` segment; `title` is required.
- **A page you rename or move keeps its old URL.** Put the old path in that page's `aliases` (`aliases: ['/old-slug.html']`, on the fan-out **record** rather than the registration) and kiss writes the redirects into the build folder. There is no method to call — an alias is a page option. **`redirects: { format: … }` is not optional if you want a host file at all.** It is unset by default: kiss writes `<build>/redirects.json` (the host-neutral list) and **no host file**, then logs a notice telling you so. Name the host: `'netlify'` (also Cloudflare Pages), `'firebase'`, `'vercel'`, `'htaccess'`, or a writer function. It takes a **list**, so a site on Netlify previews and Firebase production sets `format: ['netlify', 'firebase']` and gets both files from one build. Getting this wrong used to be silent — `_redirects` on a Firebase site is a file nothing reads while the old URLs keep 404ing — which is exactly why the default now refuses to guess. `report().redirects.rules` carries the list as data whatever you choose.
- **Ask which host serves the site, and set `links: { trailingSlash: … }` to match — it cannot be guessed from the code.** A directory index (`slug: 'index'`, and every page under `extensionLess: true`) is served at `/courses/` by Netlify, which 301s the bare `/courses`; Firebase Hosting with `cleanUrls: true` + `trailingSlash: false` does the exact reverse. Both measured. The default `true` is Netlify's; set `false` for that Firebase shape, and the canonical, the `<loc>`, `{{link}}`, the feed and every alias target move together (`llms.txt` links each page's `.md` copy, a file the setting does not touch). Getting it wrong is invisible in dev and costs a 301 on every internal click plus a sitemap full of redirecting URLs. `{{isActive}}` is deliberately unaffected. Unsure? Deploy once and `curl -sI` both spellings.
- **Wrap each page's own content in `<main>` in the layout, and put the menus in `<nav>`.** When the build calls `.llms()`, every HTML page gets a Markdown copy beside it (`about.md`, `courses/index.md`) for agents, and `llms.txt` links those copies; a build without `.llms()` writes none. It is converted from the page's `<main>`, or from `<body>` when there is none, and every `<nav>` is dropped. A layout without a `<main>` therefore puts its header, footer and any menu not in a `<nav>` into every copy, and nothing reports it. Read one built `.md` once the first page builds. `markdownCopies: { selector: 'article' }` names a different element; `markdownCopies: false` turns copies off (GUIDE.md § Markdown copies for agents).
- **Keep prose in `.md` partials, and give content with a shape of its own a file type of its own.** A `.md` partial is compiled as a template and then rendered as Markdown, so its links are `{{link "id"}}` like everywhere else, and it can read the page's model and call a partial (`{{> "callout" tone="warn"}}`, with a blank line before and after the call). A price list the owner keeps in a spreadsheet, a recipe, a code sample: keep it as its own file (`prices.csv`) and teach kiss the extension once in `config.transforms`, rather than retyping it as markup in a view that drifts from the source. Put the transforms in a module beside `router.js`, where they can be tested. `node_modules/kiss-ssg/examples/15-partial-transforms/` is the exemplar and GUIDE.md § Partial transforms the contract.

**The look, and the craft under it, are the `kiss-design` skill's** (build mode). It says when to bring in Anthropic's `frontend-design` skill for the visual direction, what to tell the owner when it is not installed, and how to set a look without it. Once the look is set, write it down in `BRAND.md` at the site's root, as that skill says, so the next page comes out in the same one.

**Look at what you built before you call it done.** A clean build check says the pages exist. It cannot say whether a page runs off the side of a phone. So:

- Build, and look at each page template as the [browser pass](../kiss-site-review/browser-pass.md) says: served over HTTP with the build folder as the root, at its widths. It also says which of Anthropic's `webapp-testing` skill's defaults are wrong for a kiss site.
- Press Tab once from the top of each template: the skip link should be what it lands on, and visible.
- Fix anything that overflows or breaks before the hand-over.

The full judgement pass belongs to `kiss-site-review`.

Whatever the look, keep these:

- **Never invent a fact about the business.** Write every page's words with the `kiss-writing-for-the-web` skill (build mode), which has the rule in full: a missing price, figure or testimonial is a visible placeholder in the model, never a believable guess, and every placeholder is listed for the owner at the hand-over. A design skill that asks for sample data does not change this, and a news section or blog gets no placeholder post at all.

Build every page to the domain skills, each in its build mode. They own the rules. **Open each one's `SKILL.md` before the work it covers starts**: the line beside each name below is the floor it keeps, not the skill.

- **[`kiss-information-architecture`](../kiss-information-architecture/SKILL.md)**, before the first view: the reader's tasks, the pages and sections they need, named in the reader's words, the nav, and URLs that name lasting concepts.
- **[`kiss-writing-for-the-web`](../kiss-writing-for-the-web/SKILL.md)**: the words, front-loaded and plain, and never an invented fact.
- **[`kiss-accessibility`](../kiss-accessibility/SKILL.md)**: `alt` text on every image, a visible `<label>` on every field, a skip link, visible focus, `aria-current` on the current nav link, a viewport that zooms, inputs of 16px or more, content that shows without script.
- **[`kiss-front-end`](../kiss-front-end/SKILL.md)**: the platform's own controls before any script, the hero height, named transitions, lists that work at 0 and 1, a form that says whether it sent, tables and prices that hold on a phone.
- **[`kiss-performance`](../kiss-performance/SKILL.md)**, before the layout's `<head>`: every photo through `{{image}}` (the first one with `eager=true`), `width` and `height` on every other image and `loading="lazy"` on those below the first screen, self-hosted fonts, deferred scripts, hashed assets and `host`.
- **[`kiss-seo`](../kiss-seo/SKILL.md)**: every page's own title and description, one purpose per page, and when to keep a page out of search.
- **[`kiss-design`](../kiss-design/SKILL.md)**: the look, its record in `BRAND.md`, and the craft checks under it.
- **[`kiss-legal-and-privacy`](../kiss-legal-and-privacy/SKILL.md)**, as soon as the site has a form, an embed, analytics or any third-party script: a site with a form ships from day one with a privacy page, a link to it in the footer and beside the form, and the form's line, every claim marked to confirm until the owner gives it, and an owner handout at the hand-over.
- **[`kiss-security`](../kiss-security/SKILL.md)**, once `host` is set: `securityHeaders: true` for the set-and-forget headers, and nothing stricter unless the owner chooses it.

**A video, a map, an Instagram post or a SoundCloud track is `{{embed}}`** (`{{embed "youtube" id="…" title="…"}}`; `vimeo`, `instagram`, `soundcloud`, `google-maps` with `src=`), never a bare `<iframe>`. A brief whose only third parties are embeds needs nothing more: no `config.consent` and no banner.

**A brief with analytics or an advertising tag gets `config.consent` from the first build.** Declare each service in `config.consent.services`, its embeds included; the name picks a preset (`gtm`, `gtag`, `youtube`, `vimeo`, `google-maps`, `instagram`). In the layout, put `{{consentHead}}` straight after the two meta tags, `{{consentBanner}}` first in `<body>` and `{{consentSettings}}` in the footer. Load each service with `{{consentScript}}` or `{{embed}}`, never a bare `<script>` or `<iframe>`. Give the site a page with the id `cookies` holding `{{consentTable}}`: the banner links it, and a build without it fails. Put `{{consentRecord}}` on the privacy page and set `ui.history` to its id, so a visitor can see their own choices from the settings dialog. `node_modules/kiss-ssg/examples/14-consent/` is the exemplar, and GUIDE.md § Cookie consent the reference. Which category each service belongs in, what it stores and what records the owner keeps are [`kiss-legal-and-privacy`](../kiss-legal-and-privacy/SKILL.md)'s: open it before writing the block.

Three mistakes real consumer sites made, all of which passed review before they bit:

- **A chain that ends at `.generate()` settles nothing.** It exits 1 with `built without complete()`, and no redirects, link check or audit ran. Page failures surface only through `complete()`'s rejection, so end the script with `await kiss.complete()`.
- **Registering helpers on the global `handlebars` module renders nothing, silently.** Handlebars is per-instance in v2 — use `kiss.handlebars`. The symptom is an empty element where content should be, with a green build and no warning; nothing will tell you.
- **Two pages claiming one output path fail the build** (`Page already processed`). If two sources can produce the same slug, dedupe before registering — do not rely on the engine to pick a winner.

### 6. Build, then verify

Build it, then run the `kiss-build-check` skill (`/kiss-ssg:kiss-build-check`), or where skills are not available, `npx kiss-ssg check <site-script> --summary` directly. Do not declare the site done until it reports `ok`. A build you have not verified is a build you have not finished.

Read that check's `broken link:` lines too: they are how you confirm the scaffolding's internal references actually resolve. A `{{link}}` cannot be wrong without failing the build, so anything listed there is a path something typed by hand — fix it in the template or the model that wrote it. It is a finding, not a failure, so it never shows up in the exit code.

Before calling a new site ready to launch, run the `kiss-site-review` skill, or where it is not available, at least fix the `audit` lines the same check prints: the check's `audit` findings (titles, descriptions, `og:image`, favicon, a 404 page) are cheapest to fix while the layout is still being written.
