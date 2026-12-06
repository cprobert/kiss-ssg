# kiss-ssg guide

The library reference: every method, option and helper, for a person reading or hand-editing a kiss site. If you are starting a site, start with the [README](README.md) — it sets up a coding agent to write this for you. An agent reads the same contract in [`llms.txt`](llms.txt).

## Types

TypeScript declarations ship with the package, generated from the JSDoc in the engine — so a plain-JavaScript site gets completion, hover docs and checking from `// @ts-check` alone, with no TypeScript of its own and no `@types/` package to install:

```js
// @ts-check
import Kiss from 'kiss-ssg'

/** @type {import('kiss-ssg').KissConfigInput} */
const config = { siteUrl: 'https://example.com', cleanBuild: 'atomic' }

const kiss = new Kiss(config)
```

The same applies to `PageOptions`, `PagesOptions`, `KissController` (a controller function), `BuildError` (the error `complete()` rejects with, carrying `err.failures`) and `BuildReport` (what `.report()` returns).

The package's `exports` map has one `.` entry, resolving `types` → `./types/kiss.d.ts` and both `import` and `require` → `./lib/kiss.js`. `require('kiss-ssg')` returns the `Kiss` class itself, so each named export (`utils`, the redirect and cache-header renderers, `splitDocument`, `parseHtml`, `findTag`) is also a static on the class: a CommonJS build script writes `Kiss.utils.toSlug(slug)` where an ES module imports `{ utils }`. Also exported: `KissConfig` (the resolved config a view sees), `KissFolders`, `PageOptionsPatch` (what a controller returns), `BuildData`, `BuildFailure`, `BuildPage`, `BuildAsset`, `BuildReportFailure`, `SitemapOptions`, `SitemapUrl`, `LlmsOptions` and `WatchOptions`. Arbitrary keys are allowed on the config and on page options — they reach the template — so only the documented keys are checked; `folders` is closed, so a misspelled folder name is an error.

## Usage

### The build script

Call it `router.js`, at the project root, and point `package.json`'s `main` at it; its `build` and `dev` scripts are `kiss-ssg build` and `kiss-ssg dev`, which run `router.js` by default. It is a router: the config, the `.page()`/`.pages()`/`.scan()` table, the terminal `.generate()`/`.sitemap()`/`.llms()`/`.feed()`/`.robots()` chain, and and `await kiss.complete()`. Custom helpers need no line here — kiss imports `config.folders.helpers` (`./helpers` by default) and calls its `registerHelpers` export itself. Helper bodies, the facts a site states in both its markup and its JSON-LD, and the completion callbacks once they outgrow a few lines all belong in modules beside it.

How much is extracted follows what the site has earned, not the size of the file. **File length is never the trigger** — a long router is a symptom worth looking at, not a reason to split. `helpers/` is earned by the site's **first** custom helper (one, not three and not a proportion of the file: a helper inside `router.js` cannot be imported, so it cannot be unit-tested, and that is as true of the first as of the fourth); `config/` is earned the moment one fact appears in both the markup a visitor reads and the JSON-LD or feed a machine reads. Each trigger is a yes/no question on purpose, because a threshold you have to adjudicate is one two readers answer differently. The tiers in full, the reasons, and the three mistakes the shape invites are under **The tiers, in full** below — chief among them that renaming an existing build script to `router.js` silently orphans whatever names it, from `package.json` to a CSS toolchain's source globs.

Pages are registered three ways:

- `.page()` — one page
- `.pages()` — one view, many pages, from an array
- `.scan()` — every `\*.hbs` under the pages folder you have not already registered (a `.page()` earlier in the chain wins, so no view is built twice)

Those are the registration methods, not the whole API — a build script also ends in the terminal chain (`.generate()`, optionally `.sitemap()`/`.llms()`/`.feed()`/`.robots()`, then `.complete()`), and **`.complete()` is the one that decides whether the build passed**. The simplest usage is `.scan()`, which scans your pages folder for `\*.hbs` files and writes them to the build folder:

```js
import Kiss from 'kiss-ssg'

const kiss = new Kiss()
kiss.scan()
kiss.generate()

await kiss.complete()
```

**The last line is not optional, and leaving it off is the most expensive mistake on this page.** `.complete()` waits for everything queued, settles the build (redirects, cache headers, the link check, the audit, the report) and rejects with an `AggregateError` carrying every failure — that rejection is what makes a broken build fail a deploy. Without it nothing is settled: up to 2.17 a page whose partial was missing printed its error, was left out of the build, and **the process still exited 0**, so a deploy step that checks the exit code published the site with the page gone. From 2.18 a script that ends without settling a build says so (`./public was built without complete(), so nothing was settled`) and exits 1, and removes a staging folder nothing promoted. That catches a script that ends by itself; one that calls `process.exit()` skips it, and `kiss-ssg build` (below) reports a script that exited 0 having settled nothing. See **Reading a failure** below for `err.failures` and `err.report`.

**`npx kiss-ssg build [script] [args…]` runs the script for you** and exits with its verdict: it prints one line per `Kiss` instance on stderr (`ok ./public (build) — 6 pages, 0 failed, 2 assets, 153ms`, and under a failure one line per failed page, naming it and nothing else, the message having been logged once by the build), and exits 1 if any build failed, the script exited non-zero, or it settled nothing. The script is `router.js` when none is named; everything after it goes to the script (`npx kiss-ssg build router.js production`). A word before the script that is not an option is the script, so `kiss-ssg build production` is an error that tells you to name it first, and `kiss-ssg build --atomic` is an error that says to write `kiss-ssg build router.js --atomic`. The command tells the build what it is through a preload, not an argument, so a script need not read `process.argv` to learn the mode: **`Kiss.mode`** is `'build'` under `kiss-ssg build`, `'check'` under `check`, `aikb` and `images`, and `null` under a plain `node router.js`. A script's own `dev` key and the command can disagree, and kiss refuses to guess: under `kiss-ssg build` a script that passes `dev: true` throws before any folder is touched (`kiss-ssg build: router.js passes dev: true, so nothing was built`), and under `check` it is forced off silently, since a check publishes nothing. A script that does not pass `dev` is left to the mode.

**`npx kiss-ssg dev [script]` builds, serves and watches.** It takes the script the way `build` does and nothing else (`--help` only), runs it with `Kiss.mode` `'dev'` and `dev: true`, and Ctrl-C stops it and everything it started, exiting 0. The command owns what must outlive a restart: the HTTP and livereload servers (the child asks for them, so a port in use is a failed bind as before), and the watch on the script. The child owns the build, the watch on `src`, assets and helpers, and the pipeline's `watch` processes. **Only an edit to the script restarts the session** (a module the script imports does not): the command stops the child, starts a new one over the same build folder without emptying it, and the browser's page and livereload socket never drop.

| The edited script…                           | The served folder                                                                         | Reload |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | ------ |
| fails to load, or throws before pages render | Untouched: the last build, whole                                                          | No     |
| runs, and every page renders                 | The new build                                                                             | Once   |
| runs, and some pages fail                    | Mixed: new files for the pages that rendered, the previous file for each page that failed | No     |

After the script has exited the command says so, still serves what it served and waits for an edit to the script: `kiss-ssg dev: router.js exited (code 1). Still serving ./public at http://127.0.0.1:3001.` A child that is alive with a failing page rebuilds on every source change, as in any dev session. A restart that changes the port or folder closes the old servers and says so. Output of a page the edit removed stays in the folder until the next `kiss-ssg dev` or `kiss-ssg build`. Run as `node router.js`, a dev script starts its own servers and watches itself exactly as before.

**Moving an existing script to the commands.** A script that still computes its own `dev` from `process.argv` keeps working: the command passes its arguments through (`kiss-ssg dev router.js --dev`), and an explicit `dev` that contradicts the command is refused rather than overridden (`dev: false` under `kiss-ssg dev`, `dev: true` under `kiss-ssg build`). To drop the key, make one edit with two parts: remove `dev` from `new Kiss`, **and** move every choice the script made from that flag (the build folder, `cleanBuild`, a dev lock) to `const dev = Kiss.mode === 'dev'`, read before `new Kiss`. Removing the key alone is unsafe: a script that chose `./public` against `./.kiss-dev` from its flag would then serve a dev build from the folder that is deployed. Delete a failure reporter (any `.catch` on `complete()` that only prints `err.failures`) in the same edit, since the command reports the failures and sets the exit code; the script then ends with `await kiss.complete()`. Run as plain `node router.js`, such a script still exits 1 on a failed build, but Node prints the rejected `AggregateError` with its stack; a `.catch` that prints `err.message` and sets `process.exitCode = 1` is what makes that run read well.

**Note**: kiss will generate the default folders for you when you first run the script. You can override the folder locations by passing a config to the kiss constructor.

The default config options are:

```js
{
  dev: false,
  verbose: false,
  cleanBuild: true,
  extensionLess: false,
  ids: 'view',
  sass: { includePaths: [] },
  fetch: {
    headers: {},
    timeout: 10000,
    retries: 0,
    cache: false,
    maxBytes: 5e7
  },
  assets: {
    hash: false,
    version: null,
    minify: true,
    purge: null,
    images: {
      widths: [480, 768, 960, 1440, 1920],
      formats: ['avif', 'webp'],
      quality: { avif: 50, webp: 75, jpeg: 80 },
      cache: '.kiss-cache/images'
    },
    pipeline: []
  },
  markdown: {
    html: true,
    xhtmlOut: true,
    breaks: false
  },
  transforms: {},
  links: {
    check: true,
    canonical: false,
    trailingSlash: true,
    hostServed: []
  },
  host: null,
  redirects: {
    format: null
  },
  cacheHeaders: {
    format: null
  },
  securityHeaders: false,
  audit: {
    check: true,
    ignore: [],
    privacyPage: null
  },
  markdownCopies: {
    write: 'llms',
    selector: 'main'
  },
  packages: {
    format: 'imscp',
    dir: 'packages',
    title: null,
    only: null,
    schemas: false
  },
  consent: null,
  embeds: null,
  port: 3001,
  livereloadPort: 35729,
  devHost: '127.0.0.1',
  folders: {
    src: './src',
    build: './public',
    assets: './src/assets',
    layouts: './src/layouts',
    pages: './src/pages',
    partials: './src/partials',
    models: './src/models',
    controllers: './src/controllers',
    aikb: './AIKB',
    helpers: './helpers'
  }
}
```

Partials can be `.hbs` or `.html`, both compiled as templates; `.md`, compiled as a template and then rendered as Markdown; or `.txt`, which is shown as text and never compiled. A site can add its own extensions (see [Partial transforms](#partial-transforms)). Two files that give one name, such as `nav.md` and `nav.hbs`, fail the build. See `.registerPartials()` under **Other methods**.

| Option         |                                     Default                                     |                                                                                                                                                                                                                                                                                                                                                            Purpose                                                                                                                                                                                                                                                                                                                                                            |
| -------------- | :-----------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| dev            |                                      false                                      |                                                                                                                                                                                                                                                   Dev mode will start a local live-reload server and rebuild on file change. Model and controller changes are picked up too: a rebuild re-runs models and controllers, and edited controller files are reloaded from disk.                                                                                                                                                                                                                                                    |
| verbose        |                                      false                                      |                                                                                                                                                              Enables additional output on the terminal, when set to true. The resolved config is printed too, with each `fetch.headers` value shown as `'[redacted]'` (or as it is when `undefined`, `null` or empty, so an unset environment variable shows) and the header names kept; any other secret you put in the config is printed as it is, so leave `verbose` off where the log is shared, such as CI.                                                                                                                                                              |
| cleanBuild     |                                      true                                       |                                                                                                                                                                                                                                       `true`, `false` or `'atomic'`. `true` empties the build dir — in the constructor, before anything is rendered. `'atomic'` builds into a staging folder and swaps it in only when `complete()` resolves. See **Cleaning the build folder** below.                                                                                                                                                                                                                                        |
| extensionLess  |                                      false                                      |                                                                                                                                                                                                                                                                                      When `true`, a non-index page builds to `<path>/<slug>/index.html` instead of `<path>/<slug>.html` — a URL like `/about/` instead of `/about.html`.                                                                                                                                                                                                                                                                                      |
| ids            |                                     'view'                                      |                                                                                                                                                                                                                                      What a page's default `id` is: its view's route (`'view'`), or where it is served (`'path'`): `.html` and a trailing `/index` removed, so `c/acute.html` is `c/acute` and the home page is `index`. Site-wide, never per page ([.pages()](#pages))                                                                                                                                                                                                                                       |
| sass           |                             `{ includePaths: [] }`                              |                                                                                                                                                                                                                                                                                                         `includePaths` is passed to sass as `loadPaths`, so `@use`/`@import` can resolve from those directories too.                                                                                                                                                                                                                                                                                                          |
| fetch          |                                    see below                                    |                                                                                                                                                                                                                              The policy for `http(s)` models: `headers` sent with every request, `timeout` in ms, `retries` after a network error or a 5xx, `cache` (`false`, or a directory to cache successful bodies in), and `maxBytes`, the largest body read. See **Remote models** below.                                                                                                                                                                                                                              |
| assets         |                 `{ hash: false, version: null, pipeline: [] }`                  |                                                                                    Cache busting for the files copied into the build, plus the external commands run before the copy. `hash: true` renames every emitted `.css`/`.js` to carry a content hash; `version: '1.4.5'` renames nothing and makes `{{asset}}` append `?v=1.4.5`; `minify: true` (the default) minifies every copied `.css`/`.js` outside dev (see **Minified assets**); `pipeline` is an ordered list of `{ name?, run, watch?, cwd?, outputs? }` steps. All off is today's build, unchanged. See **Cache-busting asset URLs** and **An asset pipeline** below.                                                                                     |
| links          |    `{ check: true, canonical: false, trailingSlash: true, hostServed: [] }`     | The broken-internal-link scan, and what `{{link}}` emits. `check: true` scans every written page for internal references that resolve to nothing and reports them as `report().links` — advisory, never changing `ok` or the exit code. `canonical: true` makes a bare `{{link}}` emit the extension-less form (`/about` rather than `/about.html`) for a host that serves it, with the per-call `canonical=` hash still overriding. `trailingSlash: false` drops the slash from a directory index (`/courses`) in every URL kiss emits, for a host that serves the bare form; `hostServed` lists paths the host serves that no build writes. See **Host URL policy**, **Broken internal links** and the `link` helper below. |
| redirects      |                               `{ format: null }`                                |                                                                                                                                                                                                               How page `aliases` are emitted. `redirects.json` is always written when a page has an alias; `format` names the host files beside it (`'netlify'`, `'firebase'`, `'vercel'`, `'htaccess'`, `'none'`, a writer function, or a list of those). Unset writes no host file. See **Redirects** below.                                                                                                                                                                                                                |
| audit          |                `{ check: true, ignore: [], privacyPage: null }`                 |                                                                                                                                                 The launch-readiness audit: whether the built site looks finished (titles, descriptions, `og:image`, alt text, headings, a favicon, a 404 page, stray files). Advisory, reported as `report().audit`. `ignore` lists check ids not to run; `privacyPage` is the id of your privacy page when it is not the page with id `privacy` (or at `privacy.html`); `audit: false` turns it off. See **Launch-readiness audit** below.                                                                                                                                                  |
| markdownCopies |                      `{ write: 'llms', selector: 'main' }`                      |                                                                                                                                                                     A Markdown copy of every HTML page, beside it (`about.md`, `courses/index.md`), converted from the page's `<main>` (or `<body>` when it has none), and the page `llms.txt` links to. Written when the build calls `.llms()`; `true` writes them regardless, `false` never, site-wide or for one page. `selector` names a different element. See **Markdown copies for agents** below.                                                                                                                                                                     |
| packages       | `{ format: 'imscp', dir: 'packages', title: null, only: null, schemas: false }` |                                                                                                                                                                                                                                                                            Learning packages for an LMS, from the pages that name a `package`: IMS content packages, SCORM 1.2, or both. `false` turns them off. See **Learning packages** below.                                                                                                                                                                                                                                                                             |
| port           |                                      3001                                       |                                                                                                                                                                                                                                                     The port the dev server listens on (`dev: true` only). A port already in use fails the build with one message naming it — nothing can be served, so give a second site its own `port` rather than letting them clash.                                                                                                                                                                                                                                                     |
| livereloadPort |                                      35729                                      |                                                                                                                                                                                                                              The port the live-reload server listens on, and the one the injected reload script talks to (`dev: true` only). Give a second site its own value to run both at once — a clash is now logged and live reload simply switched off, rather than killing the process.                                                                                                                                                                                                                               |
| devHost        |                                   '127.0.0.1'                                   |                                                                                                                                                                                                                                     The interface the dev and live-reload servers bind to. Loopback only by default; set `'0.0.0.0'` to reach the preview from another device on your network — live reload follows the host the page was loaded from, so the preview reloads there too.                                                                                                                                                                                                                                      |
| folders        |                                    see above                                    |                                                                                                                                                                                                                                                                                                                                         A JSON object of alternative folder locations                                                                                                                                                                                                                                                                                                                                         |
| folders.aikb   |                                    './AIKB'                                     |                                                                                                                                                                                                                                       Where `npx kiss-ssg aikb` records the site's knowledge base. Source, not output: it sits outside `folders.build`, is never derived from `folders.src`, is not created until you record one, and is meant to be committed. `null` switches it off                                                                                                                                                                                                                                        |
| siteUrl        |                                    undefined                                    |                                                                                                                                                                                                                                                                                                              The site's base URL, required by `.sitemap()` (see below) and by the `canonical` / `absUrl` helpers                                                                                                                                                                                                                                                                                                              |

A key you pass explicitly as `undefined` takes its default — `new Kiss({ port: process.env.PORT })` with `PORT` unset still gets 3001, and the same holds inside `folders` and `sass`. `null` is a real value: set a folder to `null` to switch it off.

Setting `folders.src` re-derives `pages`, `assets`, `layouts`, `partials`, `models` and `controllers` from it (`${src}/${key}`), unless a given key is also set explicitly in the same `folders` object — `build` is independent and always defaults to `./public` regardless of `src`. Folder strings are normalised on the way in — a trailing slash or a backslash separator is tolerated (`'./src/assets/'` and `'.\\src\\assets'` both resolve to `'./src/assets'`).

<br />

**Note**: All config settings are available in the view under "this.config"

Each page gets its **own shallow copy** of the resolved config, so a controller that mutates `options.config` changes that page only — never the other pages, `kiss.config`, or the sitemap. Pass `config` in a page's options to override settings for that page alone (nested objects such as `folders` are shared with the global config, and kiss never mutates them).

#### The tiers, in full

Beside `build` and `dev`, add `check` and `aikb` scripts (`"check": "kiss-ssg check router.js"`, `"aikb": "kiss-ssg aikb router.js"`), so both are reachable as `npm run check` / `npm run aikb` rather than an `npx` form somebody has to remember. Name the file `router.js` from the first commit even while it is one file: renaming it later is the first of the three things that bite, below.

Each seam has **one trigger, and they are independent** — a site can reach tier 2 while its helpers are still at tier 0, and the tiers are not stages to pass through in order. Each trigger is a yes/no question with no judgement in it, deliberately: a threshold you have to adjudicate is one two readers will answer differently.

- **Tier 0 — one file.** Config, routes, the terminal chain. No custom helpers and no fact stated twice: nothing has been earned, so nothing is extracted. Most sites are born here and plenty stay. File length on its own never moves a site off tier 0 — a long router is a symptom to look at, not a trigger to act on.
- **Tier 1 — extract `helpers/`.** The moment the site has its **first** custom helper. Not three, not a proportion of the file: one. A helper that lives inside `router.js` cannot be imported, so it cannot be unit-tested, and that is true of the first one exactly as much as the fourth — testability is not a size question. The folder costs one file and one import; the migration you avoid by starting there is the expensive part. One module per _kind_ of thing (pure transformations, JSON-LD builders, anything derived from the page being rendered), each exporting a `register*Helpers(kiss)`, composed by an `index.js` that exports a single `registerHelpers(kiss)`. **You do not call it: kiss does.** `config.folders.helpers` defaults to `./helpers` beside the build script, and kiss imports that folder's `index.js` (or `.mjs`/`.cjs`) and calls its `registerHelpers` export — or its default export — itself. A site with no such folder is the ordinary case and says nothing. A folder that **breaks** — an entry that throws on import, or a registrar that throws — is a build failure named `<site helpers>`, because the alternative is every `{{helper}}` rendering as nothing on a green build. A folder whose entry exports no registrar **at all** depends on who chose the folder: if you set `folders.helpers`, that is a build failure too; if kiss defaulted to `./helpers`, it is a warning and the build continues, so a project that already had a root `helpers/` of unrelated utilities is not broken by the upgrade. Set `folders.helpers` to put it elsewhere, or to `null` if this site has none.

**It is watched in dev**, and an edit to that entry re-imports it on a cache-busted URL, re-registers, and re-renders every page — so a helper edit takes effect without a restart, the way an edited controller does; a helper the edited entry no longer registers is unregistered, and deleting the entry unregisters them all. A module the entry _imports_ is the exception: ESM has no cache-invalidation API, so busting the entry's URL does not reach `./format.js`, and kiss prints the restart notice and does **not** rebuild rather than re-rendering against the cached copy and calling it done. Keeping it out of `src` is still the better shape for everything else the build script imports (the tier 2 `config/` below included): `src` is what `.watch()` watches for content and `folders` derives exactly six folders from it (`pages`, `assets`, `layouts`, `partials`, `models`, `controllers`), so a module in any _other_ folder under `src` is none of those and every save triggers a whole-site replay that cannot pick the edit up — the module is already in the ESM cache and a replay never re-runs the build script. kiss prints a notice naming the restart rather than letting the rebuild imply it worked. Two exceptions, both because they have watchers of their own: `folders.assets` is re-copied, and `folders.helpers` is re-imported — so a helpers folder pointed inside `src` still works and is not nagged about.

- **Tier 2 — extract `config/` and the build report.** The moment one fact appears both in the markup a visitor reads and in the JSON-LD or feed metadata a machine reads (a phone number, a postal address, the social URLs), it belongs in a module the router spreads into `new Kiss()` as an arbitrary config key — which puts it on both sides at once, `{{config.business.telephone}}` in a template and `kiss.config.business` in a helper. When the `complete()` callback outgrows a few lines, it goes to its own module too; a callback passed to `complete()` is invoked with `callback.call(this)`, so it must stay a `function` rather than an arrow if it reads `this.config` or `this.report()`.

Three things that bite:

- **Renaming an existing build script to `router.js` breaks references nothing will report.** A CSS toolchain's source globs, `package.json`'s `main` and scripts, a CI or host build command, and any `npx kiss-ssg check <script>` invocation all name the old file, and none of them fails loudly when it stops matching — a Tailwind `@source` that matches nothing is scanned in silence and its classes simply stop compiling. Rename, then grep the whole repo for the old name before building.
- **Export the pure function; register a thin adapter over it.** Moving a helper into `helpers/` buys nothing if its body still lives entirely inside the `register*Helpers(kiss)` closure — it is no more importable there than it was in the router. Export `buildBreadcrumb(pageURL, model, linkTo)` and let the registered helper be the three lines that unpack `options.data.root` and call it.
- **Helpers are registered once per process, so anything they read at registration time is frozen for the whole dev session.** A watch rebuild — including the one an edit to `router.js` itself triggers — replays the recorded `.page()`/`.pages()`/`.scan()` registrations on the same `Kiss` instance; it never re-imports the build script. A helper that reads a models folder with `fs.readdirSync` as it registers will still be serving that first reading after you have edited those models, and editing a helper module has no effect at all until you restart. Read the data inside the helper, at render time, and memoise it there if the cost matters.

#### Building a site well

Five habits that separate a site that builds from a site that keeps working. They are short because
each one is checkable, and all five came from watching an agent convert a real site unaided.

- **Never hand-write an internal URL.** `{{link "about"}}` for a page, `{{asset "css/site.css"}}` for a
  file — a path you typed is a path nothing will ever check, and it breaks silently the first time a
  slug changes. **Both fail the build when they are wrong**, which is the entire reason to use them:
  `{{link}}` on an id no page claims, and `{{asset}}` on a path no `.copyAssets()` emitted. In
  **dev** each warns and carries on instead — `{{link}}` renders `#`, `{{asset}}` renders the path
  exactly as written — because the page or file you are about to add legitimately is not there yet.
  The broken-internal-link scan stays the advisory net under the hand-written references beside
  them.

  Two cases call for a hand-written internal URL. One is a build meant to be opened straight off the file system,
  where a leading slash cannot resolve: then it is `{{root}}` plus a relative path (see `asset` under
  **Helpers**, and `examples/11-blog`), and the link scan still checks it. The other is a file another
  kiss method writes — `/feed.xml`, `/sitemap.xml`, `/llms.txt` — which is not a page, so no `{{link}}`
  id names it, and not a copied asset, so `{{asset}}` does not either: write its path, as example 11's
  RSS links do, and the link scan checks that too.

- **Content that repeats is data, not markup.** The same block appearing N times with different words
  is a JSON model and one partial, not N copies. Do it while you are writing it; the second copy is
  where drift starts, and later never comes.
- **`npx kiss-ssg check <script> --summary` is the bar, and the bar is zero broken links.** "It
  renders" is not a verdict. The check publishes nothing, so there is no reason not to run it.
- **Record the knowledge base when the work closes** (`npx kiss-ssg aikb <script>`) and commit it —
  and write the _retired-feedback_ entries in `AIKB/site.md` while you still remember which decisions
  were contested and why. Nothing prompts you to do that, and it is the only thing that stops the next
  agent re-proposing what you just rejected. You will not remember tomorrow.
- **Read one example's page and its layout together**, not separately. `examples/4-layouts-and-partials/src/`
  is the smallest pair. The layout/page relationship is the one thing you cannot guess from a page
  alone, and reading them apart is how an hour disappears.

### Cleaning the build folder

`cleanBuild` decides what happens to `folders.build`, and it takes three values.

`true` (the default) empties the build folder **in the `Kiss` constructor** — before a single model has resolved or page rendered — and nothing puts it back if the build then fails. For a build folder you regenerate from scratch every time that is exactly right. For one that holds output you have already published, it is not: a re-run to fix one typo destroys the old output first, and a build that fails leaves the folder empty or half-built.

`false` never cleans; files from earlier builds stay where they are. kiss names any host file of its own that an earlier build left and this one did not write (`_redirects`, `redirects.firebase.json`, `cache-headers.json`, a cache or security block in `_headers` …) in one warning per feature, and leaves it: another `Kiss` instance may share the folder.

`'atomic'` is the safe re-run. The build goes into a staging folder beside the build folder, and the whole thing is swapped into place only when `complete()` resolves:

```js
const kiss = new Kiss({
  cleanBuild: 'atomic',
  folders: { build: `./handbooks/${cohort}` },
})
kiss.scan().generate()
await kiss.complete() // the folder is replaced here, in one step
```

Until that line, the previous output is untouched — and if any page fails, `complete()` rejects, the staging folder is deleted and the old output is still there, byte for byte. If the staging folder cannot be deleted — a Windows antivirus or indexer lock that outlasts a few retries — kiss logs one warning naming it; nothing was published from it, so delete it by hand, and the next `cleanBuild: 'atomic'` build sweeps leftovers when it starts. Everything the build writes follows the staging folder: pages, copied assets, `sitemap.xml`, and a `.copyAssets()` you aimed explicitly at the build folder. The swap itself is two renames — your old output is renamed aside, the new build is renamed into place, and the old folder is then deleted — so there is no moment where the folder is half-copied, and a failed swap puts the old output straight back. The usual reason a swap fails is on Windows: a program holding a file open in the build folder — a preview server such as VS Code's Live Server, an editor, antivirus. kiss retries for about a second and a half, then `complete()` rejects with an error naming the folder and that likely cause; the old output is left in place and the staging folder is deleted. Close the program, or serve another folder, and build again. A build killed mid-flight leaves a `.kiss-staging-…` or `.kiss-old-…` folder beside your build folder; the next build removes it and says so. Two things to know: only `complete()` promotes, so a chain that ends at `.generate()` swaps nothing in; and in `dev: true` it behaves as `true` and says so in one line, because the dev server has been serving the build folder since it started.

The staging folder is a sibling named `<build>.kiss-staging-<pid>-<random>`, and `close()` removes it. Any `cleanBuild` value other than `true`, `false` and `'atomic'` throws.

`'atomic'` is for one-shot builds: in `dev: true` it degrades to `true` (the dev server serves the build folder from the start) and logs one notice saying so. **The consequence, which is the part that bites: a dev run writes its output into `folders.build` like any other build, so if that folder is what you publish (GitHub Pages' `./docs`, a committed `public/`), one `npm run dev` leaves a dev build in the published folder** — carrying the injected livereload `<script>`, expanded rather than compressed CSS, no HTML minification, and the per-page `.json` siblings (each page's options, its model included; never `config`). Point dev at a different, git-ignored `build` folder (`build: dev ? './.kiss-dev' : './docs'`) rather than relying on remembering, and only `complete()` promotes — a chain that ends at `.generate()` never swaps anything in.
Folder safety is checked **before the constructor creates, empties, copies, or stages anything**, whatever `cleanBuild` is set to (including `false`):

- `folders.src` must be a dedicated source folder, never the working project root (`.`, `./`, its absolute path, or an alias) or a filesystem root. Use `./src` or another dedicated directory.
- `folders.build` must not be the working project root or a filesystem root, even when `src` is disabled or located elsewhere.
- The build folder must not equal or contain any configured source folder: `src`, `pages`, `layouts`, `partials`, `models`, `controllers`, `assets`, `helpers`, or `aikb`.
- The build folder must not sit inside any of those content folders either. `src` is the exception: `src/public` is allowed when it is separate from every individual content folder.

The checks cover both the configured paths and their real filesystem locations, including symlinks, Windows junctions and case differences, and missing descendants below an existing alias. A folder set to `null` is disabled and excluded; an unreadable or dangling link is rejected rather than assumed safe. Errors name the conflicting folder setting. Move overlapping inputs and output into separate folders; changing `cleanBuild` does not bypass the guard.

This protects configured source locations, not arbitrary files or custom code: validate variable output names (`./handbooks/${cohort}`) so an empty value cannot select an archive root. Pipeline commands and explicitly directed extra copies remain the site's responsibility.

**Atomic watch limitation:** `cleanBuild: 'atomic'` is supported for one-shot builds only. A non-dev `.watch()` session does not reset atomic promotion after failure: later replays can report success while the published output stays unchanged. Use ordinary watch mode for preview and a separate one-shot atomic build for publication.

### Building more than one site from one source tree

kiss has no notion of "versions" or "sites" — it is one `Kiss` instance building to one `folders.build`. That is enough to build several outputs from one shared `src/`, each frozen once and never touched again: an archive of per-intake handbooks, a menu rebuilt every season, a docs site published per release. Four things kiss already gives you, combined:

1. **One `Kiss` instance per output, `folders.build` as the discriminator.** Everything else — pages, partials, models, controllers — is shared; only the build folder differs between runs:

   ```js
   const kiss = new Kiss({ folders: { build: `./menus/${season}` } })
   ```

2. **An arbitrary config key, carried into every view.** Pass whatever varies between outputs straight into `new Kiss({...})` and read it back as `config.<key>` — it is the only thing that needs to differ in the template:

   ```js
   new Kiss({ season, folders: { build: `./menus/${season}` } })
   ```

   ```hbs
   <h1>The {{config.season}} menu</h1>
   ```

3. **`folders.assets: null` plus an explicit `copyAssets(src, buildDir)`** when each output must own its assets outright, rather than sharing a folder kiss would otherwise keep re-copying from:

   ```js
   const kiss = new Kiss({ folders: { build: menuDir, assets: null } })
   kiss.copyAssets('./shared/assets', menuDir).scan().generate()
   ```

4. **`cleanBuild: 'atomic'`**, so a re-run that fixes a typo in this output can never destroy — or half-build — an output already published (see **Cleaning the build folder** above).

The one thing kiss cannot validate for you: the value that becomes `folders.build` is yours before it ever reaches the constructor. Check it looks like a slug — not empty, no `..`, no path separators — before building, since an empty or malformed value resolves against the parent of every output you have already published, not just the one you meant to build.

See `examples/7-versioned-outputs/router.js` for a full runnable version: one seasonal menu per season, each with its own copied assets, plus a small second build that lists every season folder found on disk. `examples/` ships in the published package, so `node_modules/kiss-ssg/examples/README.md` is a copy you can run without cloning the repo. Examples 1–6 and 10 are the feature reference, one idea each; 7–9, 11 and 12 are exemplars — whole sites to copy by shape: versioned outputs, a data-fed site with one broken record, the v1 → v2 migration recipes, a blog with pagination, tag pages, a feed, a generated `robots.txt` and a redirect, and a single-file page converted into a kiss site. Each example is a site in its own folder with its own `router.js`, run from that folder the way a real site is. Every example builds and exits by default (`npm run eg1` … `eg11`); run `npx kiss-ssg dev` from the example's folder to preview examples 1–6, 8, 9, 10 and 11 as a live dev server instead (7 takes a season slug and has no preview, and 8 exits 1 by design).

### Remote models

A model can be a URL, and `config.fetch` is how you make that usable against a real API. It applies to every `http(s)` model of that site (it is per instance — there is no per-page override):

```js
const kiss = new Kiss({
  fetch: {
    headers: { Authorization: `Bearer ${process.env.API_TOKEN}` },
    timeout: 15000,
    retries: 2,
    cache: './.kiss-cache/fetch',
  },
})
```

- **headers** — sent with every URL-model request. This is where an API token or an `Accept` header goes. Keep the token itself in an environment variable, not in the config you commit. Templates and controllers see the header names with every value reading `'[redacted]'` (`{{config.fetch.headers.Authorization}}` renders `[redacted]`), except one that is `undefined`, `null` or empty, which reads as it is; only the fetch itself sends the real values. With any header set, a redirect to the same origin is followed (at most 5 times) and a redirect to another origin fails that model, so a token never reaches a host you did not name: fetch the final URL directly, or remove the header. With no headers, redirects are followed as the fetch does.
- **timeout** — milliseconds, per attempt, covering the response's headers and its body; `0` turns the timeout off. The attempt is aborted and that page fails, naming the URL and the timeout. It defaults to 10 seconds: an API that accepts your connection and then goes quiet, before or after its headers, no longer hangs your build for ever.
- **retries** — extra attempts, a whole number of 0 or more, after a network error or a 5xx, with a short backoff. A 4xx is never retried: the server has already told you the request itself is wrong, so asking again only risks locking a key. If every attempt fails, the error says how many were made.
- **cache** — `false`, or a directory. A successful body is written there under a hash of the URL **and** the headers you sent (a different token is a different entry), and every later build reads the file instead of fetching: later in the same build, on the next `dev`/`.watch()` rebuild, and in tomorrow's build in a new process. That is what stops a watch rebuild paying a network round trip for every remote model, and it lets you build offline. An error response is never cached. A cache folder that cannot be written is a warning, not a failure: the model is used and the next build fetches again. There is no expiry — delete the directory (or one file inside it) when you want fresh data — and it is build output, so add it to `.gitignore`. Ignore that folder alone, never the whole of `.kiss-cache/`: the image encode cache beside it (`.kiss-cache/images`, under **Responsive images**) is committed.
- **maxBytes** — the largest body read, in bytes; `0` reads any size. It defaults to 50,000,000 (50 MB). A larger body fails that page, naming the URL and the setting, and is not retried: a `Content-Length` over the limit is refused before the body is read, and an undeclared one is stopped on the byte that crosses it. The timeout alone does not bound a body: a fast server sends a great deal in 10 seconds.

Each of the five is checked when `new Kiss` runs. A `retries`, `timeout` or `maxBytes` given as a string of digits, which is what an environment variable is (`timeout: process.env.TIMEOUT`), is read as the number; one that is not a number of the right shape (`Number(process.env.RETRIES)` with the variable unset is `NaN`, `'5,000'` is not digits), `headers` that is not a plain object (a `Headers` instance or a list of pairs is refused), a `cache` that is neither a folder nor `false` (`null` and `''` are refused), or a `maxBytes` that is not a whole number of 0 or more stops the build with a message naming the setting, never its value. A URL that cannot be parsed, or that holds `user:pass@`, is refused before any request is made. A failure kiss has no safe words for ends `→ an error kiss cannot describe (<name>)`: the error's name is kept, and nothing of its text.

```
.kiss-cache/fetch/
```

A cached model is a build input, exactly like a `.json` file in your models folder: what is in that directory is what your site is built from. A response with a non-2xx status fails that page: an error body is never used as the model, and never cached.

A credential belongs in `headers`, not in the model URL. Wherever kiss records or prints a model URL — the site map and `last-build.json` that `kiss-ssg aikb` writes into your committed `AIKB/` folder, `kiss-ssg check`'s output, a log line, an error message — it drops any `user:pass@` and the fragment, and replaces every query value with `[redacted]`, keeping the names: `https://cdn.example.com/entries?access_token=SECRET&type=course` is shown as `https://cdn.example.com/entries?access_token=[redacted]&type=[redacted]`. A URL the platform cannot parse is shown with everything between its scheme and its last `@` dropped and its query cut to `?[redacted]`, or as only its scheme and `[redacted]` when that `@` comes after a `?` or `#`. The request itself, the cache entry, and the `id` that `.generate()`, `.complete()` and `.getModelByID()` give back to you all keep the URL as you wrote it. A secret in the URL's path cannot be told from a path segment and is recorded as written, so put a credential in `fetch.headers`. Two URL models that differ only in a query value share one row of the site map.

### Assets

Any static files you have in the assets directory will be copied to the build directory

#### Minified assets

Outside dev, every `.css`, `.js` and `.mjs` the copy writes is minified in place, with terser and clean-css, the same minifiers that already minify each page's inline CSS and JS. It happens before the file is hashed, so a hashed name changes exactly when the served bytes do. Three kinds of file are left as they are:

- a `*.min.css` or `*.min.js`, already minified;
- a Sass compile, which is already `compressed`;
- a file the minifier cannot read, which is copied unchanged with a warning naming it. The build does not fail. A stylesheet that uses native CSS nesting is one: clean-css does not understand nesting, so rather than drop the nested rules kiss ships that file as it was written.

**A page that loads its own file with `integrity="sha384-…"`** names the hash of the bytes you wrote, and minifying (or purging) changes them, so a browser would refuse the file. The build checks each such reference against the file it wrote, and fails on a mismatch, naming the page. Name the file `*.min.js` or `*.min.css` so it is copied as written, set `assets: { minify: false }`, or take the hash of the file the build writes. This check, and the list of files a [learning package](#learning-packages) carries, are taken from each page as kiss wrote it: shape a page's HTML in its templates, partials, helpers or controller, not by rewriting the file in a `generate()` callback.

`assets: { minify: false }` turns it off. Minifying is cheap and never makes a file bigger: kiss keeps the original whenever the minified file is no smaller. What it saves depends on the file. On the fleet's sites, measured after Brotli, an unminified script or stylesheet came out about 17% smaller, and one already minified about 1–2%. Removing unused CSS and JavaScript saves far more: see **Purged CSS** below, and the `kiss-performance` skill's recipes for JavaScript.

#### Purged CSS

A framework's stylesheet copied whole (Bootstrap, Foundation, Bulma) is mostly rules no page uses. On one measured site, Bootstrap's CSS was 94% unused. Name it, and kiss removes those rules once every page is written:

```js
new Kiss({
  assets: {
    hash: true,
    purge: {
      files: ['css/bootstrap.css'], // as a template asks for it
      safelist: ['show', 'active', 'in', 'collapsing', /^modal/], // classes a script adds
    },
  },
})
```

At the settle, kiss runs [PurgeCSS](https://purgecss.com) over each named stylesheet against **the HTML this build wrote**, so every class a page carries counts, whether it came from a template, a model, a helper or a partial. It also reads the build's own `.js` files (`scripts: true`, the default), for the class names a script adds. A purged stylesheet is minified again (`assets.minify`). Under `assets.hash` it is re-hashed, and every page that linked the old name is rewritten to the new one, before the link scan, the audit, the cache headers and the report run. Nothing else in the build has to know.

What counts as used:

- **Every class a page's `class` attribute holds, exactly as written.** Tailwind's names survive whole: `md:hover:bg-ink-900/80`, `min-h-[60vh]`, `[&_p]:mb-6`, `p-1.5`. Before 2.14 they were split on `/ [ ] . :` and removed ([#78](https://github.com/cprobert/kiss-ssg/issues/78)).
- **Every word in the pages and scripts**, with any bracketed part kept whole, for a class a script adds by name (`classList.add('open')`).
- **A rule on a state a script flips is always kept**, whatever the markup holds now: `[aria-expanded="true"] .chevron` stays on a page whose button says `false`. The attributes are `aria-busy`, `aria-checked`, `aria-current`, `aria-disabled`, `aria-expanded`, `aria-hidden`, `aria-invalid`, `aria-pressed`, `aria-selected`, `disabled`, `hidden` and `inert`.
- **A rule whose selector is pseudo-classes or pseudo-elements alone is always kept**: `:focus-visible { outline: … }`, `::selection`. PurgeCSS removes these on its own (`AIKB/upstream.md`), which took every keyboard focus ring off one site.

A selector goes when any part of it names something no page or script has: `.card .title` is removed from a site with no `.card`.

- **The safelist is the site's job.** A class a script builds from pieces (`'modal-' + name`, `'tab-panel-' + state`) is in no page and no script, so it is removed, and its component breaks only when it opens. Open every interactive component in the browser after turning this on. A string in `safelist` is matched exactly, and a regular expression as written, against every name in a selector: each class, id, element, attribute and pseudo-class. Either keeps **every rule whose selector names a match anywhere**: `'show'` keeps `.show > .btn.dropdown-toggle` even on a site with no `.btn`, `'active'` keeps `.btn:active` as well as `.active`, and `/open/` keeps every `[open]` rule. That is wider than 2.13, which kept such a rule only when the rest of its selector was on a page as well. A broad pattern now keeps more CSS: anchor each one (`/^modal/`, not `/modal/`).
- **Purged first, minified once, after.** The copy does not minify a named stylesheet, so PurgeCSS still reads its comments: `/* purgecss start ignore */ … /* purgecss end ignore */` keeps a block whatever the pages say.
- **Not in dev.** `kiss-ssg dev` serves the whole stylesheet while you edit, so the preview never hides a rule a page is about to use.
- **A named file that is not in the build fails the build**, with its name. A purge that did nothing would ship the whole file in silence.
- **Tailwind saves less, and needs no safelist.** It writes only the utilities its own scan finds (§ An asset pipeline), so there is less to remove. On one Tailwind v4 site, 73.6 KB became 54.7 KB, or 9.4 KB to 8.4 KB after Brotli. The classes a page holds are kept as written, so no safelist is needed for them.

#### Cache-busting asset URLs

Link an asset with the `asset` helper and the caching policy stops living in your template:

```handlebars
<link rel='stylesheet' href='/{{asset "css/site.css"}}' />
```

| `config.assets`        | What is emitted                | What the helper renders |
| ---------------------- | ------------------------------ | ----------------------- |
| _(default)_            | `public/css/site.css`          | `css/site.css`          |
| `{ hash: true }`       | `public/css/site.a1b2c3d4.css` | `css/site.a1b2c3d4.css` |
| `{ version: '1.4.5' }` | `public/css/site.css`          | `css/site.css?v=1.4.5`  |

Setting both `hash` and `version` is a misconfiguration: the hashed filename wins and a warning says so.
Ask for the path the file has when nothing is renaming it — a `.scss` source by its compiled `.css` name — and the same template line works under all three. The helper renders no leading slash, so the base is yours: `/{{asset …}}` for a root-relative link, or `{{root}}{{asset …}}` if your layout already climbs back to the build root (which is what makes a nested page work opened straight off the file system — see **`root` is yours** below). The hash is taken over the bytes that were emitted (a stylesheet after sass compiled it), so the URL changes when, and only when, the file a browser downloads changes; the file it replaces is deleted as it is written, so a `dev` session leaves one stylesheet in the build rather than one per save. Only `.css` and `.js` are renamed: an image, a font or `robots.txt` is reached by URLs kiss does not rewrite — the ones inside a stylesheet, and the ones a host asks for by a fixed name — so those keep their names, and `{{asset}}` still resolves them.

**A file another asset imports keeps its name too.** kiss rewrites no import, so under `hash: true` a `.js` or `.css` that a hashed asset reaches by path is copied under its own name. In JavaScript, that means any quoted string starting `./`, `../` or `/` that names a copied file, whatever surrounds it (`import './util.js'`, `export … from`, `import('./x.js')`, `new URL('./worker.js', import.meta.url)`); in CSS, `@import "other.css"`. The build says which files it kept in one `info` line. It gets no immutable cache header (`lib/cache-headers.js` marks only renamed files), so a changed `util.js` is fetched fresh while the `app.<hash>.js` that imports it stays cached. A bare specifier (`import 'lit'`) needs an import map, which kiss does not write. Only an import of a file the same asset copy emits is seen: an import of a file another `assets` source writes (a vendor folder copied separately), and a root-relative import on a site served under a path prefix (`import '/docs/js/util.js'` under a `siteUrl` of `https://example.com/docs/`, which is not read as `js/util.js`), still leave the target hashed and the import broken. Import relatively, within one assets folder.

The other two forms, for a layout that climbs back to the build root and for an absolute URL — the hashed extension and the `?v=` query both survive the wrap:

```handlebars
<link rel='stylesheet' href='{{root}}{{asset "css/site.css"}}' />
<link rel='preload' as='style' href='{{absUrl (asset "css/site.css")}}' />
```

**`root` is yours, not kiss's.** There is no `root` helper — it is a value your page or layout supplies, the climb back to the build root (`''`, `'../'`, `'../../'`) for a page that knows how deep it is. The small examples set it on the extend (`{{#extend "layout" root="../"}}`, see `examples/3-pages/src/pages/roasts/roast.hbs`). `examples/11-blog` shows the other road: every link through `{{link}}` and `/{{asset …}}`, root-relative, no `root` at all. This matters because an undefined `{{root}}` is a missing _property_ to Handlebars, not a missing helper: it renders **empty and says nothing**, so the line still builds and the stylesheet resolves from whatever directory the page happens to sit in — correct at the top level, broken one folder down. If your pages are all at one depth, or you serve from the domain root, use `/{{asset …}}` and skip `root` entirely.

#### An asset pipeline

`config.assets.pipeline` runs an external tool as part of the build — a CSS toolchain, an icon sprite, anything with a command line. Each step is `{ name?, run, watch?, cwd?, outputs? }`, and kiss knows nothing about the tool itself:

```js
const kiss = new Kiss({
  assets: {
    pipeline: [
      {
        name: 'tailwind',
        run: 'npx @tailwindcss/cli -i src/styles/site.css -o src/assets/css/site.css --minify',
        watch:
          'npx @tailwindcss/cli -i src/styles/site.css -o src/assets/css/site.css --minify --watch=always',
      },
    ],
  },
})
```

Every `run` is executed through a shell, in order, awaited, **before the asset copy** — so a tool that writes into your assets folder has its output copied into the build like any other asset — and again before the copy on every whole-site `watch` rebuild. A step that exits non-zero (or cannot be spawned) fails the build like a failed page: `complete()` rejects and the failure is named `<pipeline: tailwind>`, while the pages and the asset copy still run so the whole build is still reported. `report().pipeline` carries `{ name, ok, duration }` per step.

`name` defaults to the program `run` names (its first token, a quoted path kept whole), which is also all of the command the log, a failure message and the site map show, `cwd` to `process.cwd()`, and each command inherits `process.env` plus `KISS_BUILD`, `KISS_ASSETS` and `KISS_DEV` (`'1'` or `'0'`). `watch` is the dev-mode half: in `dev: true` only, it is started once — after that step's `run` has succeeded — kept for the session with its output going through kiss's logger, and ended by `close()`. A watch process that dies on its own is logged, not a build failure, and a rebuild never starts a second one. Editing a page, a partial or a layout does **not** re-run the steps; a tool that must see those edits is what `watch` is for.

**Write into your assets folder if you can.** The copy then picks the file up, claims it, and hashes it under `assets.hash` like any other asset. A tool that can only write into the build folder (`$KISS_BUILD`) declares each file it writes there in `outputs`, as build-relative paths:

```js
{ name: 'sprite', run: 'node tools/sprite.js', outputs: ['img/icons.svg'] }
```

kiss deletes each declared file before the step runs and checks it exists after, so a step that succeeds without writing it fails the build (`declared output not written: img/icons.svg`) rather than shipping the file an earlier build left. A declared file is claimed as this build's, so `{{asset 'img/icons.svg'}}` names it, a learning package carries it, and a copy of the same name is reported as a collision. It is never hashed: it keeps the name the tool gave it. A file written into the build folder and not declared is not this build's as far as kiss knows: a learning package reports it as not written and leaves it out.

A watch command gets no stdin from kiss, so a tool that stops when stdin closes needs its keep-alive flag — Tailwind's is `--watch=always`; plain `--watch` exits at once and the log says `pipeline watch "tailwind" exited (code 0)`. Scoped re-renders — a page view, a partial or a layout edit under `watch` — deliberately do **not** re-run the steps; a tool that must see those edits is what `watch` is for.
`kiss-ssg check` runs the pipeline exactly as a build does, so a check is not read-only over your working tree: it regenerates whatever the steps generate. `examples/10-asset-pipeline/` (`npm run eg10`) is a runnable version that needs nothing installed.

##### Two silent traps in the Tailwind recipe

Neither of these is kiss's behaviour — both are Tailwind's — but the command above is what people copy, so they belong next to it.

**`@source` adds to Tailwind's project walk; it does not replace it.** Tailwind v4 scans your whole project for class-name candidates (everything not excluded by `.gitignore`, `node_modules`, a lockfile, a binary or a CSS file), and an `@source` line registers _additional_ paths. A site that writes an explicit `@source` list, reasonably reading it as _the_ source list, is still scanning its own markdown. Tailwind treats every file as plain text, so an ordinary English word is a candidate class — and with `assets.hash: true` the stylesheet's content hash is its filename. Typing the word `invisible` into a tracked `README.md` compiles `.invisible{visibility:hidden}`, gives `css/site.<hash>.css` a new name, and changes the `<link href>` on **every** page; `kiss-ssg check` then reports the whole site as changed with nothing in the page sources to explain it. On Tailwind 4.3.3 that single word moved the stylesheet from 4,381 to 4,410 bytes.

It is intermittent, which is what makes it expensive: a word counts only if it forms a clean candidate token, so `capitalize` in a sentence compiles a rule while `capitalize.` or `capitalize,` does not, and a word matching an already-compiled utility changes nothing. The hash therefore moves on some documentation edits and not others.

To scan only what you mean, disable the walk and list your sources — remembering that an `@source` path resolves against the **stylesheet's own folder**, not the working directory:

```css
@import 'tailwindcss' source(none);
@source '../views';
@source '../partials';
```

A path that matches nothing is silent as well: `source(none)` plus an `@source` that resolves nowhere compiles an empty utility layer rather than failing.

**Guard it rather than remember it.** Both failures are silent and both produce a plausible file, so a few lines in the build — a `pipeline` step, or a CI check — that fail when `source(none)` is missing from the entry stylesheet, or when any `@source` path no longer resolves, catch the whole class. It needs nothing built, and it is what caught this on a real site.

**Keep the `-i`.** Running `npx @tailwindcss/cli -o out.css` without `-i` exits 0, prints a normal timing line and writes a plausible stylesheet — but it never reads your entry file. The CLI substitutes a default input of `@import 'tailwindcss'`, so what is lost is not a handful of rules but everything you authored: every `@layer components` class, every `@theme` token, every `@font-face`, every plugin import and every `@source` line. Verified on 4.3.3 — an entry file declaring `.btn`, `.card`, `.callout` and a self-hosted `@font-face` compiled all of them with `-i` and none of them without; on a real 20-page site the output fell from 66,384 to 24,990 bytes, leaving generic utilities. Nothing reports an error. A project whose dev command passes `-i` while its build command does not is correct on every developer's machine and wrong only on the deployed site, which is how this survives for months.

### Responsive images

`{{image}}` turns a copied JPEG, PNG, WebP or AVIF into a `<picture>`: an AVIF and a WebP `<source>`, and a fallback `<img>`, each at the widths the recipe allows that image. The path is the one `{{asset}}` takes:

```handlebars
{{image
  'img/hero.jpg'
  alt='A swan on the river at dawn'
  sizes='(min-width: 60rem) 50vw, 100vw'
  eager=true
  class='hero'
}}
```

For a 1200×800 photo with the default recipe, that writes (one line in the page, wrapped here):

```html
<picture>
  <source
    type="image/avif"
    srcset="
      /img/hero-480.<hash>.avif   480w,
      /img/hero-960.<hash>.avif   960w,
      /img/hero-1200.<hash>.avif 1200w
    "
    sizes="(min-width: 60rem) 50vw, 100vw"
  />
  <source
    type="image/webp"
    srcset="… 480w, … 960w, … 1200w"
    sizes="(min-width: 60rem) 50vw, 100vw"
  />
  <img
    src="/img/hero-960.<hash>.jpg"
    srcset="… 480w, … 960w, … 1200w"
    sizes="(min-width: 60rem) 50vw, 100vw"
    width="1200"
    height="800"
    alt="A swan on the river at dawn"
    fetchpriority="high"
    decoding="async"
    class="hero"
  />
</picture>
```

- **`alt=` and `sizes=` are required**, and a missing one fails the build (it warns in dev), as an unknown `{{link}}` id does. `alt=""` is the explicit decorative image. `sizes` is the width the image takes in your layout: no default is right for every layout, and the browser picks the file by it.
- **Lazy by default.** Without `eager=true` the image gets `loading="lazy"` and every `sizes` becomes `auto, …`, so a browser that knows the laid-out width uses it. `eager=true` is for the first image a visitor sees: it writes `fetchpriority="high"` and no `loading`.
- **The widths** are each recipe width narrower than the source, plus the source's own width when it falls between two of them or below the smallest. kiss never enlarges an image. `width` and `height` are the largest variant's, so the box is reserved before the file arrives. The fallback `src` is the middle width.
- **The fallback format** is the source's for a PNG, and JPEG for a JPEG, WebP or AVIF, so the oldest browsers still get a resized file. A WebP or AVIF with transparency loses it in that JPEG.
- **Turned the right way up.** A photo whose EXIF says it was taken sideways (orientations 5–8) is served rotated, with `width` and `height` swapped to match.
- **Refused, with a message:** an SVG (write `<img src="/{{asset "logo.svg"}}">`; a vector needs no widths), a GIF, an animated PNG, WebP or AVIF (only the first frame would survive), a path no copy emitted, and the attributes kiss writes itself: `src`, `srcset`, `width`, `height`, `loading`, `fetchpriority`. Any other attribute passes through to the `<img>`, escaped.
- **`root=`** is the base the URLs are written against, `/` by default. A learning package or a `{{root}}` site passes its own (`root=root`).
- **In dev**, `{{image}}` writes the copied original as one `<img>`, at its own size, with the same `alt` and loading attributes, and encodes nothing. Saving the image re-renders the pages that use it.

**Names.** A variant is `img/hero-960.<hash>.avif` beside its source, the hash taken over the copied file's bytes and the recipe (format, width, quality). It changes exactly when the source or the recipe does, whatever `assets.hash` says, so the cache headers mark every variant `immutable` on every host ([Cache headers](#cache-headers)). The variants stay out of `report().assets`; `report().images` counts them (`requested`, `encoded`, `cached`, `cache`), `null` when no page rendered an `{{image}}`.

**Encoding** happens at the settle, after every page is written, with [`sharp`](https://sharp.pixelplumbing.com/): each source is decoded once, turned the right way up, resized and encoded per variant. **All metadata is stripped**, GPS included. A source that cannot be encoded fails the build as `<images: img/x.jpg>`, naming the pages that asked for it. A variant no page asks for any more is removed from the build. Images in a model's Markdown (`![](…)`) do not pass through `{{image}}`.

**The encode cache is committed.** Every variant is also kept in `assets.images.cache` (`.kiss-cache/images`, beside the build script), keyed by the same digest as its name, and a hit is a copy. Commit that folder: encoding then happens once, on the machine where an image was added, and CI and the host copy. A build that had to encode logs one line saying how many variants were not in the committed cache. `kiss-ssg check` writes to this folder too, the one thing it writes outside the build. With `cache: false`, every build encodes everything. The folder is the cache's alone: `new Kiss()` refuses one that is the project root, or that sits inside or around `src`, the assets, layouts, pages, partials, models, controllers, helpers, AIKB or build folder, and `kiss-ssg images` removes only files named like a cache entry. The cache key leaves out `sharp`'s version on purpose: an upgrade would otherwise re-encode and re-commit every image, and a variant from an older `sharp` is still a correct image of the same source and recipe.

**`npx kiss-ssg images <script>`** is the cache's sweep. It runs the build staged and discarded, as `check` does, encodes every miss, removes the cache entries no page asked for, and prints how many were added, removed and kept, with their bytes. A build never prunes, because a cache shared by branches would lose what another branch's pages use; a failed build is never pruned against either. `--refresh` encodes everything again. It also lists each original under `folders.assets` that carries a GPS location or is wider than the recipe's largest width, and `--write` rewrites those in place: turned the right way up, metadata stripped, resized down to that width, a JPEG at quality 90 and a PNG losslessly (a WebP at 90, an AVIF at 75), and replaced only when the result is smaller or the file had GPS. Without `--write` nothing in `src/` changes; with it, read the diff in git before committing.

The recipe and its defaults. The qualities were checked by eye on real sites' photos and artwork; the widths are a starting point:

```js
new Kiss({
  assets: {
    images: {
      widths: [480, 768, 960, 1440, 1920], // 768: a full-width image on a phone
      formats: ['avif', 'webp'], // the <source>s, in order; [] for the fallback alone
      quality: { avif: 50, webp: 75, jpeg: 80 },
      cache: '.kiss-cache/images', // or false
    },
  },
})
```

The audit's `image-oversized`, `image-location-metadata` and `img-not-responsive` report the images `{{image}}` would fix, and the one it does not ([Checking a build](#checking-a-build)). An existing `<img src="{{asset …}}">` is migrated by hand, or by an agent, with `img-not-responsive` as the worklist: never automatically.

### Markdown options

`config.markdown` is handed to this instance's [markdown-it](https://github.com/markdown-it/markdown-it), `kiss.markdown` — the renderer behind both `.md` partials and the `{{markdown}}` helper, so the two can never disagree:

```js
new Kiss({
  markdown: { breaks: true, typographer: true },
})
```

The three defaults (`html: true`, `xhtmlOut: true`, `breaks: false`) are the keys kiss has an opinion about, **not** the keys it accepts — the block is passed through as-is, so any other [markdown-it option](https://github.com/markdown-it/markdown-it#init-with-presets-and-options) (`typographer`, `linkify`, `quotes`, `highlight`) reaches the renderer without kiss knowing its name. It is merged one level deep, like `sass`, `fetch` and `assets`, so setting one key keeps the rest at their defaults.

**`breaks: false` is deliberate.** With `breaks: true`, every newline inside a paragraph becomes a `<br />` — so a paragraph you hard-wrapped in your editor renders with a line break at each of the source's wrap points, mid-sentence. Turn it on only if your `.md` sources genuinely treat a newline as a line break.

**`html: true` renders HTML in Markdown as written.** That is right for your own files and wrong for Markdown a CMS or a feed serves: a model string holding `<script>alert(1)</script>` passed to `{{markdown}}` is written into the page as that `<script>`. A site that renders Markdown it did not write sets `markdown: { html: false }`, and the same string is written as the text `&lt;script&gt;alert(1)&lt;/script&gt;`. Every tag is escaped then, harmless ones such as `<b>` too, while the Markdown itself (`**bold**`, links) still renders.

**Under `html: false`, a `.md` partial escapes the HTML its own helpers insert.** Handlebars runs first, so the markup a `{{> "nav"}}` or a helper writes is part of what Markdown reads, and it is escaped with the rest. The same is true inside a `{{#markdown}}` block. Where a partial needs both, make it a `.hbs` partial and keep the call outside the block:

```handlebars
{{#markdown}}Some **prose**.{{/markdown}}
{{> "nav"}}
```

Set the options in config. A [markdown-it plugin](https://www.npmjs.com/search?q=keywords:markdown-it-plugin) goes on with `kiss.markdown.use(plugin)` after construction: `.md` partials and the `{{markdown}}` helper both render with it per page. Footnotes, for example, are a plugin rather than a default:

```js
// npm install markdown-it-footnote
import footnote from 'markdown-it-footnote'

const kiss = new Kiss()
kiss.markdown.use(footnote)
```

### Partial transforms

A partial's extension says what happens to it. `.hbs` and `.html` are compiled as templates; `.md` is compiled and then rendered as Markdown; `.txt` is escaped and shown, never compiled. **A `.md` partial is a template first**, so `{{link "about"}}`, `{{> "nav"}}` and hash arguments work in it:

```md
See [the about page]({{link "about"}}).

{{> "callout" tone="warn"}}
```

Because Handlebars runs before Markdown, what it inserts is Markdown's input:

- a `*` or `_` in an inserted value can become emphasis;
- a partial called on a line indented four spaces becomes a code block;
- a partial call alone on its line swallows that line's newline (Handlebars' "standalone" rule), so give it a blank line before and after; if the called file has no final newline, the paragraph after the call loses its `<p>`, and a second blank line puts it back;
- under `markdown.html: false` inserted HTML is escaped (see [Markdown options](#markdown-options)).

`config.transforms` adds an extension, or replaces the `md` or `txt` built-in. Each key is an extension without the dot:

```js
let highlight
new Kiss({
  transforms: {
    code: {
      compile: false,
      setup: async () => {
        const highlighter = await import('./lib/highlight.js')
        highlight = highlighter.highlight
      },
      render: (output, { hash }) =>
        `<pre><code>${highlight(output, hash.lang)}</code></pre>`,
    },
  },
})
```

With that, `src/partials/install.code` is a partial, and `{{> "install" lang="sh"}}` shows it highlighted. A partial's name drops its extension whatever the type, so `install.code` is `"install"`, and it must not share that name with another partial or a layout.

- **`render(output, ctx)`** is required. It is called each time a page uses the partial, with the compiled template's output, and returns the string inserted into the page as it is. `ctx` is `{ name, file, page, context, hash }`: the partial's name and file, the output path of the page rendering it, the partial's context, and the call's hash arguments (`{}` when there are none). It is synchronous; anything async goes in `setup`.
- **`compile`** is `true` by default. `false` hands `render` the file's own characters, so `{{ }}` in it is not interpolated.
- **`setup()`** is optional and awaited once, before the first page renders: the place to load a library that starts asynchronously. If it throws, the build reports `<transform .code>` and every page that calls a `.code` partial fails, naming it; the rest of the site still builds. It runs once per process and a watch rebuild does not run it again, so do not read the site's content in it: under `kiss-ssg dev` an edit to that file would not be seen.

`examples/15-partial-transforms` is a whole site built this way: a `.md` partial that links with `{{link}}` and calls a partial, a `csv` transform that renders a spreadsheet export as a price table (`compile: false`, its caption from `hash`), and a `recipe` transform for brew-recipe cards that is compiled first, so a step can use `{{link}}`. Its transforms live in `transforms.js` beside the router, because a function written inside `router.js` cannot be imported or tested.

`html` and `hbs` are templates, and a transform for either is refused. A file whose extension is in neither list is not a partial. Two files that give one name (`note.md` and `note.hbs`, or a partial and a layout) fail the build as `<partials>`, naming both files, and every page that calls the name fails too: rename all but one.

### .page()

Instead of (or in conjunction with) using the .scan() method you can pass a model to the view using the .page() method. This allows you to name the view and pass a model to that view. The model is then available in the handlebar template under the model property, e.g. {{model.name}}

```js
import Kiss from 'kiss-ssg'
const kiss = new Kiss()
await kiss
  .page({
    view: 'index.hbs',
    model: 'index.json',
    controller: 'index.js',
    title: 'My Page Title',
  })
  .generate()
  .complete()
```

**Note**: The file locations of the models, views, and controllers are relative to the folder locations defined in the kiss configuration. Alternatively, instead of passing a file location you can pass a native object for that setting.

- Views: a `.hbs` file or a template string.
- Models: a `.json` file, an HTTP API endpoint, or an object.
- Controllers: a `.js` file, or a function that returns page options to merge into the page's options.

The options that you can pass to .page() & pages() are:

```js
  {
    view: 'index.hbs',
    model: {},
    controller: ({model})=>{return {model: model}},
    title: 'Page Title',
    description: 'A description of the page (useful for meta data)',
    path: '/',
    slug: 'index',
  }
```

These options are both used internally by kiss and are available in view.

- view = A handlebars view.
- model = A json object, the name of the json file relative to the models folder or a URL for an API endpoint.
- controller = A function that returns a page options object - used for manipulating data in the model.
- title = The page title. Unset, it is the model's `title`; with neither, the page's slug, title-cased (`about-us` → `About Us`, and a home page → `Index`)
- description = The page's description. kiss sets no fallback: the layout prints it from wherever the site keeps it, this option (`{{description}}`) or a model field (`{{model.description}}`)
- config = Config overrides for this page only, merged over the global config
- path = the folder path to the page
- slug = the name of the file without the extension
- generate = whether to build this page at all (default `true`); set to `false` to skip it entirely — e.g. a fanned-out `.pages()` item that fails a check in its controller. Nothing is written for that page, and `.generate()`/`.complete()` still resolve normally. It is `true`, `false` or left out (`undefined` is the default): any other value, such as `0`, `''`, `null` or a string from a CMS field, fails that page with `generate must be true or false`, because it used to skip the page while `{{link}}` still resolved to it.

`path` and `slug` make the URL: `/{path}/{slug}.html`.

_Note:_ If you don't pass a path or a slug they will be inferred from the view — but only when the view is a `.hbs` filename. A view passed as a template string has no file path to infer from, so it gets a generated `snippet-N` slug and no folder; pass a `slug` (and a `path`, if you want one) yourself.

_Note:_ Slugs and path segments are slugified: accented Latin letters are transliterated (`Über uns` → `uber-uns`), anything else outside `a-z0-9` becomes a `-`, and leading/trailing dashes are trimmed. A title written in a script with no Latin equivalent (Japanese, Korean, Cyrillic…) has nothing to transliterate, so it falls back to a short stable hash such as `p-9736ca69` — not pretty, but unique, which keeps each page in its own file. Pass an explicit `slug` when you want a readable URL for such a page. If two pages end up with the same output path the build fails and names the path — only one of them could ever exist on disk.

What the option list above leaves implicit:

- A `model` given as a folder name loads every `*.json` in it as an array. A URL model whose response is not 2xx fails that page.
- `schema` checks the model against a Standard Schema (Zod, Valibot, ArkType…) and fails a record that does not match, naming its file and field: see **Checking a model** under `.pages()`.
- `ext` defaults to `html`. A leading `.` is stripped and the rest slugified, so an `ext` derived from model data cannot steer the output path (`'.xml'` → `xml`, `'../x'` → `x`).
- `aliases` lists old URL paths this page now answers, each emitted as a `301` (see **Redirects**); a leading `/` is optional, so `/menu` and `menu` write the same rule. On a `.pages()` fan-out the aliases belong to each **record**, never to the registration.
- `config` overrides settings for this page only, including `extensionLess`: on an `extensionLess` site, `config: { extensionLess: false }` with `slug: '404'` writes `404.html` rather than `404/index.html`, which is the filename Netlify and Cloudflare Pages look for and will not fall back from.

### .pages()

`.pages()` takes the options `.page()` does, but its `model` is an array and it builds one page per record. The array can be one JSON file holding it (`models/bakes.json`, `[{ "slug": "sourdough", "name": "Country Sourdough" }, …]`) or a models folder of one file per record. A folder with no `.json` in it yet (a blog before its first post) builds no pages and logs `.pages() over blog has no records: no pages (blog/post.hbs)`; a folder that is not there fails the build. Each page's view sees its own record as `model`:

```js
import Kiss from 'kiss-ssg'

const kiss = new Kiss()
kiss
  .pages({
    view: 'bakes/bake.hbs',
    model: 'bakes.json',
    path: 'bakes',
  })
  .generate()
```

That writes `bakes/sourdough.html` and `bakes/rye.html`: **a record's own `slug` names its page.** A controller that returns a `slug` wins over it (the controller sees the record's as `options.slug`), and the record's wins over the registration's `slug`. A record with no `slug`, or one that is not a non-blank string, gets the registration's slug (the view's folder and name when there is none) plus `-N`, so `bakes/bakes-bake-1.html`; `N` is the record's position in the array, so a mixed array leaves gaps. A record's `title` goes the other way: it is used only when neither the controller nor the registration sets one. Its `name` is never read: with no `title` anywhere the page is titled from its slug (`Sourdough`, not `Country Sourdough`), and a controller returning `title: model.name` is how a `name` becomes one. And `.pages()` writes to the folder `path` names, and to the build root when there is none; it does not take the view's folder as `.page()` does.

The listing page takes the same file: `.page({ view: 'bakes/index.hbs', model: 'bakes.json' })` writes `bakes/index.html`, sees the whole array as `model`, and links each record with `{{link "bakes/bake" slug=slug}}`. Its own id is `bakes/index` (give it `id: 'bakes'` for a shorter `{{link "bakes"}}`). A record's id is the registration's route plus the slug its page was written under, so `slug=` must carry that value, not another field: on a record `{ "slug": "sourdough", "name": "Sour Dough" }`, `slug=name` fails the build with `no page with id "bakes/bake/sour-dough"` and names `bakes/bake/sourdough` as the near miss.

You can also pass a option mapper to act as a controller to the .page() and .pages() methods:

```js
import Kiss from 'kiss-ssg'

const kiss = new Kiss()
kiss
  .page({
    title: 'My Team Page',
    view: 'about/index.hbs',
    model: 'departments.json',
    controller: ({ model }) => {
      return {
        model: model.sort(
          (a, b) => parseInt(a.sort_order) - parseInt(b.sort_order),
        ),
      }
    },
  })
  .generate()
```

**Identity.** Every page has an `id` — what `{{link "<id>"}}` resolves (see **Helpers**). It defaults to the view's route without its extension (`blog/listing.hbs` → `blog/listing`). Only `.hbs` is removed: `menu/index.hbs` is `menu/index`, not `menu`, and the home page `index.hbs` is `index` — set `id` yourself when you want the shorter name, so most pages need nothing; set `id` when you want a stable name (`id: 'blog'`), or when two `.page()` calls render one view (pagination), where **neither** page gets the default id and a notice says so. On a `.pages()` fan-out an item's default id is the registration's route — or the registration's own `id`, used as a **prefix** — plus the item's slug (`blog/post/the-cascara-experiment`), and a _record_ may carry its own `id`, which wins outright; the registration's `id` is never broadcast to the items, the same rule `aliases` follows. A controller may return one. An explicit id is kept exactly as written, but the page is written under `utils.toSlug` of its slug, so an id built from a slug the data gives (`` id: `blog/${slug}` ``) should slug it the same way (`utils.toSlug(slug)`). Otherwise a slug with a trailing space or a leading `-` gives an id that names a page kiss did not write, and the audit's `id-slug-mismatch` says so. Two pages claiming one explicit id fail the build (`Page id already claimed: <id>`), an explicit id beats a colliding default one, and a `generate: false` page claims no id at all.

**Ids from where a page is served: `ids: 'path'`.** On a site whose pages share views (pagination, or a catalog that picks the view per item), the view's route names no single page, so most pages need an explicit id. `ids: 'path'` in the config makes the default id where the page is served instead: its output path with `.html` removed, then a trailing `/index` removed. So `c/acute-medicine-courses.html` is `c/acute-medicine-courses`, `courses/index.html` and `about/index.html` (under `extensionLess`) are `courses` and `about`, and the home page is `index`. Every other extension stays, so `feed.xml` is `feed.xml`, and on an `extensionLess` site, where a non-HTML page is written to `feed/index.xml`, it is `feed/index.xml`. A fan-out item gets its path too, so a `.pages()` registration's own `id` is not used as a prefix (a notice says so). Its id follows the slug it is written under: its controller's `slug` or its record's (otherwise the view's name plus `-N`, as everywhere). `{{link "blog" slug=post.slug}}` reaches the item written under `blog/`, and slugs its `slug=` with `utils.toSlug` as the page's file name is, so the slug the data gives works as it is. A catalog that picks the view per item does it in the controller, which may return `view` like any other page option. Explicit ids still win, and two outputs that reduce to one id (`courses.html` and `courses/index.html`) are both withdrawn, with a notice. An inline template with no `slug` (whose slug kiss makes up) gets no id. The setting is site-wide: a page's own `config: { ids }` is ignored.

**Switching an existing site to `'path'`** changes every default id that differs and nothing else: no page moves. Check, before shipping:

- every `{{link}}` that names a view route which is not also the page's path. The build fails on each one, so that list is the worklist.
- `config.consent.ui.policy` and `ui.history`, including the default policy page id `cookies`, and the privacy page the audit finds by the id `privacy` (or `audit.privacyPage`), when those pages are written under a `path`.
- any learning-package page relying on a default id. Its LMS identifier changes, and its learners' records with it, so give it an explicit id first.
- `AIKB/` notes citing old ids, which the next record reports as `dangling`.

The report carries `ids`, and the next build's rename finding (`moved`) pairs pages by id only when the last record used the same setting, so a switch reports no false moves.

Each item's slug is its controller's `slug`, or its record's; with neither, it gets `-N` appended.

#### Checking a model: `schema`

`schema` takes a [Standard Schema](https://standardschema.dev): what Zod, Valibot, ArkType and most schema libraries make. kiss depends on none of them; install the one you use. A record that does not match fails its own page, naming the file and the field; under `.pages()` every other record's page still builds:

```js
import * as v from 'valibot'

const Bake = v.object({ slug: v.string(), name: v.string(), price: v.number() })

kiss.pages({ view: 'bakes/bake.hbs', model: 'bakes', schema: Bake })
// schema: bakes/rye.json: price: Invalid type: Expected number but received "4.50" (bakes/bake.hbs)
```

- **What is checked is the model as it resolves.** For `.pages()`, each record; for `.page()`, the whole model, so a listing page over the same folder takes an array schema (`v.array(Bake)`). It runs before the controller, so a controller that replaces the model is not checked.
- **A `.page()` schema fails the whole page.** A listing page whose array schema finds one bad record fails, so its id is never claimed and every `{{link}}` to it fails too: one bad field in `bakes/rye.json` can fail the listing and each page that links to it. Give the listing page a schema only if that is what you want; the `.pages()` schema already checks each record.
- **It only checks.** A schema's defaults, coercions and dropped keys change nothing: the controller and the template get the record as written.
- **The failure names the record's source:** its own file for a folder model (`bakes/rye.json`); for any other array under `.pages()` (one file holding it, a URL, an array passed directly), the source and the item, counting from 1 like the failing page (`bakes.json [item 2]` fails the page `bakes/bake.hbs [item 2: rye]`); a URL with its query values redacted; `inline model` for an object or array passed directly. A path inside the model counts from 0, as JSON does: a `.page()` over that same file says `bakes.json: [1].price: …`, while a `.page()` over a folder names the record's own file, with no index (`bakes/rye.json: price: …`). At most ten issues are named, and the rest counted.
- **Keep secrets out of records: a failure can print the value.** kiss redacts only the source it names. The path and message after it are the schema library's own, printed as the library wrote them, and a library that quotes the value it rejected prints that value. A token in a record that fails reaches the build log, the build report, and the `AIKB/last-build.json` that `kiss-ssg aikb` records.
- **Where you read it:** the line is the page's failure in `check` and in the report; in the build log, a `.pages()` item's line starts `Error preparing page bakes/bake.hbs [item 2: rye]:`.
- **It needs a model.** A `schema` on a page with none (not even a `<view>.json` it maps automatically) fails the page, and so does a value that is not a Standard Schema. A schema.org object is not one: structured data goes in the template, as a `<script type="application/ld+json">`.
- **It never reaches the page.** The template, the controller and the dev-mode `.json` beside the page never see it. Your own options object keeps it. Without a `schema`, kiss writes `config` onto the object you pass, and `.page()` also its resolved `model` (and a `controller` it found by the view's name); a page with a `schema` is worked on as a copy, so none of those is written. `.pages()` marks the object `dynamic` either way.
- A file in a models folder that holds `null` (or `false`, or `0`) is no record: it is left out of the array, so no schema sees it. A `.pages()` model that is not an array fails the build (`.pages() needs a model that resolves to an array, and site.json gave object (post.hbs)`; with no `model` and no `post.json` to default to, `…and none was given or found as post.json (post.hbs)`), checking nothing.
- `config.packages.schemas` is unrelated: it copies a learning package's SCORM schema files.

### Controller

The option mapper is really useful for deriving a slug from the model when the records do not carry one: a record's own `slug` needs no controller, but a slug made from another field (a title, a date) does.

```js
import Kiss from 'kiss-ssg'
const kiss = new Kiss({ test: '123' })

kiss
  .page({
    title: 'Page Title',
    view: 'index.hbs',
  })
  .pages({
    view: 'course.hbs',
    model: 'https://{my-cool-api}/courses',
    controller: ({ model }) => {
      return {
        slug: model.slug,
      }
    },
    path: 'courses',
  })
  .generate()
```

**Note**: controllers should stay pure — return new values rather than mutating `model` (or a nested option such as `config.folders`) in place. How much an in-place mutation costs you depends on the model kind: a `.json` file, a models folder, or an `http(s)://` URL model is re-resolved on every build and on every `.watch()` whole-site rebuild, so mutating one of those in place is contained to that single build. A **plain object** model is different — it is replayed from a shallow snapshot of the original `.page()`/`.pages()` call, so an object model your controller mutated in place is still mutated on the next rebuild: an in-place `array.push(...)` or property assignment on it accumulates one more change with every save, and the dev server drifts further from what a fresh build would produce. Returning new values sidesteps the distinction entirely.

### .sitemap()

Generates a `sitemap.xml` in the root of the build folder from every page you've registered, so you don't need to hand-roll one yourself. Requires `siteUrl` to be set on the Kiss config; without it, or if the file cannot be written, the build fails (`<sitemap>` in `err.failures`).

```js
import Kiss from 'kiss-ssg'
const kiss = new Kiss({ siteUrl: 'https://example.com' })
kiss.scan().generate().sitemap()
```

It can be called before or after `.generate()` — both just wait for all your pages to be registered before doing their own thing.

Each `<loc>` is the same string the `canonical` helper renders on that page, built by the same code — so a page built to a directory index is listed with its trailing slash (`courses/index.html` → `https://example.com/courses/`), which is the URL Netlify serves without a redirect, or without it under `links: { trailingSlash: false }` for a host that serves the bare form ([Host URL policy](#host-url-policy)). See **canonical / absUrl** below.

A page that names another URL as its canonical — `canonical: 'https://sister.example/course'` on the page, or set by its controller — is left out too, and `{{canonical}}` renders that URL: the page has said another one is the real one, and a sitemap that listed it would advertise a duplicate. The same page is out of `llms.txt` and the feed, `report().pages[].canonical` carries the URL, and `--summary` counts them. A value that is not an absolute `http(s)://` URL fails the page at registration. Any individual page can opt out with `ignoreSitemap: true`. A page with `generate: false` is left out as well.

**A page's `<lastmod>` is a date it knows, or nothing.** It is the page's `sitemapLastmod`, written as given; without one, its `updated`; without that, its `date`. `updated` and `date` are read the way `.feed()` reads a date: from the page's options first and its resolved model second, a `Date`, a timestamp or any string `new Date()` reads. A date-only string (`2026-10-14`) is written as it is; anything else becomes an ISO datetime. A page with none of the three gets no `<lastmod>`, rather than the time of the build. Google uses `lastmod` only when it is "consistently and verifiably" accurate, and Bing warns against the generation time, so a date that moves on every build teaches both to ignore the field for every page. So date a page when its content changes, never on a rebuild. `<priority>` and `<changefreq>` are written only for a page that sets `sitemapPriority` or `sitemapChangefreq`; Google ignores both. Two builds of an unchanged site write the same `sitemap.xml`.

```js
kiss.page({
  view: 'private/index.hbs',
  ignoreSitemap: true,
})

kiss.page({
  view: 'stockists.hbs',
  updated: '2026-10-14', // or in the page's model
})

kiss.page({
  view: 'landing-page.hbs',
  sitemapLastmod: '2026-09-01T09:00:00Z',
})
```

`sitemap.xml` is overwritten on every call by default. Pass `{ overwrite: false }` to skip writing (and skip the callback firing with data) if one already exists at the build path:

```js
kiss.sitemap({ overwrite: false })
```

**Note**: `overwrite: false` only has an effect if you also set `cleanBuild: false` on the Kiss config. With the default `cleanBuild: true`, the whole build folder — including any previous `sitemap.xml` — is emptied before generation starts, so there's never an existing file left for `.sitemap()` to find.

### .llms()

Writes an [`llms.txt`](https://llmstxt.org) into the root of the build folder: the curated index of your site for an agent or a tool pointed at it, such as a coding agent or an MCP server reading your docs. It is not search optimisation. No search or answer engine documents reading the file, Google says its AI features need no "AI text files", and studies of hundreds of thousands of sites found no link between having one and being cited (2026). AI search finds a kiss site the way search does, through its indexable HTML. It is `.sitemap()`'s sibling — same registry, same titles, a different reader — so the two can never drift apart. Where the sitemap lists each page, `llms.txt` links each page's Markdown copy (see **Markdown copies for agents** below), which is what the llmstxt.org spec asks its links to point at. It needs `siteUrl`, a `title` and a `summary`; without any of them, or if the file cannot be written, the build fails (`<llms>` in `err.failures`).

```js
kiss
  .page({
    view: 'index.hbs',
    title: 'A1K9 Training',
    description: 'Dog training and behaviour work in South Wales',
  })
  .pages({ view: 'courses/course.hbs', model: 'courses', path: 'courses' })
  .page({ view: 'rota.hbs', ignoreLlms: true }) // in the sitemap, out of the index
  .generate()
  .sitemap()
  .llms({
    title: 'A1K9 Training',
    summary: 'Dog behaviour and obedience training in South Wales.',
    sections: { root: 'Pages', courses: 'Courses' },
    notes: 'src/content/llms-notes.md',
  })
```

writes:

```markdown
# A1K9 Training

> Dog behaviour and obedience training in South Wales.

## Pages

- [A1K9 Training](https://a1k9training.co.uk/index.md): Dog training and behaviour work in South Wales

## Courses

- [Bronze obedience](https://a1k9training.co.uk/courses/bronze-obedience.md): Six weeks, group class
```

**The options**: `title` is the `# ` heading and `summary` the `> ` blockquote — and `summary` (like the optional `notes`, which becomes a trailing `## Notes` section) is either the text itself or a path, relative to your working directory, to a `.md`/`.txt` file holding it, so a long summary can live beside the rest of your content. `sections` maps a top-level path segment to a heading (`{ courses: 'Courses' }`); the key `root` names the section holding pages with no path (default `Pages`), and any segment you do not map is title-cased (`behavioural-consultations` → `Behavioural Consultations`). `overwrite` (default `true`) behaves exactly as the sitemap's.

**Which pages are listed**: every registered page, grouped by the first segment of its `path` with the root group first, in registration order. A page opts out with `ignoreLlms: true`, and a page already out of the sitemap (`ignoreSitemap: true`) or not being built at all (`generate: false`) is out of `llms.txt` too — the index is a subset of the site the sitemap describes, never a superset. `llmsSection: 'Name'` puts one page under a heading of your choosing regardless of its path. Each entry is `- [title](url): description`, with the description omitted when the page has none and the title falling back to the page's slug, title-cased. Each URL is the page's Markdown copy (`…/courses/bronze-obedience.md`, `…/index.md` for the home page); on a site with `markdownCopies: false`, and for a page that turns its copy off, it is instead the same string that page's own `{{canonical}}` renders.

It is chainable, can be called before or after `.generate()` (or from its callback, when the pages have already rendered: their Markdown copies are written then, before `llms.txt`), and is re-run by a whole-site watch rebuild like `.sitemap()`. Its callback receives the rendered text (`kiss.llms(options, (text) => …)`), and the file it wrote is reported as the build report's `llms`.

### Markdown copies for agents

When the build calls `.llms()`, every HTML page it writes gets a Markdown copy beside it: `about.html` → `about.md`, and a directory index `courses/index.html` → `courses/index.md`. That is the [llmstxt.org](https://llmstxt.org) convention — a clean Markdown version of a page at the same URL with `.md` on the end — so an agent reading `llms.txt` gets each page's content without its markup. A build that does not call `.llms()` writes no copies, since nothing would link them; a learning package has no use for them either. `markdownCopies: true` writes them anyway. Before 2.8.0 every build wrote them.

The copy is converted from the HTML the build **wrote**, not from your templates or models: what a reader is shown is what the agent reads. kiss takes the page's `<main>` element — or `<body>` when the page has no `<main>` — removes every `<nav>`, `<script>`, `<style>` and `<template>` inside it, and converts what is left with [turndown](https://github.com/mixmark-io/turndown): `#` headings, fenced code blocks that keep their `language-` class, and GitHub-style tables. A layout with a `<main>` around the page's own content therefore gets copies without its header, footer and menus; a `<nav>` inside `<main>` (a docs table of contents) is dropped too. `<noscript>` is kept: an agent runs no script, so its fallback is what that reader gets.

```js
new Kiss({ markdownCopies: { selector: 'article' } }) // convert <article> instead
new Kiss({ markdownCopies: true }) // copies whether or not the build calls .llms()
new Kiss({ markdownCopies: false }) // no copies at all, even with .llms()
kiss.page({ view: 'thanks.hbs', config: { markdownCopies: false } }) // none for this page
```

`markdownCopies: false` is shorthand for `{ write: false }` and `true` for `{ write: true }`; the default is `{ write: 'llms' }`. Every spelling works site-wide and per page. A page's own block is merged over the site's, so a page that sets only `{ write: true }` keeps the site's `selector`.

**What gets one,** when copies are written: every page written as HTML, including your `404` page and a page with `ignoreSitemap` or `ignoreLlms` — the copies are for every page, `llms.txt` is the curated list of them. A page written with another `ext` (`json`, `xml`) and a `generate: false` page get none. A selector that matches nothing on a page, or matches an element with nothing in it (a script-rendered `<main id="app">`), falls back to `<body>` for that page rather than writing an empty copy. A selector that is not valid CSS fails every page, with an error naming `config.markdownCopies.selector`.

**Links:** every link in a copy is the `href` its page wrote, and because the copy sits in the same folder, a relative link resolves from `about.md` exactly as from `about.html` — the broken-link check has already checked them against the page. A parenthesis in a URL comes out escaped (`a\(b\)`), which is the Markdown spelling of the same address. The check does **not** read the copies themselves or `llms.txt`'s links to them; those are generated from the same output path the page is written to, so they are right by construction rather than by a check.

**When a copy cannot be made**, its page fails and `.complete()` rejects, as for any page that cannot be written. A conversion that throws stops the page before either file is written; a copy whose own write fails leaves the HTML already written on disk, under a page the report marks as failed. That is deliberate — `llms.txt` links the copy, and a build that passed while linking a copy that is not there would be the silent failure kiss exists to prevent. The build report names each copy as `pages[].markdown` (`null` for a page that wrote none), so `npx kiss-ssg check` shows them. A dev build writes copies too, and a whole-site rebuild removes a copy no page writes any more.

**Hosting:** the copies are ordinary files in the build folder and are published with it. A host that processes Markdown itself would turn them back into pages — classic GitHub Pages publishing from a branch runs Jekyll, which does that unless the build folder has a `.nojekyll` file. This has not been measured against a live deployment; a site deployed with `actions/upload-pages-artifact`, as this guide's own site is, publishes the folder as it is.

### .feed()

Writes an RSS 2.0 feed into the root of the build folder: the third file derived from the same registry as `sitemap.xml` and `llms.txt`, so an item can never name a URL your site does not serve. One `<item>` per page that carries a date, newest first. It needs `siteUrl` and a `title`; without either, or if the file cannot be written, the build fails (`<feed>` in `err.failures`).

```js
kiss
  .pages({
    view: 'blog/post.hbs',
    model: 'posts', // each post's JSON carries its own `date`
    path: 'blog',
  })
  .page({ view: 'blog/index.hbs', path: 'blog' }) // no date: not an item
  .generate()
  .sitemap()
  .feed({
    title: 'A1K9 Training — the blog',
    description: 'Dog behaviour and obedience training in South Wales.',
    section: 'blog',
    limit: 20,
  })
```

writes `public/feed.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>A1K9 Training — the blog</title>
    <link>https://a1k9training.co.uk/</link>
    <description>Dog behaviour and obedience training in South Wales.</description>
    <atom:link href="https://a1k9training.co.uk/feed.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>Tue, 03 Feb 2026 00:00:00 GMT</lastBuildDate>
    <item>
      <title>Loose-lead walking</title>
      <link>https://a1k9training.co.uk/blog/loose-lead-walking</link>
      <guid isPermaLink="true">https://a1k9training.co.uk/blog/loose-lead-walking</guid>
      <pubDate>Tue, 03 Feb 2026 00:00:00 GMT</pubDate>
      <description>Six weeks, one lead, no pulling.</description>
    </item>
  </channel>
</rss>
```

**The options**: `title` (required) is the channel's `<title>` and `description` its `<description>`. `section` limits the feed to one top-level `path` segment (`'blog'`) — omit it and every page is a candidate. `limit` (default `20`) caps the items, `filename` (default `feed.xml`) names the file inside the build folder (a name that resolves outside it is refused), and `overwrite` (default `true`) behaves exactly as the sitemap's.

**Where the dates come from**: `dateField` (default `'date'`) names one field, and it is read from the page's options first and its resolved model second — so a post can be dated in its `.page()`/`.pages()` call or in its own `.json`, and either way it is the same key. A `Date`, epoch milliseconds, or any string `new Date()` parses is accepted; a value that cannot be read logs one warning and the page is treated as undated.

**Which pages are items**: every page with a readable date, newest first (the URL breaks a tie so the order is the same on every machine). A page with no date is simply left out — most of a site is undated, and that is not a mistake worth a warning. A page opts out with `ignoreFeed: true`, and a page already out of the sitemap (`ignoreSitemap: true`) or not being built at all (`generate: false`) is out of the feed too. Each `<link>` and `<guid>` is the same string that page's own `{{canonical}}` renders, and the `<title>`/`<description>` are derived exactly as `llms.txt` derives them.

`<lastBuildDate>` is the newest item's date rather than the wall clock, so two identical builds produce byte-identical files and a feed you commit does not churn. It is chainable, can be called before or after `.generate()`, and is re-run by a whole-site watch rebuild like `.sitemap()` and `.llms()`. Its callback receives the rendered document (`kiss.feed(options, (xml) => …)`), and the file it wrote is reported as the build report's `feed`.

### .robots()

```js
kiss.page({ view: 'index.hbs' }).sitemap().robots().generate()
```

writes `public/robots.txt`:

```
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

**That last line is the point.** The block above it is boilerplate you can hand-write — and probably have. What a hand-written `robots.txt` cannot do is stay in step with the build: this one is produced by the same `toAbsoluteUrl` join as every `<loc>`, so the sitemap a crawler is pointed at is character-for-character the one `.sitemap()` wrote, and it moves with [`links.trailingSlash`](#host-url-policy). It is emitted **only when this build calls `.sitemap()`** — advertising a `sitemap.xml` that was never written is a fetch error in every crawler that reads the line.

Same lifecycle as `.sitemap()`, `.llms()` and `.feed()`: chainable, callable before or after `.generate()`, callable on either side of `.sitemap()` (both give the same file), re-run by a watch rebuild. A `robots.txt` that cannot be written fails the build (`<robots>` in `err.failures`), like the other three.

```js
kiss.robots({
  agents: [
    { userAgent: '*', disallow: ['/admin/', '/tmp/'] },
    { userAgent: 'BadBot', disallow: '/', crawlDelay: 10 },
  ],
})
```

`agents` is one block per crawler; `userAgent`/`allow`/`disallow` at the top level are the shorthand for a single block, and each takes a path or an array. `sitemap` is `true` (the default), `false`, or a URL or path — or an array — to advertise instead of this build's own. `overwrite: false` leaves a `robots.txt` you keep in `src/assets/` exactly where it is. A path containing whitespace is dropped rather than written, because one directive is one line and there is no escape for a newline.

`report().robots` is `{ file, agents, disallowAll, blocked, sitemaps }`, or `null` when you never called the method — an object rather than a bare path, unlike `sitemap` and `feed`, for one reason:

> **`disallow: '/'` removes your site from search.** It is one character from the bare `Disallow:` that means the opposite, and nothing else about the build looks wrong afterwards. So it logs a `notice` on **every** build that emits it, and `disallowAll` is on the report — which means a staging crawl policy that reaches production shows up in a `kiss-ssg check` diff rather than in Search Console a month later. The alarm is raised by the `*` block or by a search engine's own crawler: Googlebot, Bingbot, Applebot, DuckDuckBot, Yandex, Baiduspider, and the AI search crawlers `OAI-SearchBot`, `Claude-SearchBot` and `PerplexityBot`, each of which takes the site out of that engine's results or answers. A whole-site block on any other agent — a training token such as `GPTBot`, `ClaudeBot`, `Google-Extended` or `Applebot-Extended`, an archive such as `CCBot` — leaves the site in search, so it raises no notice; it is listed in `blocked` and in one `info` line instead.

kiss never infers a `Disallow` for you. In particular **`ignoreSitemap` does not imply one**, and the omission is deliberate: blocking a crawler stops it fetching the page, which stops it seeing a `noindex`, which can leave the URL indexed with no snippet — worse than leaving it crawlable. Keeping a page out of the sitemap and keeping a crawler out of a page are different intents, and you state the second explicitly.

### Host URL policy

Two of the things kiss emits are decided by your **host**, not by the generator. Both are config keys, and both default to what kiss has always done, so an existing site does not move.

#### Where the site is deployed: `host`

`host` says it once: `'netlify'`, `'cloudflare'`, `'firebase'`, `'vercel'`, `'github-pages'`, or a list of them for a site deployed to more than one. It is `null` by default, because kiss does not guess. Each host sets the host file for every concern that has one: [Redirects](#redirects) and [Cache headers](#cache-headers). A concern's own `format` still wins, so a site that keeps its headers in `netlify.toml` says so:

```js
new Kiss({ host: 'netlify', cacheHeaders: { format: 'none' } })
// _redirects from the aliases; no _headers: netlify.toml stays in charge
```

| `host`           | `redirects.format` it sets | `cacheHeaders.format` it sets                                                      |
| ---------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| `'netlify'`      | `'netlify'` (`_redirects`) | `'netlify'` (`_headers`)                                                           |
| `'cloudflare'`   | `'netlify'` (`_redirects`) | `'cloudflare'` (`_headers`)                                                        |
| `'firebase'`     | `'firebase'`               | `'firebase'`                                                                       |
| `'vercel'`       | `'vercel'`                 | none yet: the build warns, and `cache-headers.json` has the list                   |
| `'github-pages'` | `'none'`                   | `'none'`: GitHub Pages cannot be configured (it sends `max-age=600` on everything) |

A name kiss does not know throws at `new Kiss()`, with every known one listed. `host` never sets `links.trailingSlash`: Firebase's slash policy is in your `firebase.json`, not in the host's name, so that stays its own statement (below).

#### The trailing slash on a directory index

`links: { trailingSlash: true }` by default. Measured live on 2026-09-16 — not inferred:

| Host                                                                                                                            | `/courses/` (a directory index)                                            | `/about` (a file page)                                                        |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Netlify** — verified on `www.a1k9training.co.uk`                                                                              | **200**; bare `/courses` 301s here                                         | **200**; `/about/` 301s here                                                  |
| **Firebase Hosting** with `cleanUrls: true` + `trailingSlash: false` — verified on `learna.ac.uk`                               | 301 → `/courses`; the **bare** form is 200                                 | **200**; `/about/` 301s here                                                  |
| **GitHub Pages** — file pages measured on a live deployment (relayed to this branch by a clean-room session, not measured here) | _unverified for a real directory index_                                    | **200**; `/about.html` is also 200, `/about/` **404s**, and nothing redirects |
| Cloudflare Pages, nginx                                                                                                         | _unverified — each has a trailing-slash mode; measure your own deployment_ | _unverified_                                                                  |

The two verified hosts **agree on file pages and contradict each other on directory indexes**, so no single default can be right for both. `true` matches Netlify and is what kiss has always emitted; `false` matches that Firebase configuration:

```js
new Kiss({ siteUrl: 'https://example.com', links: { trailingSlash: false } })
// {{canonical}} on courses/index.html → https://example.com/courses
// its <loc>, its llms.txt entry, its feed <link> and {{link "courses/index"}} → the same
```

The setting moves **every URL kiss derives for a page, together** — `{{canonical}}`, `{{link}}`, `<loc>`, `llms.txt`, the feed and an alias's target. That is the point: a page advertised at `/courses` but linked as `/courses/` ships a redirect hop on every internal click. It deliberately does **not** move:

- `{{isActive}}` — page identity is not a host policy, and a nav highlight must not depend on where you deploy. `/about`, `/about/` and `about/index.html` stay one key either way.
- a trailing slash **you** wrote — `{{absUrl '/courses/'}}` is still `https://example.com/courses/`.
- file extensions, and the site root, which is `https://example.com/` under both.

One consequence worth knowing: on Firebase with `cleanUrls` + `trailingSlash: false`, `about.html` and `about/index.html` are both served at `/about` — so `extensionLess` stops being a URL decision there and becomes purely an output-path one. On Netlify the two shapes stay distinct.

If you are not sure what your host does, measure it rather than guess: deploy once, then `curl -sI https://yoursite/some-section/` and `curl -sI https://yoursite/some-section` and see which returns 200 and which returns 301.

#### The redirect file format

See [Redirects](#redirects) below. `_redirects` is a Netlify and Cloudflare Pages file; Firebase and Vercel read their own, so kiss writes no host file until you name one. `redirects: { format: … }` says which, and `redirects.json` carries the rules as data whatever you pick.

### Redirects

A page's `aliases` are the old URL paths it now answers. There is no method to call; an alias is a property of a page, not a file you ask for.

An alias is a fact about your site — "this page used to answer `/old`" — and that fact is portable. Every alias is a **permanent** redirect: `redirects.json` records `status: 301` on each rule so a consumer has the code in the data rather than hardcoding it, but there is no way to ask for a `302`, a `308` or a `410`, and no forced or wildcard rules. The field marks the place such a thing would live, not a setting. The file it goes into is one host's encoding of it, and hosts disagree. So every settled build with an alias writes `redirects.json` — the host-neutral list — **always**, and then whatever host encodings `config.redirects.format` names beside it.

**`format` is unset by default, and takes a list.** kiss does not guess where you deploy: with no `format` you get the IR and no host file. Because every version before this one always wrote `_redirects`, a build that has aliases and no `format` logs one warning telling you what to set — an explicit `'none'` or `[]` is a decision and stays silent.

```js
new Kiss({ redirects: { format: ['netlify', 'firebase'] } })
// writes redirects.json, _redirects AND redirects.firebase.json
```

A list because a site can legitimately deploy to more than one host — Netlify previews and Firebase production is a real shape, and choosing one at build time would mean building twice. A bare string or a single function is a list of one. Duplicates collapse, order is kept, and a typo anywhere in the list throws at `new Kiss()` rather than being quietly dropped. So does a block that is not an object: `redirects: 'netlify'` (and `cacheHeaders: 'netlify'`) is refused, because the format goes inside it, `{ format: 'netlify' }`. So is `false`: to write no host file, say `{ format: 'none' }`.

| `redirects.format`    | Writes                                          | For                                                                                                                                          |
| --------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `'netlify'`           | `_redirects`                                    | [Netlify](https://docs.netlify.com/routing/redirects/), [Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/redirects/) |
| `'firebase'`          | `redirects.firebase.json` — a fragment to merge | Firebase Hosting, which ignores `_redirects` entirely                                                                                        |
| `'vercel'`            | `redirects.vercel.json` — a fragment to merge   | Vercel                                                                                                                                       |
| `'htaccess'`          | `redirects.htaccess` — a fragment to `Include`  | Apache                                                                                                                                       |
| `'none'` / `[]`       | nothing but the IR                              | a site that owns its own redirects                                                                                                           |
| _unset_ (the default) | nothing but the IR, plus one notice             | a site that has not said where it deploys                                                                                                    |
| a function            | whatever it returns                             | anything else — nginx, Apache, a CDN API                                                                                                     |

The Firebase, Vercel and Apache formats emit **a fragment**, not a `firebase.json`, a `vercel.json` or a `.htaccess`. Your real config file holds hosting targets, headers, rewrites and often years of hand-maintained redirect history; kiss will not rewrite it. Merge the fragment on your own terms — for Apache, by `Include`-ing `redirects.htaccess` or concatenating it. (That fragment uses mod_alias `Redirect`, not `RewriteRule`: a rewrite's left-hand side is a regex, so an alias containing a `.` would match more paths than the one it names.)

A custom writer is `(rules, { buildDir, config }) => [{ file, contents }]` — or one entry, or nothing at all. **It does not have to start from scratch**: every built-in encoder is a named export, so a writer can compose one rather than reimplement it.

```js
import Kiss, { renderRedirects, renderFirebaseRedirects } from 'kiss-ssg'

new Kiss({
  redirects: {
    format: (rules) => [
      // Netlify's exact bytes, somewhere else, plus a rule of your own
      {
        file: 'edge/_redirects',
        contents:
          renderRedirects(rules) + '/vendor/* https://cdn.example/:splat 200\n',
      },
      {
        file: 'hosting/redirects.json',
        contents: renderFirebaseRedirects(rules),
      },
    ],
  },
})
```

`renderRedirects`, `renderRedirectsJson`, `renderFirebaseRedirects`, `renderVercelRedirects` and `renderHtaccessRedirects` are all `(rules) => string` over the same list your writer is handed. Paths are relative to the build folder and one that escapes it is refused. A writer that throws **fails the build**, exactly as a failed write does: a redirect writer that dies quietly would be the silent no-op this whole block exists to end. An unknown format name throws at `new Kiss()` rather than writing nothing.

```js
new Kiss({
  redirects: {
    format: (rules) => ({
      file: 'redirects.conf',
      contents: rules
        .map((r) => `rewrite ^${r.from}$ ${r.to} permanent;`)
        .join('\n'),
    }),
  },
})
```

You do not need a writer to do this, though: `report().redirects.rules` is the same `[{ from, to }]` list, so a deploy script can read `kiss.report()` after `.complete()` and write any format it likes without kiss knowing the host exists.

```js
kiss
  .page({ view: 'about.hbs', aliases: ['/about-us', '/team.html'] })
  .pages({
    view: 'blog/post.hbs',
    model: 'posts', // a renamed post's own JSON carries `"aliases": ["/news/2024/thing.html"]`
    path: 'blog',
  })
  .generate()
```

writes `public/_redirects` (and `public/redirects.json` beside it):

```
/about-us /about 301
/news/2024/thing.html /blog/thing 301
/team.html /about 301
```

The target is the page's canonical path — `/`, `/courses/`, `/about` — the same string that page's own `{{canonical}}` renders and its `<loc>` in `sitemap.xml` carries, so a redirect can never point at a URL your site does not serve. Sources are written as you gave them, with a leading `/` added and any `?query` or `#fragment` dropped; a trailing slash is kept, because `/old/` and `/old` are two different paths to a host and you are the one who knows which was linked. Lines are sorted, so two identical builds write identical bytes and a committed `_redirects` does not churn.

On a `.pages()` fan-out the aliases belong to **each record**, never to the registration: `.pages({ aliases: [...] })` is not broadcast over the fan-out, because one source path redirecting to N different pages is not a redirect. Put them in the model item. A page with `generate: false` contributes none — there would be nothing at the other end.

A site with no aliases writes **no file at all**, not an empty one and not an empty IR, so a hand-written `_redirects` you keep in `src/assets/` is copied into the build and left alone. An alias is one plain path, and a character kiss does not know to be plain is refused: letters, digits, `- . _ ~`, a `%XX` escape, `/`, `$ & ' , ; =`, a `:` inside a segment (`/a:b`) and any non-ASCII letter (`/café`) are kept. A space or a line break is dropped, because the file is space-separated columns and one rule per line; so is anything a host reads as pattern syntax (`*`, `{a,b}`, `[a-z]`, `(x)`, `+`, `!`, `@`, `?` and a segment starting with `:` such as `/blog/:slug`), and a bare query or fragment (`?utm=1`). The build warns, naming the alias and the page, and `report().redirects.dropped` lists each as `{ alias, page, reason }` with `reason` one of `whitespace`, `pattern` or `query-only` (`kiss-ssg check --summary` prints one `alias dropped:` line for each). And if the file cannot be written the build fails, the way a page that cannot be written fails it — a site published without its redirects is a site whose old URLs 404.

**Three findings ride along**, all advisory and all in `report().redirects` (`{ file, aliases, removed, collisions, moved, rules, json, formats, files }` — `formats` is the list that ran, `file` is the first host file, `files` is the complete and authoritative list, or `null` when there is nothing to say — no alias anywhere in the site, no removal and no move):

- `removed` — pages the **last record** wrote that this build does not, minus any an alias now covers: a page that vanished with no redirect. It is the one finding that needs a recorded knowledge base (see [Recording the knowledge base](#recording-the-knowledge-base)); without `AIKB/last-build.json` it is empty, and an unreadable one is treated the same way. Paths are compared build-relative on both sides, so a record made from one working directory and a check run from another still agree, and are reported as the URL a browser asked for (`/old.html`, `/old/`) — the same string to put in `aliases`; the canonical spelling (`/old`) covers too.
- `moved` — a page the **last record** and this build both have, paired by its `id` rather than by its path, whose output path changed and whose old path no alias covers: `{ id, from, to }` per page, sorted by `from`. It needs a record too, and an `id` on **both** sides, so it follows a page whose identity is stable — a `.page()` page whose `path`, `slug` or `ext` moved, or any page (a fan-out record included) carrying an explicit `id` — and not one whose identity moved with it: a `.pages()` item's default id embeds its slug (`blog/post/<slug>`), so renaming a post's slug changes the id as well and the event reads as a `removed` instead. Under `ids: 'path'` every default id is the page's path, so it moves with the page: there, `moved` follows explicit ids only. Ids pair only when the last record used the same `ids` setting, so switching it reports no false moves. A move suppresses the matching `removed`, so one rename is one finding.
- `collisions` — aliases a live page already answers, by its canonical path (`/about`) or by the file itself (`/about.html`), and any source two pages both claim. On both hosts a non-forced rule whose source is a real file is **silently ignored** — the line does nothing at all, with no error anywhere — which is why this is worth saying out loud.

Under `--summary` they print as `  removed without redirect: <path>`, `  moved without redirect: <from> -> <to> (<id>)` and `  alias collides with a page: <path>`; the build log's `notice` for a move carries the fix with it (`add "<from>" to that page's aliases`). None of them changes `ok`, and none changes the exit code.

### Cache headers

A file kiss content-hashed (`assets: { hash: true }`, and the consent client `kiss-consent.<hash>.js`) has its bytes in its name, so a browser can keep it for a year and never be wrong. kiss writes the host file that says so, `Cache-Control: public, max-age=31536000, immutable`, for **those files only**:

- **Never an unhashed file.** A photograph replaced under its old name would stay stale in returning visitors' browsers for as long as the header said. Give an image or font that changes now and then a day (`public, max-age=86400, stale-while-revalidate=604800`) in your own config.
- **Never HTML.** A page answers at several URLs (`/about`, `/about.html`, `/courses/index.html`), so a rule for one misses the others. Netlify already serves HTML with `public, max-age=0, must-revalidate` (measured on five sites, 2026-11-04).

`cacheHeaders.format` picks the file, and [`host`](#where-the-site-is-deployed-host) sets it when you leave it unset:

| `cacheHeaders.format`        | Writes                                             | Notes                                                                                                                                                      |
| ---------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'netlify'` / `'cloudflare'` | `_headers`: each hashed file by exact path         | Rebuilt on every deploy, so the paths never go stale. A `_headers` you keep in `src/assets/` keeps every line; kiss appends its marked block after it      |
| `'firebase'`                 | `cache-headers.firebase.json`: a fragment to merge | Patterns, not paths (`regex` for `.<8 hex>.css` and `.js`, and the consent client), so you merge it into `firebase.json` once and it stays right           |
| `'none'` / `[]`              | nothing but the list                               | a site that sets its own headers (`netlify.toml`)                                                                                                          |
| _unset_, no `host`           | nothing but the list, and the audit's `host-unset` |                                                                                                                                                            |
| a function                   | whatever it returns                                | `(rules, { buildDir, config }) => [{ file, contents }]`; `renderHeadersBlock`, `renderFirebaseCacheHeaders` and `renderCacheHeadersJson` are named exports |

`cache-headers.json` (`{ version: 1, rules: [{ path, headers }] }`) carries the list whatever you pick, and only when the build hashed something. Nothing is written in dev, nor by a failed build. `report().cacheHeaders` is `{ rules, files, formats, unset, merged }`, or `null` when nothing was written.

On Firebase, a file kiss did not hash but whose name looks hashed (`vendor/lib.deadbeef.js`) matches the pattern too and would be cached for a year: the build names it in a warning, so you can rename it.

**Not yet measured, so not stated here:** which wins on Netlify when `_headers` and `netlify.toml` both set `Cache-Control` for one path, and how Firebase orders a `regex` header rule against your own `source` globs. Check your deploy with `curl -sI` on one hashed file until this section says.

### Security headers

`securityHeaders: true` adds a short set of security headers to the same host files as the [cache headers](#cache-headers), in a marked block of its own after theirs. It is **off by default**: a header changes what a browser allows on a site that already works.

```js
new Kiss({ host: 'netlify', securityHeaders: true })
```

It writes only the headers a site sets once and never touches again, with the values in OWASP's HTTP Headers Cheat Sheet:

| Header                      | Value                                      |
| --------------------------- | ------------------------------------------ |
| `Strict-Transport-Security` | `max-age=63072000`                         |
| `X-Content-Type-Options`    | `nosniff`                                  |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`          |
| `Permissions-Policy`        | `geolocation=(), camera=(), microphone=()` |

- **No `includeSubDomains` or `preload` on HSTS.** Both are slow to undo and safe only once every subdomain serves HTTPS (a `mail.` or `old.` subdomain on plain HTTP would be unreachable for two years); add them in your own `_headers` when that is true.
- **No Content-Security-Policy, framing header (`X-Frame-Options`, `frame-ancestors`) or `Cross-Origin-Opener-Policy`.** Each protects more and costs more: a CSP blocks every widget you add later until the policy changes, denying framing stops Moodle showing a [learning package](#learning-packages), and COOP can break pop-up payment and sign-in windows. Add one in your own `_headers` when the site has a reason; the `kiss-security` skill says how.
- **Check for location, camera and microphone first.** `Permissions-Policy` turns them off for the page and every frame in it, so a map's "my location" button or a video-call embed stops working, on the live site only (the dev server sends no headers). If the site uses one, set your own `Permissions-Policy`, such as `geolocation=(self)`: in `_headers`, and kiss then leaves that header to you; on Firebase, in `firebase.json` after you merge kiss's fragment, which always carries all four.
- **Never `X-XSS-Protection`**: deprecated, and it can open holes in a site that is otherwise safe.
- **Your own headers win.** A header your `src/assets/_headers` already sets, for any path, is left out of kiss's `_headers` block, and the build says which it left to you. The Firebase fragment always carries all four, since Firebase never reads `_headers`.

[`host`](#where-the-site-is-deployed-host) picks the file: `_headers` for `'netlify'` and `'cloudflare'`; `security-headers.firebase.json`, a fragment to merge into `firebase.json`, for `'firebase'` (Firebase replaces HSTS on its own `*.web.app` subdomains, so only a custom domain serves it). `'vercel'` has no file yet and the build warns; `'github-pages'` cannot set headers. `security-headers.json` (`{ version: 1, rules: [{ path: '/*', headers }] }`) carries the list whatever the host. Nothing is written in dev, nor by a failed build. **Turning it off with `cleanBuild: false`**, where the build folder is kept, leaves an earlier build's block and files in it, still live: the build warns and names them, and you delete them. kiss never deletes them itself, because several `Kiss` instances can share one folder and another one's headers look the same. The cache headers warn the same way when nothing is hashed.

### Learning packages

A page that names a `package` is zipped into a learning package that a learning management system (Moodle, or any LMS that reads IMS content packages or SCORM 1.2) imports. kiss owns the format: which pages are in a package, the files they need, the manifest, the zip and, for SCORM, the connection to the LMS. Your site owns the course: its lessons, how a learner moves through them, and what it records. `examples/13-course-packages` (`npm run eg13`) builds both shapes below.

```js
const kiss = new Kiss({
  packages: {
    format: ['imscp', 'scorm12'],
    title: (id, pages) => pages[0].model.lesson,
  },
})
kiss.page({
  view: 'espresso/grind.hbs',
  id: 'espresso-grind',
  package: 'espresso-basics',
  model: { lesson: 'Espresso basics' },
})
```

**A member page, and its layout.** Nothing in a member page is special but its links: they are relative, so the page works wherever the LMS unpacks the zip.

```hbs
{{! src/layouts/lesson.hbs }}

<html lang='en'>
  <head>
    <meta charset='utf-8' />
    <title>{{title}}</title>
    <link rel='stylesheet' href='{{root}}{{asset "css/course.css"}}' />
    {{scormBridge complete=complete}}
  </head>
  <body><main>{{#block 'body'}}{{/block}}</main></body>
</html>
```

```hbs
{{! src/pages/espresso/grind.hbs: one folder down, so root climbs one level }}
{{#extend 'lesson' root='../'}}
  {{#content 'body'}}<h1>The grind</h1><p>…</p>{{/content}}
{{/extend}}
```

`root` and `complete` are values the page passes in its `{{#extend}}` hash, and the layout reads as `{{root}}` and `complete=complete`. kiss does not set `root`: a page that leaves it out gets an empty string, and its stylesheet link is then right only at the build root. Give every member page its climb back to the build root (`""`, `"../"`, `"../../"`). A page that should count as complete as soon as it is seen passes `complete="seen"` the same way. Leaving it out is `complete="manual"`, where the page's own script says when it is done.

**A page joins a package by naming it**, `package: '<id>'`, a lowercase slug (`espresso-basics`). Every page that names the same id is in that package, in the order the pages were registered. `packageSection: 'Part 1'` groups a page under a heading in the LMS's table of contents. Each zip is written to `<dir>/<id>.<format>.zip`, at the end of `complete()`, beside the pages; a dev build writes none, with one notice.

**A member page needs an `id`, and the id is a promise.** The LMS keeps a learner's record against the identifier kiss makes from the page's `id`, and matches the pages of a new upload to the old by it: change the id and the learner's progress on that page is gone. So the identifier depends on the id alone, never on the page's path or position, and a member page with no usable id fails the build. An id that is already a valid XML name (`espresso-grind`) is used as it is; any other (`espresso/grind`) is cleaned and given a short hash of itself, so two ids never share an identifier.

**`config.packages`** (`false` turns packaging off; any value but settings, `true` or `false` fails, so `packages: 'scorm12'` is not a shorthand — write `packages: { format: 'scorm12' }`):

| Key       | Default      | What it does                                                                                                                                                                                                                                                                                                                |
| --------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`  | `'imscp'`    | `'imscp'`, `'scorm12'`, or both as an array: each package is written once per format, from the same pages                                                                                                                                                                                                                   |
| `dir`     | `'packages'` | The folder in the build the zips go in                                                                                                                                                                                                                                                                                      |
| `title`   | `null`       | `(id, pages) => string`, the package's title in the LMS; `pages` are `{ id, title, options, model }`. Default: the first page's title                                                                                                                                                                                       |
| `only`    | `null`       | A list of package ids to write; the rest are skipped, and an id that names no package is a notice                                                                                                                                                                                                                           |
| `schemas` | `false`      | `true` puts the SCORM 1.2 schema files (`imscp_rootv1p1p2.xsd`, `adlcp_rootv1p2.xsd`, `ims_xml.xsd`) at the root of each SCORM 1.2 package and names them in its manifest, for an LMS or conformance checker that wants them. Moodle does not. kiss's tests validate every SCORM 1.2 manifest it writes against these files |

**A site of packages only gets three audit findings that do not apply to it**: `og-image-missing`, `favicon-missing` and `not-found-missing`. An LMS opens the pages; nobody shares them, sees them in a browser tab or types their URL wrong. Turn the three off, with the reason in a comment: `audit: { ignore: ['og-image-missing', 'favicon-missing', 'not-found-missing'] }` (§ Checking a build). `examples/13-course-packages` does.

**A package carries what its pages need, and nothing else.** Each member page's resource in the manifest lists every file that page needs, so a stylesheet two pages share is listed on both, and is in the zip once. kiss follows each page's stylesheets (and their `url()` and `@import`), images (`src`, `srcset`, `poster`, SVG `use`), icons, inline `style` and `<style>`, and embedded pages (`iframe`, `object`, `embed`, read like a page), and roots the zip at the deepest folder that holds all of it, so a shared `assets/` folder above the lessons is inside. It packs only files this build wrote, so a stale file in the build folder can never get in. A link (`<a>`) to another member page is kept; it is not followed. A link to a file that is not a page (a PDF handout, a worksheet) is a download, and packed like an image. What a package cannot carry is reported in `report().packages[].outside`, each with its reason, and left out:

- a root-relative URL (`/css/site.css`): an LMS serves a package from wherever it unpacks it, not from a site root;
- a link to a page that is not in the package, or a folder or extension-less link, which an LMS does not resolve to an `index.html`;
- an absolute URL to your own site, or an absolute `<base href>`;
- a reference whose capitals and small letters differ from the file's (`img/App.png` for `img/app.png`): Windows and macOS find the file, an LMS server does not;
- a file this build did not write. A pipeline step that writes into the build folder declares the file in its `outputs` (§ An asset pipeline).

Write a member page's asset URLs relative to the page (`{{root}}{{asset 'css/site.css'}}`, as `root` is used in the examples) and link its pages with `{{link}}`, which on a member page renders the file relative to it (§ Link to a page by its identity), and its package is complete.

**The same pages give the same bytes.** Every entry is stored, not compressed, with fixed dates, in a fixed order, so a rebuild of an unchanged lesson writes an identical zip, and `report().packages[].hash` tells you which packages changed and need uploading again. `kiss-ssg check` lists them for you, against the last recorded build or `--against` a report you kept (§ Checking a build).

**What the build tells you.** The build log prints a `Package:` line for each zip it wrote, with its title, pages and files, and a `package outside:` notice for each reference a package left out. `report().packages` is a list of `{ id, format, file, title, hash, pages, files, bytes, outside }`: `file` the zip, `pages` the member pages' output paths in table-of-contents order, `files` the number of entries in the zip (its manifest included), `bytes` its size (for an LMS's upload limit), and `outside` a list of `{ page, href, reason }`. It is `null` when the build wrote no package: packaging is off, no page names a package, or the build failed.

#### Two ways to build a lesson

**One SCO per page.** Each member page is a SCO: the LMS tracks each one, and its table of contents is the navigation. Do not link the pages to each other: a link from one SCO to another opens the second inside the first, so the report lists any such link for a SCORM package. This suits a lesson of a few pages a learner reads in order.

**One SCO, many views.** The lesson is one page, whose own navigation shows one view at a time, each with its own address (`#steaming`), so the browser's back button works: a lesson overview, a topic, a tab of a topic. It is one SCO, so one session and one attempt in the LMS, and every answer the page records lands in it. Hide the LMS's own table of contents (it has one item) and the lesson has the whole window. This suits a lesson with its own structure, such as topic cards that open tabbed topics.

The views, the navigation between them and any question are your page's own markup and script: kiss gives you the bridge, not the course. `examples/13-course-packages/src/pages/milk/index.hbs` is a short working version to start from: sections marked `data-view`, a `hashchange` handler that shows one of them, links between them by `#name`, a bookmark of the view the learner is on so they resume there, a quiz whose answers come back on the learner's next launch and are each reported as an interaction, and a panel where the learner marks the lesson complete. Its README lists what to copy from the quiz.

#### SCORM: `{{scormBridge}}` and `window.kissScorm`

Put `{{scormBridge}}` in each member page's `<head>`. It inlines one small script (see § Helpers) that finds the LMS and starts the session. Completion is the page's to report: a new attempt starts as `incomplete`, and the page calls `kissScorm.status('completed')` (or `'passed'`/`'failed'`) when the learner is done. A new attempt has to start as `incomplete` because an LMS may record a status the page never set as completed when the session ends, and a learner who left early would count as done. `{{scormBridge complete="seen"}}` instead marks the page complete as soon as it loads. Use it only on a page that keeps no place or state: **a page marked complete cannot be resumed in Moodle.** From then on, Moodle opens every launch in review mode, where nothing is recorded, while it still hands back the first launch's place. The learner reopens where they first left, every time, and nothing they do afterwards is saved ("Force new attempt" set otherwise starts afresh, with no place at all). So a page that calls `bookmark()` or `save()` keeps the default and reports its own completion. Its own report ends resume too, by design: once the page says `completed`, `passed` or `failed`, Moodle opens later launches in review mode. So report it when the learner has finished the lesson, not at a milestone along the way. It finishes the session when the learner leaves, and keeps it open if the browser keeps the page for its back button; the time the page spends there is not counted as session time. With no LMS (on the web, in an IMS content package) every call does nothing, so the same page works everywhere, byte for byte.

The page's own script records through `window.kissScorm`:

```js
kissScorm.interaction({
  id: 'milk.pouring.1',
  response: 2,
  correct: 1,
  result: false,
}) // one answer: options by index (0 is a)
kissScorm.score(0.5) // a fraction, recorded as 50 out of 100
kissScorm.status('completed') // or 'passed', 'failed', 'incomplete', 'browsed'
kissScorm.available // true while a session with an LMS is open
```

**A question with more than one right option.** `correct: [0, 2]` means the learner must pick _all_ of them, in any order: SCORM 1.2 records it as the set `{a,c}`. Where any one of several answers is right, list the alternatives: `correct: { anyOf: [1, 3] }` records `b` and `d` as two correct patterns, and an alternative can itself be a set (`{ anyOf: [1, [0, 2]] }`). The learner's own `response: [2, 0]` is what they picked, as `c,a`.

**Bookmark and resume.** A learner who leaves can come back where they were. `kissScorm.bookmark(place)` records where the learner is (at most 255 characters, such as the view's address); `kissScorm.save(state)` records what the page needs to rebuild their progress (printable ASCII, at most 4,096 bytes: SCORM 1.2's one `suspend_data` field). The first of either also tells the LMS to resume the learner next time, and a resumed learner stays resumable even when they leave without saving again. On that next launch, `kissScorm.resumed` is `{ location, state }`; on a first launch, or off an LMS, it is `null`. A field the LMS failed to return is `null` too (unknown, as distinct from `''`, saved empty), and both are when it fails to say whether the learner is resuming at all, and the bridge does not let a bookmark or state the page queued before it was ready overwrite it. A value too long, or state that is not printable ASCII, is refused (`false`), never cut short: half a state is a corrupt one. Both are committed to the LMS a couple of seconds after they are written (a burst of them once), not left to the moment the learner leaves, when a browser may block the LMS's last request. A commit the LMS refuses is tried again a few times, and if the LMS ends the session underneath the page, the bridge starts it again and writes back everything not yet committed. One case it cannot recover: in Moodle, a commit whose request fails in transit is forgotten, because Moodle's next commit sends only what has changed since the failed one (`AIKB/upstream.md` in the package has the detail). The learner's next bookmark or save sends their new place. Keep state small: what cannot be rebuilt from the page (which questions were answered, how), not titles or text the page already has.

**Wait for the bridge before you read `resumed` or keep a place.** When the LMS opens the page inside a page of its own that is still loading, the bridge waits for that page before it decides, and until then `resumed` is `null`. `kissScorm.ready(fn)` calls `fn(kissScorm)` once the bridge has decided: at once, usually, and also with no LMS (`available` is then `false`), so one code path serves the web and the LMS. It also returns a promise of the same object (`await kissScorm.ready()`). A bookmark or state a page sends before then, while the learner turns out to be resuming, is dropped rather than overwriting the place they left. Answers, a score and a status sent before then are queued and sent once it has, so a question's click handler need not wait.

**One page records for a SCO.** The bridge is built for one kiss page per SCO doing the recording, with any kiss page it embeds (an `<iframe>` of another member page) recording through it, from inside `kissScorm.ready(…)`. Two kiss pages that each record into one SCO's session from separate frames (siblings under a wrapper page, or a page and a pop-up it opens) are not supported: which page's writes land last is not guaranteed, and a second page may fail to start the session at all. If a lesson needs several pages, make each its own SCO, which is what a package's member pages already are.

```js
kissScorm.ready((scorm) => {
  const back = scorm.resumed
  const keep = () => scorm.bookmark(location.hash.slice(1))
  addEventListener('hashchange', keep)
  // Already on a view (opened on one, or moved while the LMS loaded): keep it.
  if (location.hash) keep()
  else if (back && back.location) location.replace(`#${back.location}`)
})
```

**Modes.** `kissScorm.mode` is the LMS's launch mode: `'normal'`, `'browse'` (a preview: the bridge sets no status on load, even with `complete="seen"`) or `'review'` (a learner looking back at a finished attempt: nothing is recorded, though `available` is true), and `null` off an LMS. The bridge also commits, without finishing, whenever the page is hidden (a phone switching apps, a tab sent to the background), so a learner who never comes back still has their answers saved.

**When tracking does not work.** `kissScorm.log` holds the bridge's last 50 events: each call to the LMS with its element and whether it worked, and for a failure the LMS's own error code, message and diagnostic; and the bridge's decisions (no LMS found, review mode, turned off). An LMS that refuses one call (a commit, say) fails that call alone, and the next checkpoint tries again; the bridge turns off only when the LMS has ended the session and will not start it again. It never holds a value: no learner name, answer, bookmark or state. Read it from the browser's console in the LMS (`kissScorm.log`).

None of it throws, and a value is cleaned to what SCORM 1.2 accepts (an interaction id to a valid identifier). An embedded kiss page in an iframe uses the session of the page that embeds it. How a score counts, if at all, is the LMS's setting, not the package's: in Moodle, for example, the grading method, and whether every SCO must be completed, are settings of the SCORM activity.

### Cookie consent

A site that loads analytics, an advertising tag or a video from another company stores something on its visitors' devices, and in the UK and the EU most of that needs the visitor's consent first. kiss has a consent manager built in. Declare once, in `config.consent`, every service the site loads that stores or reads anything, and kiss makes four things from that one block: the banner, the settings dialog, the cookie table, and the gating on every page. **Nothing a gated service loads is fetched until the visitor allows it.** `examples/14-consent` (`npm run eg14`) is a working site. Whether a site needs consent for a given service, and what its privacy page says, is the `kiss-legal-and-privacy` skill's.

**When you do not need it.** A site with nothing to ask about needs no banner. That means no analytics, no tags, and no embed that loads with the page. A video, a map or an Instagram post can stay that way with `{{embed}}` (below), which needs no `config.consent`: nothing loads until the visitor presses its button. `consent` is `null` by default. The audit's `consent-missing` says when a page loads a known tracker or embed without it.

#### Embeds: `{{embed}}`

A frame from another site loads only when the visitor asks for it:

```hbs
{{embed
  'youtube'
  id='VIDEO_ID'
  title='A roast, from green beans to first crack'
}}
{{embed 'instagram' id='DfQCqMnhpsG' title='Our latest roast, on Instagram'}}
```

The name is a preset (`youtube`, `vimeo`, `google-maps`, `instagram`, `soundcloud`; the table under § Services and presets), `title=` is the frame's accessible name and is required, `src=` replaces the preset's URL (`google-maps` has none, so it needs one), and any other key fills a `{placeholder}` in the URL, as `id` does. The frame's URL must resolve to `http:` or `https:` (a relative or `//host/…` URL does): `src=`, or a service's own `embed.src` or `embed.watch` once filled, that is `javascript:`, `data:` or any other scheme fails the page, and in dev warns and writes nothing. `instagram` takes the code from the post's or the reel's address (`instagram.com/p/<id>/` or `instagram.com/reel/<id>/`): one id covers both.

kiss writes a notice saying who hosts the content, a **Load it** button, a link to the content on the provider's own site, and the frame held in a `<template>`, so the browser fetches nothing from the provider before the click. The frame is sized for its provider: 16:9 for a video, and for Instagram, a frame at most 540 px wide whose height follows what the post reports. The box around the notice takes the frame's size before the click, so a video's frame arrives without moving anything on the page. An Instagram post's height is known only once it loads, so its box starts at 600 px and then takes the height the post reports: measured on one post, 568 px at a phone's width and 883 px at 540 px wide. kiss sets only that geometry; the colours, border and spacing are your CSS's (`.kiss-embed`, `.kiss-embed__notice`, `.kiss-embed__watch`), or the consent theme's under `config.consent`.

**The words.** A video's button says **Play video**, anything else's **Load it**, and every Load button's accessible name adds the frame's `title=` ("Play video: Puppy class"), so a screen reader tells several embeds on one page apart. One embed's words are `load=` (the button), `notice=` (the sentence) and `open=` (the link to the provider), and each can say `{provider}` or `{service}`:

```hbs
{{embed
  'youtube'
  id='VIDEO_ID'
  title='Puppy class'
  load='Watch the class'
  notice='This video is on {provider}.'
}}
```

A site's own words for every embed go in one place. Under `config.consent` that is `ui.text` (§ Customising the banner). Without it, it is `embeds: { text }` in the config, with the same four keys, `embedNotice`, `embedLoad`, `embedPlay` and `embedWatch`. `embeds` beside `consent` fails the build rather than leaving you to wonder which wins. A site that set `embedLoad` and not `embedPlay` (a site in Welsh, say) gets its own `embedLoad` on videos too.

**A video plays on Load.** Pressing Load is asking for the video, so a `youtube` or `vimeo` embed asks the player to start (`autoplay=1`) as the click reveals it: one press, not two. `autoplay=false` on the call turns that off. A frame revealed by a stored choice under `config.consent`, with no click, never autoplays. Measured in desktop Chromium 156 with a real YouTube video (2026-11-05): playing, with sound, after the one click, and paused with `autoplay=false`. Not measured on iOS Safari, which may still ask for a tap on the player.

**A poster: `poster=`.** A plain box with a sentence does not look like a video, so give it a still:

```hbs
{{embed
  'youtube'
  id='VIDEO_ID'
  title='Puppy class: the first week'
  poster='img/puppy-class.jpg'
}}
```

The poster is an image in your site's assets, drawn by the `{{image}}` pipeline (§ Responsive images): AVIF and WebP widths, lazy unless `eager=true`, cover-fitted to the box the frame will take, so nothing moves when it loads. It is decoration (`alt=""`), because `title=` already names the embed. `sizes=` is the width the box takes in your layout, and defaults to `100vw`. `root=` is passed on as `{{image}}` takes it, for a learning package's page or a site under a path prefix. A URL from another site (`https://i.ytimg.com/…`) fails the page: fetching the provider's thumbnail before the click is the request the box exists to prevent. Save the thumbnail into `src/` once instead (YouTube's is at `https://i.ytimg.com/vi/VIDEO_ID/sddefault.jpg`).

Text on a photo needs a backing, so with a poster, and only then, kiss also writes colour: the notice becomes a compact dark strip along the bottom with white text, the link beside the button, and a video's Load button gets a play mark. On a phone the strip covers under half the box (44% at 375 px, measured), so the still shows. Change the colours with two custom properties on the box, `--kiss-embed-poster-scrim` (the strip, `rgba(0,0,0,.72)`) and `--kiss-embed-poster-text` (`#fff`). The box also carries the class `kiss-embed--poster`, and the still is in `.kiss-embed__poster`. The poster goes with the notice when the frame loads.

Each button carries its words in `data-kiss-embed-label`, whatever `load=` or `ui.text` made them: Load, and under `config.consent` Always allow. A restyle that redraws the words, for example on a backing of their own, reads them from there rather than repeating them, so changing the wording never needs a CSS edit:

```css
.kiss-embed--poster .kiss-embed__notice button {
  font-size: 0; /* the text node; its accessible name is unchanged */
}
.kiss-embed--poster .kiss-embed__notice button::after {
  content: attr(data-kiss-embed-label);
  font-size: 0.875rem;
  padding: 0.25rem 0.75rem;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.72);
}
```

- **With no `config.consent`,** each embed carries its own small script, so nothing goes in `<head>` and no banner is needed. Nothing is remembered: the next page asks again. The wording is the default `ui.text` (below), or your own (§ The words, below).
- **Under `config.consent`,** the embed is one of the site's services, and it must be declared there (`youtube: {}` is enough), or the page fails: an undeclared embed would be missing from the banner and the cookie table. The notice also offers **Always allow**, the visitor's stored choice reveals it, and withdrawing that choice puts the notice back.
- **On a learning package's page** `{{embed}}` is always the facade, even under `config.consent`: the LMS deals with consent for a course, and a facade stores and remembers nothing. An LMS may serve packages under a Content-Security-Policy that refuses frames from other sites, so press Load in the LMS itself before the course goes live; the link to the provider works either way.

A bare `<iframe>` from YouTube or Instagram fetches the provider's pages, scripts and images as the page loads, and the privacy-enhanced YouTube player writes to the visitor's device once it plays (measured: `localStorage` and an IndexedDB database). `{{embed}}` holds all of it back.

The minimum is the services, and the layout's five places:

```js
const kiss = new Kiss({
  siteUrl: 'https://example.com',
  consent: {
    services: {
      gtm: { id: 'GTM-XXXXXXX' },
      youtube: {},
    },
  },
})
```

```html
<!-- src/layouts/layout.hbs -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    {{consentHead}}
    <title>{{title}}</title>
    {{consentScript "gtm"}}
  </head>
  <body>
    {{consentBanner}}
    <main>{{#block "main"}}{{/block}}</main>
    <footer>
      {{consentSettings}} <a href="{{link 'cookies'}}">Cookies</a>
    </footer>
  </body>
</html>
```

```hbs
{{! src/pages/roasting.hbs }}
{{#extend 'layout'}}
  {{#content 'main'}}
    <h1>Watch a roast</h1>
    {{embed
      'youtube'
      id='VIDEO_ID'
      title='A roast, from green beans to first crack'
    }}
  {{/content}}
{{/extend}}
```

The banner links the page whose id is `cookies`, and a build with no such page fails. Give it `{{consentTable}}`, or set `ui.policy` to the id of the page that explains your cookies (`null` links none).

**Where each piece goes, on a site made by `npx kiss-ssg init`:**

- `consent` is a key of the config in the build script, `router.js`, which is an ES module: `package.json` says `"type": "module"` (§ The build script).
- The layout is `src/layouts/layout.hbs` and the pages are under `src/pages/`: the default folders, all derived from `folders.src` (the config table under § The build script).
- A page's id is its view's path under `src/pages` without `.hbs`, so `src/pages/cookies.hbs` is the page `cookies`, which is the default `ui.policy`. Give a page another id with `id` in its `.page()` call (§ .page()).
- The cookie table and the consent history can share one page: put `{{consentTable}}` and `{{consentRecord}}` on it and set `ui.history` to the same id. The dialog then links `/cookies.html` and `/cookies.html#kiss-consent-history` (measured, 2026-11-04).
- The links are the page's served URL, which `{{link}}` gives too: `/cookies.html` by default, `/cookies/` under `extensionLess: true`. `links.trailingSlash` changes only a directory index (`/` or `/courses/`), never a page like this one (§ Host URL policy).
- A helper's hash, and a service's own keys, fill `{placeholder}`s in its URLs, except the keys that are settings. In a service's config those are `preset`, `category`, `label`, `provider`, `description`, `policy`, `src`, `inline`, `partial`, `embed`, `origins`, `cookies`, `storage` and `google`. In a helper's hash they are `src=` (`{{consentScript}}` and `{{embed}}`), and `title=`, `poster=`, `sizes=`, `eager=`, `root=`, `load=`, `notice=`, `open=` and `autoplay=` (`{{embed}}`). Any other key, such as `id` or `key`, is a placeholder value.

#### Services and presets

A service is one thing the site loads: a tag, a script of its own, or an embed. **Its name picks a preset** when kiss has one of that name. A preset fills in the loader URL, the provider, the origins, the cookies it sets and, for a Google tag, Consent Mode. Your own keys win over the preset's, except `origins`, which add to them. Any key that is not a setting is a placeholder value: `id` above fills the `{id}` in the preset's URL. The helper's hash fills it first, so `{{consentScript "gtm" id=gtmId}}` takes the id per page, and a placeholder with no value fails the render (`consentScript "gtm": no value for {id}`).

| Name          | Category     | What it loads                                                                                                                                        |
| ------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gtm`         | `marketing`  | Google Tag Manager, `gtm.js?id={id}`, after its inline `gtm.start` push                                                                              |
| `gtag`        | `statistics` | Google Analytics, `gtag/js?id={id}`, with its inline `config` call                                                                                   |
| `youtube`     | `marketing`  | an embed from `www.youtube-nocookie.com/embed/{id}`, with a link to the video on YouTube                                                             |
| `vimeo`       | `marketing`  | an embed from `player.vimeo.com/video/{id}?dnt=1`, with a link to the video on Vimeo                                                                 |
| `google-maps` | `marketing`  | an embed whose URL you give: `{{embed "google-maps" src="https://www.google.com/maps/embed?…" title="…"}}`                                           |
| `instagram`   | `marketing`  | a post or reel from `www.instagram.com/p/{id}/embed`, sized by its own height, with a link to it on Instagram                                        |
| `soundcloud`  | `marketing`  | the classic 166 px player for track `{id}`, never autoplaying; a playlist or permalink is `src=`. No link: a track id does not give the track's page |

**Why `gtm` is `marketing`.** Consent Mode reaches Google's own tags only. A container also loads other companies' tags, and those run whatever Consent Mode says. Measured on a real container (2026-11-03), a grant of statistics alone loaded Bing, ActiveCampaign and OpenAI scripts. Under `marketing`, the container loads only when marketing is allowed. A site whose container gives every tag that is not Google's its own consent check may set `gtm: { id, category: 'statistics' }`.

A service with no preset says its category, and what it sets, for the table and for withdrawal:

```js
consent: {
  services: {
    visits: {
      category: 'statistics',
      label: 'Visit counter',
      provider: 'Aster & Oak',
      description: 'Counts how many times this browser has visited.',
      cookies: [
        { name: 'ao_visits', duration: '1 year', description: 'How many visits' },
      ],
    },
    chat: {
      category: 'marketing',
      provider: 'Chatterbox',
      src: 'https://widget.chatterbox.example/{key}.js',
      key: 'abc123',
      storage: ['chatterbox_session'],
    },
    jquery: { category: 'necessary', origins: ['https://code.jquery.com'] },
  },
}
```

- **`cookies` and `storage`** list what a service writes: `{ name, duration, description, domain }`, or a bare name. A name ending `*` is a prefix (`_ga_*`). An entry with a `domain` is another site's (third-party) unless it says `party: 'first'`. A `storage` entry is a `localStorage` key unless its `kind` says `'session'` or `'indexeddb'`; the cookie table names the kind, and withdrawal deletes only the site's own cookies and `localStorage` keys. A site's own `cookies` and `storage` are added to the preset's, as `origins` are, and an entry with the same name as a preset's replaces it: a `gtm` that declares its container's own cookies (`_fbp`, `_clck`) keeps `_ga`, `_ga_*` and `_gcl_au`.
- **`src`**, **`inline`** and **`partial`** say what `{{consentScript}}` loads: a URL, a script body run before it, or the name of a site partial whose `<script>` tags are gated as this service. A `{placeholder}` in `inline` belongs inside a string literal (`'{id}'`): its value is URL-encoded, as a URL's placeholder is, and then every character of that other than a letter, digit, `_`, `-` or `.` is written as a `\uXXXX` escape, so the string holds the URL-encoded value (`G-ABC123` unchanged) and the value cannot end it. **`embed`** (`{ src, title, watch, ratio, width, height, measure, video }`) is what `{{embed}}` loads. `watch` is the provider's own page for it. `ratio` is the frame's CSS aspect ratio (`'16/9'` by default), or `null` for a frame whose content decides its height, starting at `height` pixels; `width` caps it in pixels; `measure: true` follows the height the frame reports to the page, as Instagram's does; and `video: true` (set by `youtube` and `vimeo`) marks a video player, whose postered Load button carries a play mark.
- **`origins`** names the other sites a service loads from, beyond its `src`: for the audit and the version (below).
- **`label`**, **`provider`** and **`policy`** are how the service is named to the visitor. The dialog lists it as "label (provider)", and the cookie table gives both. `policy` is the provider's own privacy policy, an `http://` or `https://` URL, which links the provider's name in the dialog and the table. The presets carry Google's, Vimeo's and Meta's. Anything else, such as a page id or a `javascript:` URL, fails the build. `null`, or no `policy`, leaves the name unlinked.
- **`category: 'necessary'`** is a service the site cannot work without: it is never gated and never asked about. A library from a CDN is one, and naming its origin is how the audit's `consent-ungated` stops reporting it.
- **`google: true`** marks a Google tag your config builds itself, so Consent Mode applies to it.

A service's name is lowercase letters, digits and `-`, and never a category's (`necessary`, `preferences`, `statistics`, `marketing`), because `kissConsent.has()` takes either by one name. Every level of `consent` refuses a key it does not know, and the error names the valid ones.

#### Categories

Three categories can be asked about, `preferences`, `statistics` and `marketing`, plus `necessary`, which is always on. The banner offers only the categories at least one service belongs to. That set is decided once for the whole site, so every page asks the same question, even a page that loads none of those services. Give a category its own `label` or `description` under `categories`.

**`statistics` may be `mode: 'objection'`** instead of the default `'consent'`. Its services then run before any choice, and a visitor switches them off. This is the UK's statistics exception (PECR Schedule A1 para. 5), and it is narrow: statistics solely to improve the site, not shared, with clear information and a free way to object. It does not exist in EU law. A Google tag cannot be in an objection category, and the build refuses one. The audit's `consent-objection-third-party` reports a third-party service in one.

```js
consent: {
  categories: { statistics: { mode: 'objection' } },
  services: {
    visits: {
      category: 'statistics',
      src: '/js/visits.js',
      cookies: ['ao_visits'],
    },
  },
}
```

#### The helpers

| Helper                | Where                                                                   | What it writes                                                                                                                                                                                |
| --------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{{consentHead}}`     | in `<head>`, after `<meta charset>` and the viewport, before any script | the inline client: sets Consent Mode's defaults, reads the stored choice, defines `window.kissConsent`; the rest of the client, `kiss-consent.<hash>.js`, deferred; and the theme's `<style>` |
| `{{consentBanner}}`   | first in `<body>`                                                       | the banner and the settings dialog, each in a `<template>`, shown only to a visitor who has not chosen                                                                                        |
| `{{consentScript}}`   | wherever the script belongs                                             | the service's scripts as `type="text/plain"`, which the browser does not run, until allowed                                                                                                   |
| `{{embed}}`           | where the embed belongs; `title=` is required                           | a notice with **Load it** and **Always allow** buttons, a link to the provider, and the iframe in a `<template>` (§ Embeds)                                                                   |
| `{{consentSettings}}` | in every page's footer                                                  | the "Cookie settings" button, so a visitor can change their mind from any page                                                                                                                |
| `{{consentTable}}`    | on the cookie page                                                      | one table per category: each service, its provider, purpose, cookies and storage, duration, and first or third party                                                                          |

`{{consentScript}}` has three forms. With no body it writes the service's `inline` script, then its `src`; `src=` in the hash overrides the service's. As a block, every `<script>` inside is gated as the service, the service's own `src` is not used, and a block with no `<script>` tag is one script's body. For a service with a `partial`, it renders that partial with the page's context and gates its scripts the same way:

```hbs
{{consentScript 'chat'}}
{{#consentScript 'visits'}}
  <script>
    window.aoVisits = { path: location.pathname }
  </script>
  <script src='/{{asset "js/visits.js"}}'></script>
{{/consentScript}}
```

Gated scripts run in document order once allowed, each external one and each inline module waiting for the one before it (for up to ten seconds). `async` keeps a script from holding the queue, `type="module"` is kept, and `defer` is dropped, because the queue already keeps the order. Every script type a browser runs is gated, `application/x-javascript` and `language="javascript"` included; a data block such as JSON-LD is left as it is. A `necessary` service, or a Google tag under advanced mode, is not gated, so its block is written exactly as you wrote it, `defer` and all.

**The build checks the wiring of every page**, from the HTML it wrote. A page fails, and warns under `dev`, when it has gated markup or a settings button with no `{{consentHead}}`; a head with no banner, or two of either; an executable script before the head's (JSON-LD is fine); or one service's script twice. A mistake in a helper fails the page the same way: `config.consent` not set, an unknown service, a missing placeholder, an iframe inside `{{consentScript}}`, or a `ui.policy` or `ui.logo` that the build does not have.

**On a learning package's pages** (§ Learning packages) `{{consentHead}}`, `{{consentBanner}}` and `{{consentSettings}}` render nothing, so one layout serves both, `{{consentScript}}` fails the page, and `{{embed}}` writes its facade (§ Embeds). The LMS deals with consent for a course: a reload inside it would break the learner's session, and a `Path=/` cookie would be shared by every course on its domain.

#### In the browser: `window.kissConsent`

The banner offers **Accept all** and **Reject all** as two buttons of equal weight (the ICO asks that refusing be as prominent as accepting), **Choose cookies** beside them as a text button for a choice in detail (the arrangement Google's own consent screen uses), and a close button (×) that closes it without choosing. The dialog has a × to close it, a switch per category (a real checkbox, announced as a switch), a switch of its own under the category for any service the visitor has given "Always allow" (hidden until then, so the grant can be withdrawn where it is shown), and Accept all, Reject all and Save choices at its foot, with the cookie policy and consent history links on a line under them. Under each category's description it lists every service that category covers, as "label (provider)", always with the provider ("YouTube (Google)"), so the visitor knows which companies rely on the consent before giving it (the ICO: consent for categories of third-party controllers is not specific enough on its own). The banner hash is taken over the banner and the dialog, so a service added, removed or given a new provider moves it, and a record names the list the visitor saw. After a choice the banner is replaced by a short confirmation that takes focus. A bottom banner keeps a focused control and the end of the page scrollable clear of it.

Site code reads the choice through `window.kissConsent`, which `{{consentHead}}` defines:

```js
kissConsent.has('marketing') // a category is allowed; necessary always is
kissConsent.has('vimeo') // a service: its category is allowed, or "Always allow"
kissConsent.has('cdn') // a necessary service: always true
kissConsent.choice // null, or { id, version, at, categories, services }
// choice.services holds the "Always allow" grants only; a record's services lists every one
kissConsent.show() // open the settings dialog
kissConsent.when('vimeo', () => startPlayer()) // now, or once it is allowed
kissConsent.on('change', ({ choice, granted }) => console.info(granted))
```

`has` and `choice` answer from the first moment. The rest of the client is a separate file, `kiss-consent.<hash>.js`, which the build writes at its root and every consent page loads, so a returning visitor's browser has it cached. The inline part adds its tag, working the site's root out from the page's address, so it loads however the page was reached: `/guide`, `/guide/` or `/guide/index.html`, under any path prefix, in a local preview and on any host. A page at an address that is not its own, such as a 404 page, loads it from the root `siteUrl` names. Until it has arrived, `show`, `when` and `on` are held and run in order when it does, and so is a click on the banner: nothing is lost. If the file never arrives, the banner still shows and nothing gated runs. Serve it like any other file; its name changes only when kiss's client code does, so it can be cached for good. Under a Content Security Policy it needs `'self'`, and the inline part still needs `'unsafe-inline'` or its hash.

`on('ready', fn)` runs once per page when the queue of allowed scripts has started, and at once for a listener added after that. Started is not finished: a listener must not assume a gated script has run. `when` is for that. The same two moments are DOM events on `document`: `kiss-consent:ready` (`detail.choice`) and `kiss-consent:change` (`detail.choice`, `detail.granted`). Each choice also pushes `{ event: 'kiss_consent', kiss_consent: { statistics: true, marketing: false } }` to `dataLayer`, for a GTM trigger.

**A gated script never sees `DOMContentLoaded`**, because it runs after the page has parsed. A script revived after a click misses `load` too. Code inside one that waits for either never runs, so it runs straight away instead. Site code that loads a third party itself, such as a player script or a chat widget it injects, is not gated, so it waits with `kissConsent.when('<service>', fn)`.

```js
const startPlayer = () => {
  const s = document.createElement('script')
  s.src = 'https://player.vimeo.com/api/player.js'
  document.head.append(s)
}
if (window.kissConsent) kissConsent.when('vimeo', startPlayer)
```

#### The choice, asking again, and withdrawal

The choice is a first-party cookie, `kiss_consent`, used for nothing else and listed first in the cookie table. It holds a format number, when the choice was first made and last changed, the version, and one flag per category, plus any "Always allow" grants. It keeps for `cookie.days`, 182 by default: six months, the time the ICO and the CNIL suggest before asking again. Change the name with `cookie.name`, and its domain with `cookie.domain`. Two kiss sites on one domain that share a `cookie.domain` need different names, or each would invalidate the other's choice. **Close** (×) is not a choice: it sets a session cookie, `kiss_consent_closed`, so the banner stays away for the rest of the visit and returns in the next one.

**Everyone is asked again when the purposes change.** `version` defaults to a hash of the categories in use, with their modes, and each service's name, category, provider and origins. So a new service, a new third-party origin or a category's mode changing asks everyone again. Wording, colours, the logo, cookie names and a different GTM id ask nobody, because the ICO says not to ask repeatedly. Set `version` yourself to ask everyone again on purpose.

**Withdrawing is as easy as giving**, from the settings button on every page. Refusing a category that is running on the page deletes the first-party cookies and storage keys its services declared, then reloads the page, because a script that has run cannot be un-run. Every page load deletes them too, which catches a withdrawal made in another tab. **What it cannot clear:** another site's cookies (Vimeo's `vuid` on `.vimeo.com`), and storage inside an embed's own frame (YouTube's `localStorage`). They stay until the visitor clears them in the browser, and your cookie page should say so. Withdrawal also clears only what is declared, so declare the first-party cookies your container's tags set. It never clears kiss's own consent log, even when a service's pattern (`kiss_*`) matches it.

#### Records: the endpoint and the banner hash

You must be able to show what a visitor agreed to. Google's EU user consent policy asks advertisers to keep "the text and choices presented to users" and "the date and time" of each consent.

- **The text.** Every page's banner carries a hash of its words (`data-kiss-consent-hash`), and `report().consent.banners` lists each hash with its pages. `npx kiss-ssg aikb` records the report into `AIKB/last-build.json`, so the commit that first holds a hash dates that wording. **That proof holds only if the record is made before the banner is deployed**: run `kiss-ssg aikb` and commit whenever the banner changes, then deploy. `kiss-ssg check` says so: when its diff against `AIKB/last-build.json` finds a banner hash the record does not hold, it prints `! consent banner <hash> (was <hash>): record it with kiss-ssg aikb and commit before deploying` above the page rows, and `! consent version a -> b: every visitor is asked again` when the version moved. With an `endpoint` set, the build also writes **`consent-banners.json`** beside the pages, for the server your records go to: for each hash, the exact text it was taken from (its sha256 begins with the hash) and the categories and services as the visitor saw them, so a server holding records can show each one with the words it was given under.
- **The choices.** `endpoint: '/api/consent'` (or an `https://` URL) makes every choice POST a record to it: `{ format: 2, action, id, version, timestamp, categories, services, bannerHash, page }`. `action` is the control that made it: `accept`, `reject`, `save` or `allow` (an embed's "Always allow"). A withdrawal is a record whose categories are now `false`. `categories` is `null` for an "Always allow" made before the banner was answered. `services` names every service this config declares outside `necessary`, each `true` or `false`: what runs after that choice, whether its category or its own "Always allow" decided it. Services change over time and a category's answer does not cover one added later, so the record says what was agreed to then. A new service also changes `version`, which asks every visitor again. Store each one on your own server. The body is JSON sent as **`text/plain`**, so the browser sends it with no CORS preflight; parse the raw body, because a JSON body parser looking for `application/json` will skip it. Nothing is sent on Close or on a page load, and nothing is retried: a record lost to a network error or a blocker is gone.
- **The browser's own copy.** Every choice is also appended, before it is posted, to `localStorage` under `kiss_consent_log` (named after `cookie.name`): the same records, oldest first, the last 50. It needs no endpoint, so a visitor can see their history from the day the site ships. It is not evidence, because the visitor can edit it; the server's records are. Withdrawal never deletes it, and a service may not declare its name. The cookie table lists it.
- **The id.** The cookie carries a random `id` (`crypto.randomUUID()`), made in the browser at the first choice, and every record from that browser carries it. It says nothing about the person, and it leaves the browser only in a record posted to your endpoint. A visitor quotes it to ask what you hold, or to have it deleted.

The audit's `consent-records-missing` fires on a Google marketing tag with no endpoint.

#### The visitor's history: `{{consentRecord}}`

Put `{{consentRecord}}` on the privacy page, and set `ui.history` to that page's id. The settings dialog then links it ("See your consent history", beside the cookie policy link in its footer), straight to the section (`#kiss-consent-history`) rather than the top of the page. A build with no page of that id fails, as `{{link}}` does, and the audit's `consent-history-missing` reports a page of that id with no `{{consentRecord}}` on it. `ui.history` is `null` by default, so the dialog links nothing until the page exists.

```hbs
<h1>Privacy</h1>
<p>…</p>
{{consentRecord}}
```

```js
consent: {
  services: { gtm: { id: 'GTM-XXXXXXX' } },
  ui: { history: 'privacy' },
}
```

It writes a section headed "Your cookie choices", which says what the history is, and a table the browser fills from `kiss_consent_log`. Rows are newest first: the date and time to the second, which choice it was, each category allowed or refused, the services that choice allowed and the ones it refused, by the labels you gave them, and the purposes version. A row marks where the purposes changed and the visitor was asked again. The date follows the visitor's own locale when it is the page's language (an en-GB browser on a `lang="en"` page writes `3 Nov 2026, 15:40:42`), and the page's `lang` otherwise. Above the table it shows the visitor's consent id, which every record of theirs carries, on your server and in their browser alike: it is what they quote in a request for the data you hold. With an `endpoint` set, the section also says exactly which details each choice sends. It says nothing about what your server keeps: that is for your privacy notice to say.

There is no control to delete the history. A record that has to show consent should not be easy to change, and the visitor can still clear it with the browser's own site data. With JavaScript off, a note says the history needs it; where the browser refuses storage, it says there is none to show. A choice made on the page, from its footer's settings, appears at once. Its script is its own and is on this page only. The Markdown copy keeps the heading and the statements, and drops the table. Every string is a `ui.text` key: `historyLink`, `historyTitle`, `historyIntro`, `historySent`, `historyId`, `historyEmpty`, `historyUnavailable`, `historyNoScript`, `historyWhen`, `historyChoice`, `historyServicesAllowed`, `historyServicesRefused`, `historyVersion`, `historyChanged`, `historyYes`, `historyNo`, and one per choice, `historyAccept`, `historyReject`, `historySave` and `historyAllow`.

#### Customising the banner

```js
consent: {
  services: { gtm: { id: 'GTM-XXXXXXX' } },
  endpoint: '/api/consent',
  ui: {
    position: 'top',
    logo: 'img/logo.svg',
    text: { title: 'Cookies at Aster & Oak', accept: 'Allow all' },
    theme: {
      background: 'var(--surface)',
      text: 'var(--ink)',
      accent: 'var(--accent)',
      accentText: 'var(--on-accent)',
      border: 'var(--line)',
      radius: '12px',
    },
  },
}
```

- **`position`** is `'bottom'` (a fixed bar, the default) or `'top'` (in the page's flow, before the skip link).
- **`logo`** is an asset path, looked up as `{{asset}}` looks one up.

The policy link and the logo are root-relative (`/cookies/`), unless `siteUrl` carries a path prefix (`https://example.com/site/`): then they are absolute and carry it (`https://example.com/site/cookies/`), as `{{link absolute=true}}` would write them.

- **`text`** replaces any of the wording: `title`, `body`, `accept`, `reject`, `choose`, `save`, `close`, `settings`, `policy`, `confirmation`, `hide`, `necessaryLabel`, `necessaryDescription`, `servicesLabel` (the accessible name of each category's service list, "Services"), and the embed's `embedNotice`, `embedLoad`, `embedPlay` (a video's button, "Play video"; it follows your `embedLoad` when you set that and not this), `embedAllow` and `embedWatch` (`{service}` is filled with the service's label and `{provider}` with its provider: the defaults say "hosted by {provider}", then "Always allow {service}" and "Open it on {service}", because the grant is for that one service), and the history page's `history…` keys (above).
- **`history`** is the id of the page with `{{consentRecord}}`, linked from the dialog; `null` (the default) links none.
- **`theme`** sets `background`, `text`, `accent`, `accentText`, `border`, `radius` and `font`. A value is any CSS value without `;`, `{`, `}`, `<` or `>`, so `var(--surface)` uses your site's own custom properties and the banner follows its dark scheme. `theme: false` drops kiss's stylesheet altogether.

**A filled Accept beside an outlined Reject.** By default Accept all and Reject all are identical. A site that wants Accept a step ahead can outline Reject in the same colour, from its own stylesheet (which loads after kiss's, so the rule wins):

```css
.kiss-consent__button[data-kiss-consent-action='reject'] {
  background: transparent;
  color: var(--kiss-consent-accent);
}
```

Both buttons keep the same size, border, colour and place, in the banner and in the settings dialog, and a dark scheme follows because the rule uses the theme's own accent. This is as far as the styling should go. Regulators judge a highlighted Accept case by case, but a Reject that is faded, low in contrast, smaller, worded as something else or moved off the first layer is a clear breach. That breach makes the consent invalid, and Google Ads relies on that consent. So check that the accent on the banner's background still reaches 4.5:1, and never hide Reject.

**Your own banner markup** is a partial named `consent-banner` (or `ui.partial`), rendered with `text`, `position`, `logoUrl`, `policyUrl`, `categories` and `services`. Keep the buttons' `data-kiss-consent-action` values, `accept`, `reject`, `settings` and `close`, because the client acts on them, and keep Accept and Reject equally prominent. Keep the `kiss-consent` classes and `data-position` to keep kiss's styles and the bottom bar's placement, or style it all yourself; the client makes room at the foot of the page only when the banner is actually `position: fixed`. The dialog and the confirmation stay kiss's.

A site whose every service is `necessary` has nothing to ask: `{{consentBanner}}` writes empty templates and no banner is shown, so the same layout works whether or not a site asks for anything.

```html
<!-- src/partials/consent-banner.hbs -->
<section
  class="kiss-consent"
  data-position="{{position}}"
  role="region"
  aria-label="{{text.title}}"
>
  <h2 class="kiss-consent__title">{{text.title}}</h2>
  <p class="kiss-consent__body">
    We roast in Bristol and count our visitors.
    <a class="kiss-consent__policy" href="{{policyUrl}}">{{text.policy}}</a>
  </p>
  <div class="kiss-consent__actions">
    <button
      class="kiss-consent__button"
      type="button"
      data-kiss-consent-action="accept"
    >
      {{text.accept}}
    </button>
    <button
      class="kiss-consent__button"
      type="button"
      data-kiss-consent-action="reject"
    >
      {{text.reject}}
    </button>
    <button
      class="kiss-consent__button"
      type="button"
      data-kiss-consent-action="settings"
    >
      {{text.choose}}
    </button>
  </div>
  <button
    class="kiss-consent__close"
    type="button"
    data-kiss-consent-action="close"
    aria-label="{{text.close}}"
  >
    ✕
  </button>
</section>
```

#### Google Consent Mode

`{{consentHead}}` sets Consent Mode's default before any Google tag can load: everything denied except `security_storage`, and except an objection category's types. A returning visitor's choice is applied in the same script, before anything else on the page runs. The categories map to Consent Mode's types: `statistics` to `analytics_storage`; `marketing` to `ad_storage`, `ad_user_data` and `ad_personalization`; `preferences` to `functionality_storage` and `personalization_storage` (`google.map` changes it).

`google.mode` is `'basic'` by default: a Google tag is gated like any other, so nothing reaches Google before a choice. `'advanced'` loads Google's tags ungated, with consent denied, and Google then sends "cookieless pings" before any choice. No regulator has said that is lawful, so the audit's `consent-google-advanced` reports it as a decision someone must have made. The other settings are `waitForUpdate` (advanced mode only), `adsDataRedaction` and `urlPassthrough`.

**A category the site does not offer follows the one holding its Google tags.** A site whose only Google tag is `gtm` (marketing) offers no statistics category, so `analytics_storage` would never be granted and GA4 would run cookieless for a visitor who accepted everything. kiss hands the Consent Mode types of every category the site does not offer to the category holding its Google tags (the most restrictive, when they span several): on such a site, allowing marketing grants `analytics_storage` too, and the marketing category's description should say it covers measuring the site. Measured on diploma-msc's real container (2026-11-03): `gcs=G110` after Accept all before this rule, `G111` after.

**A marketing grant alone still reaches Google Analytics** on a site that does offer statistics. Under the `gtm` default, a visitor who allows marketing but not statistics loads the container with `analytics_storage` denied. GA4 sets no cookie then, but it still sends cookieless pings. If statistics refused must mean nothing sent to GA4, give the GA4 tag in the container its own consent check, or load GA4 as a `gtag` service under `statistics`.

**kiss is not a Google-certified CMP.** Google requires one, integrated with the IAB's TCF, of publishers serving personalised ads through AdSense, Ad Manager or AdMob. It does not require one of advertisers, so GA4 and Google Ads conversion tracking are fine. The audit's `consent-ads-cmp` reports an AdSense or Ad Manager tag on any page, with or without `config.consent`.

#### What the build reports

Seven audit checks, advisory like every audit check (§ Checking a build):

| id                              | fires when                                                                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `consent-missing`               | no `config.consent`, and a page loads a known tracker or embed (Google, Meta, Clarity, Bing, Hotjar, LinkedIn, Reddit, YouTube, Vimeo, SoundCloud, Google Maps, Superchat) or has a GTM or gtag loader inline |
| `consent-ungated`               | `config.consent` is set, and a page loads a third-party script or iframe that no service gates and no `necessary` service names in its `origins`, a `<noscript>` GTM frame included                           |
| `consent-ads-cmp`               | AdSense or Ad Manager is on a page: these need a Google-certified CMP                                                                                                                                         |
| `consent-objection-third-party` | a service in an `objection` category loads from another site                                                                                                                                                  |
| `consent-settings-missing`      | a page has `{{consentHead}}` and no `{{consentSettings}}`, on a site with something to ask (not when every service is `necessary`)                                                                            |
| `consent-google-advanced`       | `google.mode` is `'advanced'`                                                                                                                                                                                 |
| `consent-records-missing`       | a Google tag under `marketing`, and no `endpoint`                                                                                                                                                             |
| `consent-history-missing`       | the page `ui.history` names has no `{{consentRecord}}`                                                                                                                                                        |

`report().consent` is `{ version, purposes, mode, banners: [{ hash, pages }], categories, services: [{ name, category, gated, origins, cookies }], pagesWithoutHead }`, or `null` without `config.consent` and on a failed build. `purposes` is the computed version, kept even when `version` is set by hand. `--summary` prints it as `consent: version <v>, banner <hash>, <n> services`. In `report().thirdParty`, an origin that a service gates carries `services: ['gtm']`: it is fetched only after consent.

#### Traps

- **A gated script never sees `DOMContentLoaded`.** Run its code straight away, and make site code that injects a third party wait with `kissConsent.when` (above).
- **`document.write` in a gated script fails the build.** Run after the page has parsed, it would replace the whole page. kiss can see it only in a script's own body, not inside a file a `src` loads.
- **A Content-Security-Policy** that refuses inline scripts needs the hash of each inline script the page runs: `{{consentHead}}`'s, which changes whenever the config or the banner's wording does, `{{consentBanner}}`'s one-line `mount()`, and each gated inline script. kiss does not compute them.
- **AdSense and Ad Manager need a Google-certified CMP**, which kiss is not (`consent-ads-cmp`).
- **A marketing grant loads GTM, and GA4 inside it still sends cookieless pings** with `analytics_storage` denied (above).
- **Withdrawal clears first-party state only**, and only what is declared. Another site's cookies and an embed's frame storage stay.
- **The proof of what a visitor saw depends on `kiss-ssg aikb` running before the banner is deployed.**
- **Learning-package pages render no banner**, and a gated script or embed on one fails the page.
- **No JavaScript, no banner, and nothing gated runs.** That is the refusal by default. A `<noscript>` GTM iframe would load ungated, so it goes, and `consent-ungated` reports one that stays.

### Waiting for the build

`.generate()` is chainable and returns immediately; its callback fires once every page has been attempted — including any that failed to render or write. Failures don't surface through this callback; they surface via `.complete()` (below). The callback's `data` argument (and `.complete()`'s resolved value) is `[{ id, data }]`, **one entry per queued promise in registration order** — the default assets copy is queued when the build starts, at your first call that does build work (`.page()`, `.pages()`, `.scan()`, `.copyAssets()`, `.generate()`, `.complete()` and the like, not `.report()`, `.getModelByID()`, `.registerPartials()` or `.close()`) and before that call's own work, or when the tick that made the instance ends if no such call came first, so `data[0]` is that copy's result, not your first page. Use `.getModelByID(id, data)` (see "Other methods" below) to pull out a specific page's model rather than indexing by position. To wait for the whole build (including a `.sitemap()` call and anything queued from a callback):

```js
await kiss.scan().generate().sitemap().complete()
```

`.complete()` waits for every page you queued, not just the ones `.generate()` had reached when it ran. Pages queued from a `.generate()` callback count — whether the callback queues them straight away or after an `await` — and so does a page queued after the last `.generate()` call, or one whose model was still loading when it ran: `.complete()` renders whatever is left before it resolves, so a slow model cannot cost you a page in a build that reports success. (It renders nothing if you never called `.generate()`.) The one thing it cannot see is a page a _synchronous_ callback defers to a later tick with `setTimeout` — queue those synchronously, or from an `async` callback.

If any page fails to render or write, the other pages still build but `.complete()` **rejects** with an `AggregateError`; `err.failures` lists them as `{ view, buildTo, error }`. That makes a broken build fail your script instead of silently shipping a site with a page missing. Under the commands the script needs nothing more than the bare call: `kiss-ssg build` and `check` print each failed page and exit 1, and `kiss-ssg dev` prints it and keeps serving:

```js
await kiss.scan().generate().complete()
```

Run as a plain `node router.js`, the same script still exits 1 on a failed build, but Node prints the rejected `AggregateError` with its stack. A script that is run that way can catch it and print the one line:

```js
try {
  await kiss.scan().generate().complete()
} catch (err) {
  console.error(err.message) // e.g. 1 build failure: public/about.html
  process.exitCode = 1
}
```

A bad model is a build failure too: a `.json` file that is not there (`Model not found: <file>`), a model folder that is not there (`Model folder not found: <folder>`, which fails a whole `.pages()` registration) and a URL model that cannot be fetched each fail that page, named by its view in `err.failures`, one failure per page, while the rest of the site still builds. A bad controller is a build failure as well: a controller that throws, one whose file is missing, one whose module does not export a function, and a `controller` option of an unrecognised type all fail that page and reject `.complete()`, rather than shipping a page built from un-controlled options. In a `.pages()` fan-out that failure is scoped to the one bad item: the rest of the items are still built, and each bad one is reported separately as `<view> [item N: <slug>]` (there is no output path to name it by). A missing or misspelled view file is a build failure too. So is an error thrown by a `.generate()` or `.sitemap()` callback — it is reported as `<generate callback>` / `<sitemap callback>` in `err.failures`. In `dev: true`, so is a dev server that cannot bind `config.port` (`Dev server could not bind 127.0.0.1:3001 (EADDRINUSE): the site is not being served`) — reported once, as `<dev server>` in `err.failures`; the watcher and live reload are stopped with it, so the process can exit once you have handled the rejection. A clash on `livereloadPort` is different: live reload is optional, so it is logged and switched off while the site keeps being served. `.complete()` reports a build's failures once: a second call in the same build resolves rather than rejecting again.

The rejection's message is `N build failure(s): <buildTo paths>`: output paths, not views, since a `.pages()` fan-out gives every failed entry the same view. An entry with no output path, such as a failing model, controller or callback, is named by `view` instead, and so is any `<pseudo-view>` even when it has a path. Three more pseudo-views: a `.copyAssets()` source folder that is not there is `<assets: <folder>>`, a stylesheet that will not compile is `<sass: <file>>` (it used to be logged in red and dropped, so a site shipped with no CSS on a green build and a passing `check`), and a redirects file that cannot be written is `<redirects>`, a custom `redirects.format` writer that throws included, because a site published without its redirects is a site whose old URLs 404. An output the build asked for (`.sitemap()`, `.llms()`, `.feed()`, `.robots()`) that cannot be written, or is missing `siteUrl`, `title` or `summary`, is `<sitemap>`, `<llms>`, `<feed>` or `<robots>`.

In a normal build `.generate()` minifies HTML with `html-minifier-terser`, which also runs **Terser over every inline `<script>` and clean-css over every inline `<style>`** and drops empty attributes, so `class=""` is not in the output. Comments go too. A page whose markup the minifier cannot parse, though every browser renders it (a stray quoted token in a tag, `<div class="a" "b">`, or a tag begun inside another tag's attributes, `<a class="x" <a href="/y">`), is written as rendered, unminified, with a warning naming the page and its view: `./public/about.html (about.hbs) is written unminified: the HTML minifier could not parse it (Parse Error: <div class="a" "b">…)`. The build does not fail. The quoted text starts at the tag the minifier stopped on: fix that tag and the page minifies again. Until then its inline CSS and JS go out unminified too. Under `dev: true` minification is skipped altogether, so dev output keeps its comments and whitespace and a dev build never loads the minifier. **So a kiss build will never diff clean against output from a generator that does not minify**: when migrating a site onto kiss, normalise both sides (drop comments, collapse inter-tag whitespace) before comparing, or every page reads as dozens of changed lines that are all `style="margin-top: 25px;"` becoming `style="margin-top:25px"`.
In dev mode, or after calling `.watch()`, call `await kiss.close()` to stop the watcher and server. It waits for a rebuild that is already running to finish, so once it resolves nothing more is written and it is safe to clean or deploy the build folder.

Editing a page template re-renders that page; deleting one, or creating any file under `src/`, rebuilds the whole site. Editing a partial or a layout re-renders only the pages that rendered it, and nothing more: your models are not re-read, your controllers are not re-run, and a model you load from a URL is not fetched again — a partial cannot change which pages exist or where they are written, so there is nothing else to redo. Which pages use which partial is learned while rendering rather than parsed out of your templates, so a partial chosen with `lookup`, one reached through another partial, and a layout reached with `{{#extend}}` all count; a partial no page has rendered yet re-renders every page and logs a notice naming it. With `verbose: true` a dev build writes `dependency-graph.json` (`{ partial: [built pages…] }`) beside `debug.json`, and each page's `.json` sibling lists the `partials` it used. Editing anything else under `src/` — a model JSON or a controller — rebuilds the whole site by replaying every page you registered, so models are re-read and controllers re-run (edited controller files are reloaded from disk, whether they use `export default` or `module.exports`). A rebuild replays each page from a shallow snapshot of its original `.page()`/`.pages()` call, so keep controllers pure (see the note under "Controller" above) — one that mutates its model in place carries that mutation into every later rebuild. A whole-site rebuild also tidies up after itself: output files the previous build wrote that the new one no longer produces — a page whose slug changed, one dropped from a `.pages()` fan-out, or a page `.scan()` had discovered whose template you deleted — are deleted, and `sitemap.xml` is regenerated if you called `.sitemap()`. A partial or layout you add mid-session is registered by that rebuild and usable straight away, and one you delete is unregistered — so a page still referencing a deleted partial fails the rebuild with `The partial <name> could not be found` rather than quietly rendering the deleted content until you restart. If you used `.scan()`, a rebuild scans your pages folder again, so a page template you create while watching is built without a restart; on a site where you registered pages by name with `.page()`, adding the file is not enough — add the call too, **and restart**: a rebuild replays the registrations recorded at start-up and never re-imports your build script, so a `.page()` you add while watching is not picked up. kiss says so rather than letting the rebuild imply otherwise. The same goes for a helper module the build script imports: helpers are registered once per process, so editing one needs a restart too. If a model or controller fails to resolve during a watch rebuild (e.g. a half-saved JSON file caught mid-write), that page's previous output is removed rather than left in place, so the dev server 404s on it until the next valid save instead of serving stale HTML.

Four more things about a watch session. `.watch({ entry })` names the script whose change triggers a full rebuild; it defaults to `process.argv[1]`, resolved to a file first (the path as given, then with `.js`, `.mjs` or `.cjs`, since `node router` reports it without the extension), and a folder is never watched, so a script named like its build folder (`node docs` building `docs/`) does not rebuild on its own output. Under `kiss-ssg dev` the engine does not watch the script (`entry` is `null`): the command does, and restarts the script. A whole-site rebuild fetches every URL model again unless you set `config.fetch.cache`. An event on an empty file is ignored and the file is picked up once it has content, which also stops a slow truncate-then-write save rebuilding against a half-written file. And a page you registered by name whose `.hbs` you delete keeps failing the build until you remove the call.
Your browser is reloaded once per rebuild, when that rebuild has finished writing every page — not once per file — so a reload never lands on a page that has not been re-rendered yet, however large the site. The first build reloads the browser too, so a tab left open across a restart picks the new output up. Editing a stylesheet reloads just that stylesheet, leaving the page where it was.

### Starting a site

`npx kiss-ssg init` sets a folder up for a coding agent — `package.json` scripts, `CLAUDE.md` and `AGENTS.md` pointing at `llms.txt`, kiss-ssg's plugins declared in `.claude/settings.json` and `.codex/config.toml`, and a one-page starter site when it finds no project there — and never overwrites a file. `npx kiss-ssg init --help` lists exactly what it writes; the [README](README.md#quick-start) is the walkthrough.

In detail, `npx kiss-ssg init` sets the current folder up for a coding agent and never overwrites a file: it creates or merges `package.json` (the `build` / `dev` / `check` / `aikb` scripts, and — only when it writes the starter — a `speed` script (`kiss-ssg speed public`; Lighthouse itself is not installed, see § Measuring speed), `"type": "module"` and `"main": "router.js"`; a site with `src/` and no `router.js` gets no scripts at all), appends `@node_modules/kiss-ssg/llms.txt` to `CLAUDE.md`, and to `AGENTS.md` a pointer and a section naming the skills and the three `codex plugin` install lines — each checked for on its own, so re-running `init` on a site set up before the Codex section existed adds it, declares the `kiss-ssg` marketplace and both plugins in `.claude/settings.json` and in `.codex/config.toml` (appending to an existing TOML file only the tables it does not define, and leaving one that defines them some other way untouched), installs `kiss-ssg` at its own version unless `--no-install` or `package.json` already asks for a version (then `npm install` is the command), and — only when it finds no project (no `router.js`, no `src/`, no `package.json` `main` naming a real file, no `build` script of its own) — adds `node_modules/` and `public/` to any `.gitignore` already there and drops a one-page starter whose `router.js` begins `` // Started by `npx kiss-ssg init` ``. Grow that starter; do not write a second build script beside it. It ends by printing the three `claude plugin … --scope project` install commands (Claude Code does not install a plugin because the settings file names it), then the three `codex plugin` commands, which install once per user (`.codex/config.toml` enables the plugins for the folder once Codex trusts it, but does not install them). Running `init` twice changes nothing.
The same two plugins carry kiss-ssg's skills for Claude Code and for Codex, from one marketplace, and `init` ends by printing both agents' install commands. Claude Code's install at project scope, recorded in the site's `.claude/settings.json`. For Codex, `init` writes the same marketplace and plugins to `.codex/config.toml`, which enables them for this site once Codex trusts the folder. Codex still installs plugins per user, so its three lines run once per user, and `codex plugin add` also switches the plugins on for every folder. `AGENTS.md` (the file Codex reads) names the skills and those lines:

```sh
codex plugin marketplace add cprobert/kiss-ssg
codex plugin add kiss-ssg@kiss-ssg
codex plugin add kiss-memory@kiss-ssg
```

A site set up before the Codex lines existed gains them by running `npx kiss-ssg init` again: it adds the section to an `AGENTS.md` that lacks it, writes `.codex/config.toml` (or appends to one only the tables it does not define, leaving a file that defines them some other way untouched), always after everything already there, and rewrites none of it.

### Converting an existing page

The other way a site starts: you already have a page. A Claude or ChatGPT artifact, a page exported from a builder, a hand-written HTML file somebody has been editing for years. It works, its look has been approved, and it has nowhere to go — no host, no history, no way for two people to change it, and nothing a web developer could take over without starting again.

kiss exports a function for turning that into a site. It does the mechanical half; the half that needs judgement stays with you, and the split between them is deliberate rather than a gap somebody will close later.

**One rule governs the whole job: convert first, improve second.** A conversion that also tidies the markup cannot be verified, because nothing can tell your improvements from your mistakes. Get to "the same page, in pieces", prove it, and then make changes as a step with its own name. Every instruction below is in that order for that reason.

#### What the engine does

`splitDocument(html, options)` cuts the document into the files kiss expects:

```js
import { splitDocument } from 'kiss-ssg'

const { layout, page, partials, assets, regions, stats } = splitDocument(html)
```

- `layout` — `<head>`, the chrome and `{{#block "main"}}`, for `folders.layouts`.
- `partials` — one per region, named `site/<name>.hbs` for furniture (`header`, `nav`, `footer`, `aside`, or a `div` whose class says so) and `sections/<name>.hbs` for content.
- `page` — a page view that is a list of `{{> "sections/…"}}` calls and nothing else.
- `assets` — `{ styles, scripts }`, the inline `<style>` and `<script>` worth lifting, each with its `attrs` (and a script's `type`), because the attributes decide how — or whether — it can be lifted. **Reported, not removed**: the document you get back is whole, because lifting one means choosing a filename and rewriting the tag that pointed at it, and you are the only party who knows where the site keeps things.
- `regions` — the named regions, and `stats` — `{ regions, chrome, sections }`.
- `expressions` — every `{{…}}` the **source** carried. See the note below; a non-empty list is something to read, not something that failed.
- `warnings` — what the conversion could not do losslessly and did anyway. Empty for an ordinary page. **Read it before you ship.**

**The stylesheet stays whole, and stays where it was.** Every inline `<style>` and `<script>` is still in the layout, byte for byte, where the page had it — the converted state, with nothing about how the page styles or runs changed. It is not split and not renamed `.scss`: Sass reads plain CSS differently in places — `#{` inside a string is interpolated, a string `@import` becomes a compile-time import, native nesting is flattened — and the approved look is the thing being preserved.

**What `splitDocument` guarantees is that it did not change anything.** Assembling the layout, the partials and the page view back through Handlebars reproduces the document: attributes are kept verbatim, a self-closing `<path/>` stays self-closing, no whitespace is added anywhere — a line break appears only where the page had one, and tags it wrote touching stay touching, because whether a gap between two elements shows depends on CSS the markup cannot see (a minified page therefore stays dense inside its partials; format them as a separate step if you want to), every node keeps its place in the body — a `<script>` included, so one written before the content still runs before it — and `<main>` is re-emitted only if it was there.

**`{{` in the source is escaped, and that is the one place a conversion deliberately changes a byte.** What `splitDocument` writes is `.hbs`, and kiss compiles `.hbs`, so braces in the document you hand it are not text — they are code. A page using Alpine or Vue interpolation, which is ordinary for something written in an AI chat, would have every one of them evaluated against kiss's context and erased; a page written to attack you would have them evaluated too, and `{{config…}}` in an attribute reaches the built page without appearing in any body comparison. So `{{` is emitted as `\{{`, Handlebars' own escape, which renders the literal `{{` the source meant — the page is reproduced and nothing is compiled. `result.expressions` lists what was found, because only you can say whether your page's braces were a framework or an injection. If they were yours and you want kiss to compile them, pass `escapeExpressions: false`.

**Three things, and only three, stop the round trip being exact — and two of them tell you.** `escapeExpressions: false` on a page with braces in it, which is you asking for it. A `{{` with a backslash already in front of it: Handlebars has exactly one escape and a preceding backslash eats it, so those braces are emitted as `&#123;&#123;` — the page renders the same, the bytes do not, and inside `<script>` or `<style>` neither does the text. And a node written **between two sections** — a `<nav>`, an `<aside>`, a `<script>`, a comment, stray text — which comes out after all of them, because chrome goes in the layout while sections render at a single content block, so an interleaved node has nowhere else to go. Move it above the first section or below the last if its position matters. The last two are named in `warnings`.

`parseHtml` and `findTag` are exported too, for a caller that wants to inspect a document without splitting it — `findTag(parseHtml(html), 'body')` is how you compare a conversion's output to its input.

#### What you do

**Name the regions.** `splitDocument` proposes a name from each element's `id`, then its first class, then its tag, and those are markup names. A hero carrying `id="top"` so the brand link can jump to it is proposed as `top`, which says nothing about what the region is. Read the proposals, correct them, and pass them back:

```js
// By INDEX, one entry per region in the order `regions` lists them. `null`
// keeps a proposal you are happy with, and a short list leaves the rest
// proposed — so count them. Four names on a seven-region page puts the fourth
// on the fourth region, not on the one you had in mind, and nothing says so.
const named = splitDocument(html, {
  names: ['header', 'hero', 'offers', 'beans', 'visit', 'enquiry', 'footer'],
})
```

**Collect the files the page links.** Images and fonts are not in the HTML — collect them into the asset folder, or the converted site builds green and renders broken.

**Lifting the inline `<style>` and `<script>` into files is an improvement, not part of the conversion.** A move changes more than it looks like it does: merged styles land at the first one's position, so an external `<link>` that sat between them now overrides them; a `<style media="print">` merged in applies on screen; a relative `url()` resolves against `css/` instead of the page; `defer` makes an inline script run after parsing instead of where it stood; a CSP nonce stops matching. `assets.styles` and `assets.scripts` carry each block's `attrs` for the day you do it. When you do, use `{{asset}}` rather than a typed path, and verify again afterwards.

**Lift the copy into a model.** The test that settles most cases: _a person should be able to change the copy without opening a `.hbs` file._ Headings, prose, labels, prices and an image's `src`/`alt` go into `src/models/<page>.json`; elements, classes and ARIA stay in the partial; a repeated block becomes an array with one `{{#each}}` over it. Hand each partial its own slice at the call site — `{{> "sections/hero" model.hero}}` — so a section can only read what belongs to it.

The engine does not do this part and will not learn to. `hero: { kicker, heading, intro }` is semantic naming, and nothing could check a guess at it.

**A fact that appears more than once is not model data — it is config.** An address in a Visit section and again in a footer, a phone number in the markup and in a `tel:` link, a business name in the `<title>` and the brand: those go in a `config/` module spread into `new Kiss()`. Duplication is what earns that folder, not file length.

**Inside a partial you handed a model slice, that is `{{@root.config.…}}`.** Giving a partial `model.visit` as its context replaces the context, so plain `{{config.…}}` resolves to nothing and renders **empty** — no warning, no failed page, `check` still green, `links` and `audit` both clean. The only thing that catches it is reading the page. An unsliced partial (chrome invoked as `{{> "site/footer"}}`) still sees plain `{{config.…}}`, which is why both spellings appear in a converted site and why the difference is easy to miss.

Two more things belong in `router.js` rather than in the model, and the second is the quieter of the two:

- **`siteUrl`**, which `{{canonical}}`, `.sitemap()` and `.robots()` all need. An artifact rarely carries its own domain; if you genuinely cannot establish it, say so rather than inventing one silently, because it is baked into every canonical link.
- **Give every page a real `title` and `description`.** A page's title is its `title` option, else its model's `title`, else its slug, title-cased; its description is whatever the layout prints (§ .page()). A page with neither still builds, so a converted home page ships as `<title>Index</title>`. That is plausible enough to survive review, and nothing catches it — the audit only flags an absent title, and a body-level comparison never looks at `<head>`.

#### Verifying it

A conversion is finished when the built page **looks like the input**, not when it builds. Compare the two bodies by element sequence and by visible text, decoding HTML entities on both sides first — moving copy into a model means Handlebars escapes it, so an apostrophe becomes `&#x27;` in the source and an apostrophe on screen. That is escaping working; reaching for a triple-stache to make the bytes match would turn it off, which is worse than the difference it hides.

Declare any difference you accept rather than loosening the comparison until it stops reporting one. A comparison that can never fail tells you nothing, and a conversion that normalises something — an address a page spelled two ways, say — has still changed the page.

**Compare the stylesheet too, and the `<title>`.** A body comparison covers neither, and the stylesheet is where "keep what it looks like" actually lives. Compiling the original `<style>` block with `sass --style=compressed` and diffing it against the built CSS is a two-minute check that either proves the split lossless on your input or tells you it is not.

Then run `npx kiss-ssg check` (see [Checking a build](#checking-a-build)) and read the `audit` findings. An artifact almost never has a canonical link, a favicon, an `og:image` or a 404 page, and all four are worth adding — **after** the comparison came back clean.

`examples/12-from-a-single-file/` is the whole sequence as running code: the artifact it started from, the conversion script, the comparison, and the site that came out. For an agent doing this on a real page, the `kiss-site-import` skill walks the same steps.

### Checking a build

`npx kiss-ssg check [script]` builds the site your script builds (`router.js` when you name none) and tells you whether it worked — without publishing anything. Before the build it says on stderr which kiss-ssg the site resolves, and names a `node_modules/kiss-ssg` that is a link to a working tree rather than the registry package — the shape a plain `npm install` leaves behind after a `file:` dependency is repinned to a version range, because the lockfile's entry still satisfies it; `npm install kiss-ssg@^<version> --save-dev` re-resolves it. The build is staged and then discarded, so the build folder is neither emptied nor written, and what you get back is the verdict instead of the output:

```bash
npx kiss-ssg check router.js             # JSON, one report per Kiss instance — and, if the
                                         # site has recorded an AIKB/, what changed since
npx kiss-ssg check router.js --summary   # one line per instance instead
npx kiss-ssg check menu.js 2026-spring   # arguments after the script go to the script
npx kiss-ssg check --against last.jsonl router.js  # diff against some other report instead
```

```json
[
  {
    "ok": false,
    "mode": "check",
    "buildDir": "./public",
    "duration": 160,
    "pages": [
      {
        "view": "index.hbs",
        "buildTo": "./public/index.html",
        "ok": true,
        "hash": "9c1185a5c5e9fc54612808977ee8f548b2258d31"
      }
    ],
    "failures": [
      {
        "view": "stockists/stockist.hbs [item 3: harbour-market-stall]",
        "buildTo": null,
        "message": "Incomplete stockist record — missing address"
      }
    ],
    "assets": [{ "source": "css/site.css", "target": "css/site.605b52d7.css" }],
    "sitemap": "./public/sitemap.xml",
    "pipeline": [{ "name": "tailwind", "ok": true, "duration": 420 }],
    "llms": "./public/llms.txt",
    "links": {
      "checked": 24,
      "broken": [{ "page": "./public/about.html", "href": "/news/gone" }]
    },
    "redirects": {
      "file": "./public/_redirects",
      "aliases": 2,
      "removed": ["/news/autumn-2025.html"],
      "collisions": [],
      "moved": [
        { "id": "about", "from": "/about.html", "to": "/company/about.html" }
      ]
    },
    "feed": "./public/feed.xml"
  }
]
```

It exits **1** if any report is `ok: false`, if your script itself exited non-zero, or if no report was written at all — a script that never awaits `.complete()` reports nothing, which is itself the finding: the build says so (`was built without complete()`) and exits 1, and a script that exits 0 having settled nothing gets the command's own line, `no build report was written`. Exit 0 with `ok: true` everywhere is the only passing result, which makes it a one-line CI step. `--summary` changes only what is printed, never the exit code, so read the exit code rather than the line: a script that exits non-zero after a clean build prints `ok` and still exits 1. Your site's own build log goes to stderr, so stdout is nothing but the JSON. `--summary` is the command's own flag and is read wherever you write it, so a site that needs that word for itself takes it after a bare `--` (`npx kiss-ssg check menu.js -- --summary`). Each page carries `hash`, the sha1 of the bytes it wrote — `null` for a page that failed or that you registered with `generate: false`.

When the site has recorded a knowledge base (see [Recording the knowledge base](#recording-the-knowledge-base)), `check` diffs against its `AIKB/last-build.json` without being asked. `--against <file>` (before the script) names a different baseline: it reads a report an earlier build left behind — a `KISS_REPORT` JSON Lines file, the JSON array `check` itself prints, the `{ reports, diff }` object it prints once it diffs, or a single report object, all four read without you having to say which — and tells you which pages this build would add, remove or change. Pages are matched by output path and compared by `hash`, so it answers about the bytes a browser would receive rather than about which files you happened to touch; a page whose `hash` is `null` on either side counts as changed, except a page skipped with `generate: false` on both sides, which is unchanged. Reports are paired by `buildDir`, so a script that builds several sites gets one diff each, and a file holding several builds of one folder is compared against the newest. Under `--summary` the diff prints under that site's line:

```
ok ./public (check) — 6 pages, 0 failed, 2 assets, 153ms
  ~ asset css/site.css -> css/site.136acc63.css (was css/site.e7abc083.css)
  + ./public/news/spring-2026.html
  - ./public/news/autumn-2025.html
  ~ ./public/news/index.html
  = 3 unchanged
```

A site that builds learning packages also gets a row for each zip that moved, after its pages, so you know which to upload to the LMS again:

```
  ~ ./public/espresso/extraction.html
  = 2 unchanged
  ~ package ./public/packages/espresso-basics.imscp.zip
  ~ package ./public/packages/espresso-basics.scorm12.zip
  = 2 packages unchanged
```

A zip is compared by the hash of its bytes, which depends on nothing but the files in it. A build that wrote no packages (packaging off, or a failed build) prints no package rows, rather than calling every package removed.

Without `--summary`, stdout becomes `{ "reports": [...], "diff": [...] }` instead of the bare array whenever there is a diff to print — under `--against`, or under `check` when the site has a recorded baseline — and `diff` runs in the same order as `reports`, one `{ buildDir, added, removed, changed, unchanged, assets }` entry each, every list sorted, with `packages: { added, removed, changed, unchanged }` when that build wrote learning packages. A missing or unreadable file is a usage error (exit 1, nothing built). The diff never changes the exit code: it describes the build, it does not judge it.

**Assets that moved are named under the pages.** Whenever a diff has pages in it, `formatDiff` **opens** with one `  ~ asset <source> -> <target> (was <target>)` row per emitted asset whose filename changed — above the page rows, capped at ten with `  … and N more assets changed` — and `diff[].assets` carries the same rows as `{ source, from, to }`. This exists because of `assets.hash`: a hashed stylesheet's filename **is** its content hash, so one changed asset rewrites the `<link href>` of every page that references it and the diff reads `~ <every page>, = 0 unchanged` with nothing in any page source to explain it. The row names the cause, and it goes first because that is where the reader already is: after a two-hundred-page list it would be a footnote reached by scrolling past everything it explains. Only assets both builds emitted are rows — one the baseline never saw has no previous name to have moved from — and nothing is printed when no page moved, since the rows are there to explain a diff rather than to be one.

**Broken internal links.** Every settled non-dev build also scans its own output and reports what it found as `report().links` — `{ checked, hostServed, broken: [{ page, href }], orphans }` — with one `  broken link: <page> -> <href>` line per finding under `--summary`. It checks the `href`, `src`, each `srcset` candidate and `action` of every `a`, `link`, `script`, `img`, `source`, `video`, `audio`, `iframe` and `form` your pages wrote, resolving a root-relative path against the build folder and a relative one against the folder the page is served from (its own, except that under `links: { trailingSlash: false }` a directory index served at `/blog/post` resolves from `/blog/`, as a browser does), and accepting a file that is there, a page this build wrote, `<path>/` → `<path>/index.html`, an extension-less `<path>` → `<path>.html` or `<path>/index.html`, and an asset under the name `{{asset}}` actually emitted.

An absolute URL on your own `siteUrl` counts as **internal** — that is what catches a renamed slug still linked from a nav or a `{{canonical}}`. Another origin, a protocol-relative `//host/x`, `mailto:`, `tel:`, `data:`, `javascript:`, a bare `#fragment` and an empty value are ignored, bar one case: a `//` link whose host names a file this build wrote is **broken**, because `href="/{{link "about"}}"` writes `//about.html`, which a browser asks a host called `about.html` for. A real host that shares a name with a built path (a page at `/example.com/` beside `href="//example.com/"`) is listed too; write its scheme, `https://example.com/`; a query string and a fragment are stripped before resolving. Under `assets.hash` a hardcoded `/css/site.css` **is** a finding, because the file on disk is `css/site.<hash>.css` — use `{{asset}}`.

**A site served from a path prefix** (`siteUrl: 'https://example.com/docs/'`) is checked where the browser asks for each URL. A root-relative `/docs/about/` is your `about/`. A root-relative `/about/`, or `https://example.com/about/`, is a request for the origin's root, outside your site. If it names a page you built, it is reported broken: it is that page's address without the prefix, the mistake a plain `{{link}}` makes there (use `absolute=true`). If it names nothing you built, such as a link back to a main site at `/shop/`, it is somebody else's and is left alone. The exception is `/`: your build always has an index, so a link to the origin's root is reported until you list it in `hostServed: ['/']`.

The finding is advisory: it never changes `ok` and never changes the exit code. Set `links: { check: false }` to turn the scan off. Paths your **host** serves that no build folder holds — a rewrite to a function, a bundle a post-build step writes, a file another script writes after kiss settles — go in `links: { hostServed: ['/v1/**', '/llms.txt'] }`: a reference the build cannot resolve that matches one is counted in `links.hostServed` rather than listed as broken. A pattern is the whole root-relative path; `*` matches within one segment, `**` across them, and every other character is literal. It is matched against the path the browser requests: `..` is resolved and stops at the origin root (`/v1/../gone.html` is a request for `/gone.html`), and a site whose `siteUrl` carries a path prefix writes its patterns with the prefix (`https://example.com/docs` → `/docs/api/**`). `{{link}}` and the checker are two halves of one thing: the helper renders a path the resolver accepts by construction, so a site whose internal hrefs are all `{{link}}` reports no broken links and the scan stays the net for the hand-written references beside them — with one qualifier, that the scan only knows the pages which wrote bytes, so a `{{link}}` to a page that failed to render is _not_ listed as broken on the pages that linked it: that page's own failure is the finding, and the log line says how many such references were left out. A dev build or a watch rebuild always reports `links: null` — a scoped re-render has not rewritten every page, so there is nothing honest to scan.

**Orphan pages.** The same scan lists, as `links.orphans`, every HTML page no other page links to by any spelling, which only a search engine or a URL someone was given can reach. `--summary` names the first five on one line, `orphan pages (N, no other page links to them): …`. The home page and `404.html` are never orphans, and neither is a page in a learning package, which an LMS opens from the package's manifest. A page that links only to itself is still one. It is advisory, like a broken link: a campaign landing page may be unlinked on purpose. The `kiss-information-architecture` skill reads it.

**Launch-readiness audit.** Every settled non-dev build whose pages all succeeded also asks whether the site looks finished — from the HTML it wrote, the files in its build folder and its own state — and reports it as `report().audit`: `{ checked, ignored, skipped, findings: [{ check, page, detail }] }`. It runs under `check` too, and every `page` names the folder you asked for. Under `--summary`, and in the build log after an `Audit: N pages, M findings from K checks` line, each check that fired gets one line naming up to three of the paths it fired on. Five checks get one line per value instead, because the value is what you change: the two duplicate checks, `viewport-zoom-lock`, `fragment-missing` and `checkbox-prechecked` (whose value is the box's label).

```
  audit description-missing: 12 pages (./public/about.html, ./public/contact.html, ./public/index.html, …)
  audit title-duplicate: "Aster & Oak" on 2 pages (./public/about.html, ./public/contact.html)
  audit fragment-missing: "/about.html#team" on 3 pages (./public/blog/index.html, ./public/contact.html, ./public/index.html)
  audit favicon-missing
  audit stray-file: 2 files (./public/css/site.css.map, ./public/.DS_Store)
```

The checks, by the id `check` carries:

| id                                                                    | fires when                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title-missing`, `description-missing`                                | a page has no `<title>`, or no `<meta name="description">`, or an empty one                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `title-duplicate`, `description-duplicate`                            | two or more pages share one — a page whose `canonical` option names another URL is left out, since it has said it is a copy                                                                                                                                                                                                                                                                                                                                                                                    |
| `og-image-missing`, `og-image-relative`                               | no `og:image`, or one that is not an absolute `http(s)` URL — scrapers do not resolve a relative one                                                                                                                                                                                                                                                                                                                                                                                                           |
| `canonical-missing`                                                   | `siteUrl` is set and the page has no `<link rel="canonical">` — `{{canonical}}` writes it                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `img-alt-missing`                                                     | an `<img>` with no `alt` attribute at all (`alt=""` is right for a decorative image)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `h1-count`, `heading-skip`                                            | a page without exactly one `<h1>`, or one whose headings jump a level (`h2 -> h4`)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `viewport-zoom-lock`                                                  | a `<meta name="viewport">` with `user-scalable=no` (or `0`), or a `maximum-scale` below 2, stops the 200% zoom WCAG 1.4.4 asks for                                                                                                                                                                                                                                                                                                                                                                             |
| `href-hash`                                                           | an `<a>` or `<area>` with `href="#"`: a link to nowhere, usually a control that should be a `<button>`, or a link not yet filled in                                                                                                                                                                                                                                                                                                                                                                            |
| `fragment-missing`                                                    | a link's `#fragment` names no `id` (or `<a name>`) on the page it lands on, whether that page is this one or another the build wrote                                                                                                                                                                                                                                                                                                                                                                           |
| `favicon-missing`                                                     | no page links an icon and there is no `favicon.ico` at the build root                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `not-found-missing`                                                   | no `404.html` at the build root — under `extensionLess` a `404` view lands at `404/index.html`, which hosts do not serve                                                                                                                                                                                                                                                                                                                                                                                       |
| `site-url-local`                                                      | `siteUrl` is `localhost`, `127.*`, a `.local`/`.test`/`.invalid` name or a preview deploy (`.example` is fine)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `debug-dump`                                                          | `viewStats()` under `verbose: true` wrote `debug.json`, every page's options, into the build                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `stray-file`                                                          | a dotfile (bar `.nojekyll`, `.htaccess` and `.well-known/`), a `.map`, `.log`, `.bak`, `.swp` or `~` file, `.DS_Store` or `Thumbs.db`                                                                                                                                                                                                                                                                                                                                                                          |
| `console-log`                                                         | a `.js` file you wrote contains `console.log(` — `*.min.js`, `vendor/` and `node_modules/` are skipped                                                                                                                                                                                                                                                                                                                                                                                                         |
| `privacy-link-missing`                                                | a page with a form that asks for an email address or a phone number has no link to the privacy page                                                                                                                                                                                                                                                                                                                                                                                                            |
| `placeholder-left`                                                    | a page still carries a `<mark>`, or the bracketed text `[to confirm`                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `checkbox-prechecked`                                                 | a checkbox is ticked before the reader ticks it, and its label is about marketing (offers, news, newsletters, partners, third parties)                                                                                                                                                                                                                                                                                                                                                                         |
| `consent-missing`, `consent-ungated`, `consent-ads-cmp` and five more | a tracker, an embed or an ad tag the consent manager does not hold back, and its settings; [Cookie consent](#cookie-consent) lists all seven                                                                                                                                                                                                                                                                                                                                                                   |
| `img-dimensions-missing`                                              | an `<img>` with no `width` or no `height`, and no inline `aspect-ratio` other than `auto`. One finding per image per page; an image in a `<template>` or an `<svg>` is not read, one in `<noscript>` is. A site that sizes every image in CSS ignores the check, saying so                                                                                                                                                                                                                                     |
| `img-first-lazy`                                                      | an `<img>` that is `loading="lazy"` and `fetchpriority="high"` at once (certain), or the first `<img>` in `<main>` before its first `<h2>` is lazy: that one may be the first image a visitor sees (an approximation, not a measurement). An `{{embed}}` poster there takes `eager=true`                                                                                                                                                                                                                       |
| `fetchpriority-excess`, `font-preload-excess`                         | more than two elements with `fetchpriority="high"`, or more than two `<link rel="preload" as="font">`: when everything is first, nothing is                                                                                                                                                                                                                                                                                                                                                                    |
| `script-blocking`                                                     | a `<script src>` in the head (before `</head>` or `<body>`) that runs as a classic script with neither `defer` nor `async`. A module, a consent-gated script and a data block (JSON-LD, speculation rules, an import map) never fire                                                                                                                                                                                                                                                                           |
| `host-unset`                                                          | once for the site: the build wrote hashed files or has aliases, and neither `host` nor that concern's `format` chose a host file ([Cache headers](#cache-headers), [Redirects](#redirects))                                                                                                                                                                                                                                                                                                                    |
| `image-oversized`                                                     | a JPEG, PNG, WebP or AVIF in the build over 200 KB that a page's `<img src>` or an `<img>`/`<source>` `srcset` names, once per file per page, the detail naming the file and its size. In a `<picture>` whose first `<source>` has a `type` and no `media` (what `{{image}}` writes), only that source counts: every current browser loads it, and the later formats and the `<img>` are fallbacks. A CSS background image is not read. The threshold is provisional ([Responsive images](#responsive-images)) |
| `image-location-metadata`                                             | a shipped JPEG, PNG, WebP or AVIF whose EXIF GPS block or XMP packet names a latitude or longitude, referenced or not. Strip it from the file in `src/` (`npx kiss-ssg images <script> --write`): the original is still copied, so `{{image}}` alone does not remove it                                                                                                                                                                                                                                        |
| `img-not-responsive`                                                  | an `<img>` with no `srcset`, outside any `<picture>`, whose `src` is a raster in the build: one browsers fetch at one size on every screen. The worklist for moving it to `{{image}}`                                                                                                                                                                                                                                                                                                                          |
| `id-slug-mismatch`                                                    | a page whose explicit `id` ends in its slug as the page or its controller gave it, where `toSlug` changed that slug before the page was written (a trailing space, a leading `-`, a capital). Build the id from `utils.toSlug(slug)` ([.pages()](#pages))                                                                                                                                                                                                                                                      |

Like the link scan, the findings are advisory: they never change `ok` and never change the exit code. A check your site deliberately does not want goes in `audit: { ignore: ['og-image-missing'] }`, with a comment saying why; it is then listed in `ignored`, so a clean audit with checks switched off is never mistaken for a clean site, and an id that is not a check throws when the `Kiss` is constructed. Under `cleanBuild: false` the build folder holds earlier builds' files, so the five checks that read it — `not-found-missing`, `stray-file`, `console-log`, `image-oversized`, `image-location-metadata` — do not run and are listed in `skipped`. `audit: false` turns the whole pass off; a dev build, a watch rebuild and a build with any failure report `audit: null`.

**What `fragment-missing` can and cannot see.** It reads the ids in the HTML the build wrote, so it checks a skip link (`<a href="#main">` against `<main id="main">`), an in-page table of contents, and a cross-page `{{link "about"}}#team`, resolved to the page exactly as the link scan resolves its path. It leaves alone what it cannot judge:

- `#top`, which a browser scrolls to the top of the page when no element claims it;
- a text fragment (`#:~:text=…`), though a fragment before one is still checked;
- a client-side route or script hook: a fragment starting `/` or `!` (`#/settings`, `#!`);
- a fragment on anything that is not a page this build wrote: a PDF, an asset, another site, or a page written by another instance or an earlier build;
- every bare fragment on a page with a `<base href>`, since that moves what the fragment resolves against.

Two cases come up often:

- **An `id` your script adds at runtime** is not in the written HTML, so the link to it is reported. `audit.ignore` turns off a whole check, so ignoring `fragment-missing` for that reason turns off its coverage of your skip link too. `href-hash` is a separate id so that the commonest deliberate case, a `href="#"` toggle, can be ignored on its own.
- **A heading in Markdown has no `id`:** markdown-it writes `# Team` as `<h1>Team</h1>`. So a Markdown link to `#team` is reported until the target carries one. Add the ids with a plugin such as `markdown-it-anchor` (`kiss.markdown.use(anchor)`, [Markdown options](#markdown-options)), or write that heading as HTML (`<h2 id="team">Team</h2>`), which Markdown allows.

The `.md` copies beside each page are not audited. Only `.html` output is.

Every `detail` is the value as the page was written, after minification, so `viewport-zoom-lock`'s is the content with the minifier's spacing (`width=device-width,maximum-scale=1`).

**The three privacy checks.** They find what a privacy review would otherwise find by reading every page; the `kiss-legal-and-privacy` skill says what to do about each.

- **`privacy-link-missing`** reads each `<form>`. A form counts when one of its fields has `type="email"` or `type="tel"`, a `name` of `email`, `e-mail`, `tel`, `phone` or `telephone`, or an `autocomplete` of `email` or `tel…`. A `type="hidden"` field does not count, and neither does a honeypot: a field named `bot-field`, or the one the form's `netlify-honeypot` attribute names. Such a page needs an `<a>` that resolves, the way the link scan resolves any link, to the privacy page. That is the page whose id is `privacy`, or failing that the page written to `privacy.html` or `privacy/index.html`. Name a different one with `audit: { privacyPage: '<id>' }`. Link text is never read, a link to another site never counts, and the privacy page needs no link to itself. A page with a `<base href>` is not checked, because its relative links resolve somewhere the build cannot see (the fragment check skips it too). The `detail` is the field that made the form count. With no privacy page at all, one site-wide line says so; a `privacyPage` no page has is reported the same way rather than thrown. A newsletter form in the footer fires on every page that does not also link the privacy page: one line, naming three of them.
- **`placeholder-left`** fires on every `<mark>`, and on the text `[to confirm` outside one, in the page's markup (not in a script, a style, a template or a comment, and not inside `<code>` or `<pre>`, where a page documenting the marker quotes it). Write an unconfirmed fact as `<mark>[to confirm: the registered office]</mark>`, and the build will not let it ship unnoticed. The bare words "to confirm" are prose ("we will email you to confirm your booking") and never fire. A site that uses `<mark>` for highlighting ignores the check.
- **`checkbox-prechecked`** fires on an `<input type="checkbox" checked>` whose label mentions offers, news, a newsletter, marketing, promotions, partners or third parties, as whole words, so "renews" is not "news". The label is read from a `<label for>`, a wrapping `<label>`, `aria-label` and `aria-labelledby`. `data-checked` and `aria-checked` are not `checked`. "Updates" is not on the list, because a box for service updates is not marketing.

**Third-party origins.** Every build that wrote HTML and did not fail also lists, as `report().thirdParty`, the origins other than your own that its pages fetch from:

```json
"thirdParty": {
  "siteUrl": "https://weak-site.example",
  "pages": [
    {
      "page": "./public/about.html",
      "origins": [
        { "origin": "https://fonts.googleapis.com", "kinds": ["stylesheet"] },
        { "origin": "https://fonts.gstatic.com", "kinds": ["preconnect"] },
        { "origin": "https://www.googletagmanager.com", "kinds": ["script"] },
        { "origin": "https://www.youtube-nocookie.com", "kinds": ["iframe"] }
      ]
    },
    …
  ],
  "origins": [
    "https://fonts.googleapis.com",
    "https://fonts.gstatic.com",
    "https://www.googletagmanager.com",
    "https://www.youtube-nocookie.com"
  ]
}
```

It reads `<script src>`, `<iframe src>`, `<img>` and `<source>` `src` and `srcset`, `<video>`/`<audio>` `src` and `poster`, `<form action>`, and `<link>` with a `rel` of `stylesheet`, `preload`, `preconnect` or `dns-prefetch`. The kinds are `script`, `iframe`, `img`, `media`, `form-action`, `stylesheet`, `preconnect`, `dns-prefetch`, and `preload`, or `preload:<as>` when the link says what it preloads (`preload:font`). It never reads an `<a>`, a canonical or an alternate link, because a browser fetches nothing from those. An origin is your own when its host is `siteUrl`'s, with a leading `www.` ignored on both sides. A relative URL is always your own, and a `//host` URL is read as https. With `siteUrl` unset or local, kiss cannot tell which origin is yours, so every absolute origin is listed and `siteUrl` is `null`. `--summary` names them on one line, `third-party origins (N): …`. It is a fact, not a finding: `audit: false` does not turn it off, and it never changes `ok`. A failed build reports `null`, since its list would be partial. It sees **static markup only**: an iframe your script injects, or a font a stylesheet `@import`s, is not in it. An empty list proves nothing, and the browser pass in `kiss-site-review` is what measures storage and requests. An origin that a consent service holds back carries `services: ['gtm']` beside its `kinds`: it is fetched only after the visitor allows it ([Cookie consent](#cookie-consent)).

**Redirects and renames.** The same report carries `redirects` — the redirect files this build wrote from your pages' `aliases`, the resolved `rules` as data, and three more advisory findings: a page the last record had that this build no longer writes and no alias covers (`  removed without redirect: <path>`), a page the record and this build share an `id` with that is now written somewhere else with nothing answering its old URL (`  moved without redirect: <from> -> <to> (<id>)`), and an alias a live page already answers, which the host will silently ignore (`  alias collides with a page: <path>`). See [Redirects](#redirects).

Under check, the site's own build log **counts** broken links and audit findings (`3 broken links (listed in the check report)`, `Audit: 8 pages, 5 findings from 3 checks (listed in the check report)`) instead of listing them, because a terminal shows stderr beside the summary and every finding would be printed twice; the report is the list. Under `--summary`, `  audit skipped (cleanBuild: false): <ids>` names the audit checks a `cleanBuild: false` build did not run, and `N pages canonical elsewhere` counts the pages whose `canonical` option names another URL.
`kiss-ssg check`, like `build` and `dev`, passes its request to the script's process itself (a preload, no variable). You can still drive the same thing by hand, and `KISS_CHECK=1` keeps working until 3.0: it turns any build into a check (`cleanBuild` becomes `'atomic'`, `dev` becomes `false`, and the staging folder is discarded when `.complete()` settles whether the build passed or failed), and `KISS_REPORT=<file>` appends each settled build's report to a file as JSON Lines, one line per `Kiss` instance; `KISS_AIKB=1` (same rule again) is the one thing `kiss-ssg aikb` adds on top of those two. Any value counts as set except `0`, `false` and the empty string. None of them changes your script's exit code — that stays yours.

Two things a check cannot make true. A site that reads its own build folder back after `.complete()` — an index listing the version folders on disk — sees a folder nothing was published into. And a site with `cleanBuild: false` that relies on files an earlier build left behind starts from an empty staging folder, because a check stages everything.

`outputs.collisions` lists output paths claimed by multiple producers, their observed `producers` (`{ owner, kind }`), current `winner` (or null), and `refused` owner names. Collisions track active producers and disappear when a conflicting source is removed; page renames do not collide with the previous build. File paths use the configured build-folder spelling in plain, atomic and check builds. They remain advisory: they do not change `ok` or the check exit code. On a discarded check build, the winner describes the last successful writer before disposal. Inline-template owners use compact fingerprint IDs rather than template bodies.

#### Measuring speed

`npx kiss-ssg speed <build-folder | url>` measures pages with [Lighthouse](https://developer.chrome.com/docs/lighthouse), so a change can be judged by numbers rather than by eye. Lighthouse is an **optional peer**: kiss installs nothing, and a site that wants the numbers installs it once (it needs Node 22.19 or later, and a Chrome on the machine):

```bash
npm install -D lighthouse
npm run build
npx kiss-ssg speed public --page / --page /blog/ --out speed-before.json
```

It never builds: build first, then name the folder (`folders.build`, `public/` by default), which it serves as the site root on a free port. A URL is measured as it is, and only a deployed URL shows delivery: the CDN, compression and cache headers. Each page (`--page`, `/` by default) is measured `--runs` times (3 by default, 1–9), each run in a fresh Chrome with Lighthouse's mobile preset and simulated throttling, and the table gives the **median** of each: the performance score, LCP, CLS, TBT, FCP, Speed Index, total bytes and the number of requests, with the score's spread.

`--out <file>` writes those numbers as JSON; `--against <file>` compares this run with an earlier one, page by page, and marks a metric **changed** only when the change is larger than the spread of both runs, so noise is never reported as a gain:

```bash
npx kiss-ssg speed public --page / --page /blog/ --against speed-before.json
```

It exits 0 when every page was measured, 1 when a page failed to load or Lighthouse failed, and 2 on a usage error or a missing prerequisite, naming it (`npm install -D lighthouse`, the Node version, or `CHROME_PATH` when no Chrome is found). These are lab numbers from one machine with an empty cache, never the field verdict real visitors give: Search Console's Core Web Vitals report is that. `npx kiss-ssg speed --help` has every option.

#### Auditing CSS

`npx kiss-ssg css <build-folder>` reads a built site and says how its CSS is split, the same way every run, with no browser:

```bash
npm run build
npx kiss-ssg css public --out css-before.json
```

- **Each stylesheet:** its Brotli size, how many pages link it, and how much of it is **removable**: the share of its compressed bytes no linking page uses, measured with the same PurgeCSS run as `assets.purge`.
- **Each inline `<style>` block**, and the pages it is on. kiss's own consent CSS (`data-kiss-…`) is left out.
- **Four findings:**
  - `stylesheet-one-page`: a stylesheet only one page links.
  - `inline-style-repeated`: one inline block on two or more pages.
  - `rule-duplicated`: an identical rule in two stylesheets.
  - `inline-style-blocked-by-csp`: inline CSS on a site whose `_headers` sets a `style-src-elem`, `style-src` or `default-src` without `'unsafe-inline'`. A policy that allows the block by hash or nonce is still reported.

The rule they check: CSS goes where the pages that use it share it. That means the site stylesheet for what most pages use, a stylesheet per page type for one type's own styling, and inline `<style>` for one page's (the `kiss-performance` skill has the reasoning). `--out` writes the whole audit as JSON, byte-identical for the same folder, so a before and an after can be compared. A stylesheet the build links but did not write (one a separate tool produces) is listed as `missing`. Findings are advisory, and the command exits 0. It exits 2 on a usage error.

### Recording the knowledge base

`npx kiss-ssg aikb <script>` writes the site's own knowledge base into `config.folders.aikb` (default `./AIKB`) — the map of the site as the build saw it, for the developer who comes back to it in two years and finds that every context window that held this is gone. It runs exactly the build `check` runs — staged and then discarded, publishing nothing — and the folder is the only thing it leaves behind.

```bash
npx kiss-ssg aikb router.js             # record it
npx kiss-ssg aikb router.js --summary   # ...and say in one line whether it did
```

Nothing else writes that folder. There is no API call for it, and an ordinary build, a `check`, a dev server and a watch rebuild all leave it exactly as they found it. Recording is a **ceremony**: run it when a piece of work is finished, and commit what it wrote. That is what makes `npx kiss-ssg check` mean "what have I changed since this work opened" rather than "since the last time anybody ran a build".

**It refuses to record a build that did not work.** A failed build writes nothing, and `--summary` says `not recorded — build failed`; the exit code is `check`'s. A dev build writes nothing either. The previous record stays exactly as it was — a knowledge base describing a broken build is worse than a slightly old one.

Four files, and all of them are byte-stable across two identical records — nothing is timestamped and every list is sorted — so recording an unchanged site twice leaves `git status` clean and any diff in the folder is a real change to the shape of the site. `README.md` is written once if it is absent and never overwritten: what the folder is, which files are generated, how to write and stamp a note, what the four findings mean, and what `site.md` is for. `site-map.md` and `site-map.json` are the map itself — the site's URL, build folder and source folders; a row per page giving its output path, view, model source, controller source and the partials and layouts it actually rendered; the partial → pages index; models and controllers with the pages that used them; the asset pipeline's steps; and a `## Subjects` table — each subject, the note it wants, and the first 12 characters of its hash (`site-map.json` carries the whole hash). Each page row also carries the page's `id`, so that `Id` column is the list of `{{link}}` targets the site answers to — the autocomplete for an agent adding a page or linking to one. `last-build.json` is that build's report with every timing dropped, and it is the baseline `npx kiss-ssg check` diffs your working tree against. Two lists are kept as summaries, because the file is committed on every record and a large site's findings made it megabytes: `audit` keeps one row per check that fired (`{ check, findings, pages }`) in place of `findings`, and `thirdParty` keeps each origin with how many pages fetch it (`{ origin, pages }`) in place of each page's list. The whole lists are still in `report()` and in what `npx kiss-ssg check --json` prints.

The folder is **source, not output**: it sits outside `config.folders.build`, survives `cleanBuild`, and is meant to be committed. Setting `folders.aikb: null` switches it off altogether.

**Having the folder is not the same as opting in.** A build reports `report().aikb` only when `folders.aikb` is set _and_ `<folder>/site-map.json` is there — the one file only a record writes. Until then `aikb` is `null` and no map is built, so the default `./AIKB` is harmless in a repository whose `AIKB/` is something else entirely. Once a site has recorded, every build — a `check` included — reports the folder and the note findings, with `written: false`.

**Notes are yours; the engine never writes one.** A map says what the site is; a note says why, which no build can work out. Three kinds of subject carry judgement, and each wants a note under `AIKB/notes/` at a path derived mechanically from its id:

| Subject                                               | Its note                                         |
| ----------------------------------------------------- | ------------------------------------------------ |
| a controller file, e.g. `stockist.js`                 | `AIKB/notes/controllers/stockist.md`             |
| a URL model, e.g. `https://api.example.com/v2/events` | `AIKB/notes/models/api.example.com-v2-events.md` |
| an asset pipeline step, e.g. `tailwind`               | `AIKB/notes/pipeline/tailwind.md`                |

Plain pages, partials and `.json` models are deliberately not subjects — a note saying "renders the about page" is noise. An inline controller or an object model has no file to attach a note to, and is not a subject either. Suggested headings, which nothing enforces: `## What it does`, `## Why it is this way`, `## Gotchas`.

**Every subject carries a hash, and a note may be stamped with it.** `site-map.json`'s `subjects` is `{ kind, id, note, hash }` per subject: sha1 of the controller file (line endings normalised, so a Windows checkout hashes the same), or of the pipeline step's whole `run` string (the map itself records only the step's program, so a token typed into a command is hashed, never written), and `null` for a URL model — whose id _is_ the subject, so there is nothing for a hash to add. Copy it into the note's frontmatter as `subject-hash: <sha1>` when you write or review the note. The engine never writes a stamp, and an unstamped note is never reported stale — stamping is opt-in, per note. The hash to stamp with is on _every_ build's report as `report().aikb.subjects`, not only on a record's: when a stale note is found, `site-map.json` on disk still describes the previous record, so the report is the only place the current hash exists. `npx kiss-ssg check --subjects <script>` prints those, one line per subject: `<hash> <kind> <id> <note>`.

**`AIKB/site.md` is the page about the whole site** rather than about any one subject — authored, evergreen, and never written by the engine. It is scanned for dangling references when it is there and checked for nothing else. The generated `AIKB/README.md` names its five sections: What this site is and who for · How it is deployed · Conventions · Standing gotchas · Retired feedback. The `kiss-memory-consolidate` skill is what maintains it.

Every build reports four findings on `report().aikb.notes`: **missing** (a subject nobody has explained), **dead** (a note under `notes/` whose subject is not in the map), **stale** (a note whose `subject-hash` stamp is no longer its subject's hash — a URL model can never be stale) and **dangling** (`"<note path>: <token>"` for a backticked token in a note, or in `site.md`, that looks like a file reference and resolves to nothing: not a file on disk or under a source folder, a page view or output path, a partial name, a model or controller name, a folder in the map, or a path under the AIKB folder). `kiss-ssg check --summary` prints them as `note missing:` / `note dead:` / `note stale:` / `note dangling:` lines. The dangling filter is deliberately narrow — a token needs a `/` or a known extension and must hold no spaces, `<`, `>`, `*`, `{`, `}` or `$`; code fences, trailing-slash folders and anything with a URI scheme are skipped — because a lint that fires on every note is one people learn to ignore. None of the four is a build failure and none changes an exit code.

`examples/9-migrated-from-v1/AIKB/` and `examples/11-blog/AIKB/` are the runnable exemplars: committed knowledge bases recorded with `cd examples/<folder> && npx kiss-ssg aikb router.js` — every example is a folder with its own `router.js`, run from inside itself the way a real site is, each with authored notes beside it stamped with their controllers' hashes — one note on example 9, two on example 11. The `kiss-memory` plugin, for Claude Code or Codex (see [the README](README.md#remember-what-it-is)) is what reads the folder back.

### Branches and session logs

A site worked on with the `kiss-memory` skills keeps one session log per piece of work, `planning/sessions/<date>-<slug>.md`, whose frontmatter names its `branch:`, the `base:` it merges into and any `worktree:` it was opened in. Three commands answer the questions those skills ask about it, so no skill carries shell of its own. Run them from the site's folder:

```bash
npx kiss-ssg session                   # this branch's log
npx kiss-ssg session feat/x --from-branch   # read from the branch's own commits: <ref>:<path>
npx kiss-ssg session --get worktree    # one frontmatter value of this branch's log
npx kiss-ssg session --list            # every log, newest first: path, branch, status, consolidated
npx kiss-ssg base                      # the branch this work merges into
npx kiss-ssg base --ref                # the ref to diff against
npx kiss-ssg base --start              # the ref to start new work from
npx kiss-ssg base --base v2 --start    # the same, for a base named rather than looked up
npx kiss-ssg check --subjects router.js   # <hash> <kind> <id> <note>, to stamp notes with
npx kiss-ssg --version
```

`session` matches a log's frontmatter `branch:` exactly, as text, and reads the frontmatter only. CRLF endings, a byte-order mark, a quoted value and a trailing ` # comment` read as the plain value. It reads subfolders, prints paths from where you stand, and prints more than one path when a branch name was used twice: decide which is yours. `--from-branch` reads the branch's own commits, the local branch or origin's copy, so it finds a log committed in a worktree this checkout has not pulled.

`base` is the log's `base:` line, then the remote's default branch. With neither, it exits 1 and says to ask: it never assumes `main`. The name goes to stdout and where it came from to stderr. `--ref` and `--start` print refs in full (`refs/heads/…`, `refs/remotes/origin/…`), so a tag of the same name is never read in place of the branch. `--ref` is whichever of the local base and origin's this branch started from. `--start` is origin's, unless the local base has commits origin lacks, and when the two have diverged it exits 1 rather than choose.

Every refusal is one line on stderr with exit code 1, never a stack trace. A skill that needs these commands first checks the installed kiss-ssg has them: `npx kiss-ssg session --help` prints usage when it does.

### Upgrading a site

`kiss-ssg upgrade` installs a kiss-ssg release into the site in the current folder, checks that it really landed, and prints the upgrade notes between the version the site had and the new one. Run it by version, so npx fetches the release you mean: a site's own older kiss-ssg has no `upgrade` command.

```bash
npx kiss-ssg@latest upgrade --plan          # where the site is, what it would run, the notes; installs nothing
npx kiss-ssg@latest upgrade                 # install, check, print the notes
npx kiss-ssg@latest upgrade --plan --from 2.6.2   # the notes since 2.6.2, when it cannot tell
npx kiss-ssg@latest upgrade --json          # the same as JSON on stdout; npm's output goes to stderr
```

**What it installs.** `kiss-ssg@<its own version>`, exactly, into whichever of `dependencies` and `devDependencies` already holds kiss-ssg (`devDependencies` when neither does). That replaces a `file:` link, a URL or a git dependency. A plain `npm install` after a `file:` spec is edited keeps the link to the working tree, which is why the command names the version.

**What it checks afterwards**, and the exit code it gives: `node_modules/kiss-ssg` is that version and not a link to a working tree; `package.json`'s range allows it; and `package-lock.json` pins it from the registry npm is configured for (`npm config get registry`, so a private registry passes and a GitHub tarball does not). Each prints as an `ok:` or `FAILED:` line, with the fix, after the notes and just before the next step; any `FAILED` exits 1. A site already on the version passes the same checks and installs nothing.

**The notes** are every `### Upgrading` section of `CHANGELOG.md` after the site's version, up to and including the new one, oldest first; a release with none is counted, not printed. The site's version is, in order: `--from`, the installed copy, the committed lockfile's version when the installed copy already equals the new one (a site `npm update` moved), and the floor of `package.json`'s range. A `node_modules/kiss-ssg` linked to a working tree has no release version, so the notes start from nothing unless `--from` names one; the output says what the tree reports, as the `--from` to consider. A v1 site is pointed at this guide's § Migrating from v1 instead.

**When it refuses**, it writes nothing and exits 1: no `package.json`, or an installed registry release newer than itself. **When it will not install**, `--plan` still prints the notes and says why: uncommitted changes to `package.json` or the lockfile (so the upgrade is the only change in them), a git failure other than "not a repository", a registry npm cannot name (it is never assumed to be npmjs), an npm workspace member (install from the workspace's root with `-w`), or a pnpm, yarn or `npm-shrinkwrap.json` lockfile, which it does not drive or verify; install by hand, then read the notes with `--plan --from <old version>`. The lockfile it reads is the one in the folder it runs in, never a parent's.

After it, run `npx kiss-ssg check <script> --summary` before changing anything, and work the notes. The `kiss-site-migrate` skill is that method.

### Reporting to kiss-ssg

When kiss-ssg gets something wrong, or a site has to work around something it lacks, report it: a workaround kept quietly is one every other site re-learns. Feature requests are as welcome as bugs. `kiss-ssg issue` drafts the report from the site's folder and **never posts it**: it writes the draft outside the site and prints the command that files it, for you to read and run.

```bash
npx kiss-ssg check router.js > report.json       # the build to describe, when it is a build problem
npx kiss-ssg issue bug --title "Purge drops md:hover:bg-ink-900/80" --notes notes.md --report report.json
npx kiss-ssg issue feature --title "A 768 px image width" --notes notes.md
npx kiss-ssg issue --status https://github.com/cprobert/kiss-ssg/issues/78
npx kiss-ssg issue --filed                       # every issue the site's session logs say they filed
```

**The draft** has the issue form's headings, in its order. kiss fills the kiss-ssg version the site resolves, Node and the OS, the site's `package.json` name and its public URL (`--anonymous` leaves both out), and, for a bug, the build: from `--report` (what `kiss-ssg check` printed, or a `KISS_REPORT` file), otherwise from `AIKB/last-build.json`, which is the last recorded _passing_ build and is labelled so. Your words come from `--notes`, a Markdown file whose `###` headings are the form's (What happened, What was expected, Reproduction, Config excerpt; or What you were trying to do, What kiss does now, What would help, Workaround in use); text before any heading goes under the first. The config is not read: copy the keys involved into the notes, naming a secret by its variable (`process.env.API_TOKEN`), never its value.

**A token is refused.** The repository is public, so a draft or title holding something shaped like a token (GitHub, npm, Slack, AWS, Stripe, a Google API key, a JSON Web Token, an `sk-` key, a private key, or a long letters-and-digits value after `token`, `secret`, `password`, `apikey` or `authorization`) is not written: exit 1, naming the line and the kind, never the value.

**Before filing** it searches for issues with a similar title (with `gh`, when it is installed and signed in) and lists them, open first: comment on one instead if it is the same. Then it prints `! gh issue create --repo cprobert/kiss-ssg --title '…' --body-file '…'`. The `!` runs it inside a Claude Code session, so the URL `gh` prints lands in the conversation; record it in the session log as `filed: <URL>`.

**Hearing back.** A fix ships with `Fixes [#<n>](…/issues/<n>)` in its `CHANGELOG.md` entry, which `kiss-ssg upgrade` prints with the upgrade notes. `--status` reads the installed kiss-ssg's own `CHANGELOG.md` and says `shipped in <version>` or `not in the installed kiss-ssg (<version>)`, with no network needed; `--filed` does that for every `filed:` line in `planning/sessions/` and `AIKB/site.md`. The `kiss-memory` skills run both: `kiss-branch-close` turns each Feedback item about kiss into a draft for you to file or skip, and `kiss-branch-open` says which filed issues have shipped, so a workaround can come out.

Exit codes: 0 drafted or answered, 1 refused, 2 a usage error. A site whose kiss-ssg predates this command answers `unknown command`: upgrade first.

### Other methods

- `.registerPartials()` — re-registers every partial and layout from disk, unregistering any whose file has gone, and returns the registered names. Kiss runs it for you at start-up and on every watch rebuild; call it yourself if you add or remove partial files at runtime without `.watch()`. **The extension says what happens to the file**: under `folders.partials`, `.hbs` is a template, `.md` is compiled and then rendered as Markdown, `.html` is **compiled as a Handlebars template like any other** — "as-is" only in the sense that nothing renders its body first, so `{{ }}` inside it _is_ interpolated and the helpers run, and `.txt` is text — escaped and **not compiled**, so its markup is shown rather than rendered and `{{name}}` inside it is printed rather than interpolated. `folders.layouts` takes `.hbs` only, and `config.transforms` adds extensions ([Partial transforms](#partial-transforms)). The `.txt` rule is what makes a code sample work without hand-escaping:

```hbs
<!-- src/partials/snippet.txt holds:  <div class="card">{{title}}</div>  -->
<pre>{{> "snippet"}}</pre>
```

…renders that line verbatim, tags and braces included. Partial names are path-derived and extension-less, so `note.txt` and `note.hbs` give one name, and the build fails, naming both files.

**Every entry of `kiss.handlebars.partials` is a function** — a compiled template that also records which page invoked it, which is what scopes a watch-mode partial edit to the pages that used it. `handlebars-layouts` recompiles a string layout on every page render and never caches it, so compiling at registration is also what stops a layout being recompiled once per page. Code of yours that renders an entry by name must accept a function, and must pass its own `options.data` through: `const p = kiss.handlebars.partials[name]; typeof p === 'function' ? p(ctx, { data: options.data }) : kiss.handlebars.compile(p)(ctx, { data: options.data })`. That data frame is how the page is recorded as using the partial: a bare `p(ctx)` renders correctly, but under `.watch()` that page is not re-rendered when the partial changes (unless no page recorded it at all, when every page is).

- `.copyAssets(sourceDir, targetDir)` — compiles every `*.scss`/`*.sass` under `sourceDir` to a sibling `.css` and copies everything else straight through to `targetDir`. Runs automatically once, when the build starts (at the first call that does build work, or when the tick that made the instance ends; a `.close()` before either means it never runs), for `config.folders.assets` → `config.folders.build`; callable again for extra asset directories. A `sourceDir` that does not exist fails the build, named `<assets: …>` (until 2.16 the call did nothing and logged a copy); the `config.folders.assets` copy never does, because the constructor creates that folder. Calls run one after another in registration order, not concurrently. Every emitted file is recorded in the instance's asset manifest — that is what `{{asset}}` reads, and what `config.assets` renames (see the config table).
- `kiss.handlebars` — this instance's own Handlebars environment (`Handlebars.create()`, created per `Kiss`, so helpers and partials never leak between instances, and helpers registered on the global `handlebars` module are not seen); register custom helpers on it directly.
- `import { utils } from 'kiss-ssg'` — `toSlug`, `sanitizePath`, `toTitleCase`, `trimLines`, `trimPath`, `posixPath`, `globFiles(dir, pattern)`, `hashId`, `toURLKey`, `toAbsoluteUrl(siteUrl, path, { trailingSlash })`, `toCanonicalPath`, `servedPathFor(pageURL, { trailingSlash })`.
- `.viewStats()` — logs how many pages are queued and prepared, and with `verbose: true` writes a `debug.json` into the build folder listing every page as `{ view, buildTo, runCount, options }` — the page's options, its model included, without `config`, which carries your `fetch.headers` and is left out because this file is written whether or not you are in dev and so can be deployed. Chainable; handy from a `.generate()` callback to see what the build actually produced.
- `.getModelByID(id, data)` — pulls one entry out of the `[{ id, data }]` array `.generate()`/`.complete()` hand back, returning its `data` (or `{ error }` if no entry has that id). The id is the model's filename or URL.
- `.report()` — the last **settled** build as data, or `null` before the first `.complete()` has settled (a whole-site watch rebuild replaces it with its own, and anything else that changes the failure list without settling a build — a watch asset re-copy, a helpers reload — refreshes it in place, so `ok` is never behind the log: a stylesheet broken by an asset save is `ok: false` here as soon as that copy finishes. A refresh does not move `duration` or the build's other metadata, which still name the settle that produced it; a scoped page re-render changes no failures and so changes nothing here). `{ ok, mode, buildDir, duration, pages, failures, assets, sitemap, pipeline, llms, aikb, links, redirects, feed, robots, outputs, audit, packages, thirdParty, consent, cacheHeaders, images, ids }`: `ok` is "nothing failed"; `mode` is `'build'`, or `'check'` when the build was staged and thrown away (see **Checking a build**); `buildDir` is the folder you asked for, never the staging sibling a `'atomic'` build writes to; `duration` is ms from `new Kiss()` to the moment the build settled — frozen there, so a watch refresh of the verdict does not grow it with the time the session has been open; `pages` is `{ view, buildTo, ok, hash, id, canonical, markdown, skipped }` per queued page, in registration order (an inline template's `view` is elided to its first line; `hash` is the sha1 of the bytes that page wrote, or `null` when it wrote none — a page that failed, or one with `generate: false`; `id` is the page's identity, what `{{link}}` resolves, and is `null` for an inline template, a `generate: false` page and a default id two pages arrived at; `canonical` is the URL the page named as its canonical when it named one elsewhere, else `null`; `markdown` is the Markdown copy the page wrote beside itself, else `null`; `skipped` is `true` for a `generate: false` page, the one page that is `ok` with no `hash` on purpose); `failures` is `{ view, buildTo, message }` — the same list `err.failures` carries, with the `Error` reduced to its message so the whole thing survives `JSON.stringify`; `assets` is `{ source, target }` per emitted file (the path a template asks for, and the file that is actually there under `config.assets`); `sitemap` is the `sitemap.xml` this build wrote, or `null`; `pipeline` is `{ name, ok, duration }` per `config.assets.pipeline` step, in order, and `[]` when there are none; `llms` is the `llms.txt` this build wrote, or `null`; `aikb` is `null` unless the site has a knowledge base to report on (`config.folders.aikb` set, and a record already made — see **Checking a build**), and otherwise `{ folder, written, notes: { missing, dead, stale, dangling }, subjects }` — where that knowledge base lives, whether this build wrote it (`true` only for a passing `npx kiss-ssg aikb` run; every ordinary build reports `false`), the four note findings (paths, except `dangling`'s `<note path>: <token>`), and `{ kind, id, note, hash }` per subject of _this_ build, which is where the hash to stamp a note with comes from before a record has been made. The same object is on the rejection as `err.report`, so a failed build is readable as data without catching and re-deriving anything. `links`, `redirects` and `feed` are **new in this version**, appended in that order after `aikb`, and each is `null` until the build in question did that piece of work — which is not the same as "it did it and found nothing". `links` carries the broken-internal-link scan of this build's own output as `{ checked, hostServed, broken: [{ page, href }] }` (`null` on a dev build and under `config.links.check: false`); `redirects` carries what the build did about page `aliases` as `{ file, aliases, removed, collisions, moved, rules, json, formats, files }` — the host file it wrote (`null` under `format: 'none'`; note the report key is `formats`, the list that ran, where the _config_ key is `format`), how many alias paths went into it, **`rules`, the resolved `[{ from, to }]` list** so a deploy script can write any host's format from `kiss.report()` without parsing anything, the `redirects.json` IR, the format that ran, every file written, the pages the last record had that this build no longer has and no alias covers, the aliases a live page already answers, and `{ id, from, to }` per page the record and this build share an `id` with whose path changed and whose old path no alias covers; `feed` is the feed file this build wrote, like `sitemap` and `llms`; `robots` is `{ file, agents, disallowAll, sitemaps }` from `.robots()`, or `null` when it was never called — an object rather than a path because `disallowAll` is a fact that removes the site from search and a path cannot say it. `audit` comes after `outputs`: `{ checked, ignored, skipped, findings: [{ check, page, detail }] }` from the launch-readiness audit (see **Launch-readiness audit** under **Checking a build**), or `null` when none ran — a dev build, `audit: false`, and any build with a failure. Every path in the three is named against the build folder you asked for, never the staging sibling, and so is every audit `page`. `packages`, `thirdParty`, `consent`, `cacheHeaders` and `images` follow, each in its own section, and `ids` is the last key: `config.ids`, `'view'` or `'path'`, which the next build's `moved` reads back (§ .pages()). It is additive: `complete()` still resolves with the `data` array and still rejects with the `AggregateError`. A refresh returns a **new object**: a reference you kept is a snapshot of the moment you took it.

```js
kiss.scan().generate(function (data) {
  this.viewStats()
  console.log(this.getModelByID('index.json', data))
})
```

### Helpers

**Layouts come first, and they are not kiss's.** Every multi-page site is structured by three block
helpers that `handlebars-layouts` registers on the same environment — they are not in the list below
because kiss does not define them, which is exactly why they were previously impossible to find here.
A layout in `config.folders.layouts` declares the slots:

```hbs
<html><head><title>{{title}}</title>{{#block 'head'}}{{/block}}</head>
  <body>{{#block 'body'}}<p>fallback shown when a page fills nothing</p>{{/block}}</body></html>
```

and a page view fills them:

```hbs
{{#extend 'layout'}}
  {{#content 'body'}}<h1>{{title}}</h1>{{/content}}
  {{#content 'head' mode='append'}}<link
      rel='stylesheet'
      href='/{{asset "css/site.css"}}'
    />{{/content}}
{{/extend}}
```

`{{#block}}` defines a named slot and renders its own body when no page fills it; `{{#extend}}` names
the layout (the registered partial name, so `layouts/main.hbs` is `"main"`); `{{#content}}` fills one
slot. `mode` is `"replace"` (the default), `"append"` or `"prepend"` — append is how a page adds its
own stylesheet or JSON-LD to a shared `head` without discarding the layout's. Layouts and partials
share one namespace and are registered together (see `.registerPartials()` under **Other methods**), so a layout can `{{> "partial"}}`
like anything else, and editing one re-renders the pages that rendered it.

Kiss-ssg registers a few useful helpers by default including:

You can parse markdown like this:

```handlebars
<div>
  {{#markdown}}
    # Heading > this is markdown foo bar baz
  {{/markdown}}

  or

  {{markdown model.introduction}}
</div>
```

If you want to take a peek at whats properties you have available to to in a handlebars file you can use this helper:

```handlebars
{{{stringify this}}}
```

It prints the page's whole context, the config included (with each `fetch.headers` value shown as `'[redacted]'`, or as it is when `undefined`, `null` or empty), into the built page, so it is for a look while you develop, not something to leave in a template.

You can put a YouTube or Vimeo video, a Google map or an Instagram post on a page so that nothing loads from the provider until the visitor clicks, on any site, with or without a cookie banner:

```handlebars
{{embed 'youtube' id='VIDEO_ID' title='What the video shows'}}
```

The presets, the sizing and what changes under `config.consent` are in § Cookie consent, under Embeds.

You can compile Sass, either from a file or an inline block:

```handlebars
{{{sass 'src/assets/main.scss'}}}

{{#sass}}
  $color: red; body { color: $color; }
{{/sass}}
```

A relative file path is resolved against `process.cwd()` — not the assets folder or the current view — so pass a path relative to where you run the build, or pass an absolute path (used as given). `loadPaths` for `@use`/`@import` comes from `config.sass.includePaths`; output is `'expanded'` in `dev: true` and `'compressed'` otherwise.

`offset` turns a zero-based `@index` into a one-based number:

```handlebars
{{#each items}}
  {{offset @index}}:
  {{this}}
{{/each}}
```

`lookup` is Handlebars' own `lookup` helper with one addition: when the key is undefined it logs `lookup: 'moodleAccess' is undefined in handbooks/uob.hbs`, so a dynamic partial `{{> (lookup . 'key')}}` whose key is missing from your data tells you which key and which page — it still fails the build with `The partial undefined could not be found`, as before.

`isActive` **always renders its block**; the match is exposed as `{{active}}` inside it, so a nav item's label appears either way and only the class changes. There is no `{{else}}` branch — and the positional argument is the page context itself (`this`, or a bare `..` inside an `{{#each}}`), not a key called `page`. The block sees the surrounding context **plus** the hash you pass, the hash winning on a clash — so inside an `{{#each}}` the item's own keys are still in scope, and `active`, `href`, `folderMatch` and `pageURL` are always the helper's own:

```handlebars
<nav>
  {{#isActive this href=(link "about")}}<a
      class='{{active}}'
      href='{{href}}'
    >About</a>{{/isActive}}
  {{#each config.nav}}
    {{#isActive .. href=(link id)}}<a
        class='{{active}}'
        href='{{href}}'
      >{{label}}</a>{{/isActive}}
  {{/each}}
</nav>
```

Name the pages by id and let `link` turn each into the served path once: `isActive` compares that path with the page's own and hands it back as `{{href}}`, so the anchor goes inside the block and never carries a typed path (`config.nav` here is `[{ id: 'blog', label: 'Blog' }, …]`). A literal `href="/about"` is a guess about `extensionLess`, `path` and `slug`, and nothing checks it.

Hash options: `href` (the link's path), `active` (the class name rendered as `{{active}}` inside the block on a match — default `'active'`), `folderMatch` (default `false` — when `true`, also matches pages below `href`, so `href="/blog"` matches `/blog/post-1` too). `href` and the page's own URL are both reduced to the same key first (no leading/trailing slash, no extension, no trailing `index` segment), so the same `href="/about"` matches whether the page built to `about.html` or, with `extensionLess: true`, `about/index.html` — and `/about` and `/about/` are always equivalent. An empty `href` under `folderMatch` matches the home page only.

Beside `{{active}}`, the block has `{{@current}}`: `true` only when the page is `href` itself, whatever `folderMatch` says. That is what `aria-current="page"` names, while a section's nav item stays marked on every page inside it, so one call gives a link both. It is private data, like `@index`, so it never hides a `current` of your own. A missing `href` names no page, so it is never `@current` (or `active`), though `href=""` is the home page:

```handlebars
{{#each config.nav}}
  {{#isActive .. href=(link id) folderMatch=true}}<a
      href='{{href}}'
      {{#if active}}class='{{active}}'{{/if}}
      {{#if @current}}aria-current='page'{{/if}}
    >{{label}}</a>{{/isActive}}
{{/each}}
```

Two things about `isActive` are easy to get wrong, and both are quiet. A page's context is exactly `title`, `path`, `slug`, `generate`, `view`, `config`, `model` and `pageURL`, so `{{#isActive page …}}` hands the helper `undefined` and logs `isActive received no page context` once per call, on every page; omitting the positional argument altogether is not an error, since Handlebars passes its own options object and the helper finds the block by shape. And because the block always renders, a literal `class="active"` written inside it prints on every page in the site: read the match from `{{active}}`, and put anything that should appear either way around it. An omitted or absent `href` names no page: it is not thrown on, and nothing is marked, neither `{{active}}` nor `{{@current}}` (`href=""` is the home page). A non-block usage, or a page context with no `pageURL`, logs a warning and renders the block as not-active rather than throwing.
`canonical` is the current page's absolute URL, for a `<link rel="canonical">` — `siteUrl` joined to the page's own URL:

```handlebars
<link rel='canonical' href='{{canonical}}' />
```

It takes no arguments (`{{canonical this}}` — the shape a hand-rolled helper usually had — works too). It is built by the same code that writes `sitemap.xml`, so a page's canonical link and its `<loc>` are always the same string. A page whose real home is elsewhere sets `canonical: 'https://…'` in its options (or its controller does), and the helper renders that URL verbatim — see [Sitemap](#sitemap) for what else that page option does. A page built to a file is the bare URL (`courses/bronze.html` → `https://example.com/courses/bronze`); **a page built to a directory index keeps a trailing slash** (`courses/index.html` → `https://example.com/courses/`), because that is the URL Netlify actually serves — it answers the bare `/courses` with a 301, and a canonical must be the URL that returns 200. That is host policy rather than a universal, and `links: { trailingSlash: false }` says the other convention — see [Host URL policy](#host-url-policy). The home page is `siteUrl` with one trailing slash. A `siteUrl` with a trailing slash is fine — you never get a double slash.

With `extensionLess: true` every page but the home page builds to `<path>/<slug>/index.html`, so every page but the home page is a directory index and its canonical ends in `/` too (`https://example.com/courses/bronze/`). That is deliberate, and it is the same rule: it is the URL the host serves without a redirect.

`absUrl` does the same join for any path of your own, which is what an Open Graph image or an RSS link needs:

```handlebars
<meta property='og:image' content='{{absUrl "/img/card.png"}}' />
<meta property='og:url' content='{{absUrl}}' />
```

`/about` and `about` both give `https://example.com/about`, and a trailing slash you write is kept rather than trimmed — `{{absUrl '/courses/'}}` → `https://example.com/courses/`, as does `{{absUrl '/courses/index.html'}}`. A file extension is kept (`{{absUrl 'css/site.css'}}` → `https://example.com/css/site.css`), a URL that already has a scheme is passed through untouched, and calling it with no path gives you `canonical`.

Both need `siteUrl` on the Kiss config. Without one they render nothing and log a warning (one per page) rather than failing the build.

`asset` gives you the URL of a file the build actually contains, under whatever cache-busting policy `config.assets` sets:

```handlebars
<link rel='stylesheet' href='/{{asset "css/site.css"}}' />
```

It renders `css/site.css`, `css/site.a1b2c3d4.css` or `css/site.css?v=1.4.5` depending on the config — see **Cache-busting asset URLs** above. There is no leading slash, so the template chooses the base: `/{{asset …}}`, `{{root}}{{asset …}}`, or `{{absUrl (asset …)}}` for an absolute URL. A path that is not in the build **fails the build** — the same shape as `{{link}}` on an id no page claims. In **dev** it warns once per page per path and renders the path exactly as written, since the file you are about to add legitimately is not there yet.

**What `asset` does not touch:** anything carrying a scheme (`https://…`, and also `data:` and `mailto:`, which have no `//`) or a protocol-relative `//cdn/x.css` is passed through unchanged — none of them names a file this build wrote. **A `?query` or `#fragment` is split off before the lookup and put back after it**, so `img/logo.svg#symbol` resolves the sprite file and keeps the fragment, and `css/site.css?v=2` keeps your query (and suppresses `assets.version`'s, since your query is the explicit one). The path under the suffix still has to be in the build, and the failure message names both the reference the template wrote and the path it looked up underneath it — `asset: '/img/logo.svg#a' is not in the build (asked by index.hbs) — no .copyAssets() emitted 'img/logo.svg'`; where the two are the same string it says `emitted it`. A space in a filename is fine end to end (manifest, helper and the broken-link scan), and a non-string path logs a warning and renders nothing.
`env` renders one branch or the other depending on whether you're in dev mode:

```handlebars
{{#env is='dev'}}
  <script src='http://localhost:35729/livereload.js'></script>
{{else}}
  <!-- production only -->
{{/env}}
```

`is` must be a string containing `"dev"` or `"prod"` (case-insensitive) — checked against the Kiss instance's `dev` config option.

A missing or non-string `is` logs an error and renders neither branch. `markdown` given `undefined` logs a warning and renders nothing; a `null`, plain object or array also renders nothing, with a warning, rather than throwing.
`scormBridge` inlines the SCORM 1.2 bridge, one `<script>`, for a page in a learning package (see **Learning packages** above). Put it in `<head>`:

```handlebars
{{scormBridge}}
{{! the page calls kissScorm.status('completed') itself }}
{{scormBridge complete='seen'}}
{{! complete when the page is seen: only for a page that keeps no place }}
```

In an LMS it starts the session and gives the page `window.kissScorm`; anywhere else it does nothing. `complete` is `"manual"` unless given; anything other than `"manual"` or `"seen"` logs an error and renders nothing. Handlebars expands `{{…}}` everywhere in a view, a JavaScript comment included: a comment that names the helper in braces gets a second copy of the bridge, whose `</script>` cuts the page's own script in two. Name it in words there ("the scormBridge helper"), or use a Handlebars comment (`{{!-- … --}}`).

Kiss exposes the handlebars object so you can register your own helpers, e.g.

```js
kiss.handlebars.registerHelper('stringify', function (obj) {
  return JSON.stringify(obj, null, 3)
})
```

A site's own helpers belong in `helpers/` (see **The tiers, in full** above): `helpers/index.js` exports `registerHelpers(kiss)`, and kiss calls it with the instance, so the registrar has `kiss.handlebars` (and `kiss.handlebars.SafeString`) and `kiss.config`. Read config **at render time**, not at registration, from the page context the helper is rendered in, `options.data.root.config`: that is the page's own copy, including any per-page `config` override, and it is never stale under `.watch()`.

**JSON-LD** is the usual first such helper, because it states the facts the visible page states (a phone number, an address) for a machine. Keep the facts in one config key, build the object in a pure function, and escape `<` so a value containing `</script>` cannot end the script element early:

```js
// helpers/json-ld.js
export function localBusiness(business, siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Bakery',
    name: business.name,
    telephone: business.telephone,
    url: siteUrl,
  }
}

export function registerJsonLdHelpers(kiss) {
  kiss.handlebars.registerHelper('jsonLd', function (options) {
    const { config } = options.data.root
    const json = JSON.stringify(
      localBusiness(config.business, config.siteUrl),
    ).replace(/</g, '\\u003c')
    return new kiss.handlebars.SafeString(
      `<script type="application/ld+json">${json}</script>`,
    )
  })
}
```

`{{jsonLd}}` in the layout's `head` then renders it, and a page adds its own block with `{{#content "head" mode="append"}}`.

**Link to a page by its identity**, so a template never guesses a URL:

```handlebars
<a href='{{link "about"}}'>About</a>
<a href='{{link "blog/post" slug=post.slug}}'>{{post.title}}</a>
<meta property='og:url' content='{{link "about" absolute=true}}' />
```

`{{link "about"}}` renders `/about.html`, or `/about/` on an `extensionLess` site — the path the host actually serves (`/`, `/courses/`, `/journal/the-cascara-experiment/`, `/data/index.json`). Every page has an `id` (see `.page()` above). It is **root-relative**: for a site served from a path prefix, or a link that has to be absolute, `absolute=true` gives `https://example.com/about.html`; for the pretty form the sitemap and `{{canonical}}` emit, `canonical=true` gives `/about` (add `absolute=true` for `https://example.com/about`). A site whose host serves the pretty form on every page sets `links: { canonical: true }` once instead of writing `canonical=true` at every call site; the per-call hash still wins either way, `canonical=false` included, and `canonical` and `absolute` compose — with both, the link is the absolute URL of the pretty path. **It fails the build** — as `{{asset}}` now does, on a path no copy emitted: an id no page claims, an id two pages' defaults both arrived at, or a page with `generate: false` (which claims no id) fails the page that linked it, naming the id and the view that asked — a link is a promise, and unlike a hand-written path it is checkable at render. Under `dev: true` it warns and renders `#` instead, so the live preview shows you both the page and the mistake.

**On a page in a learning package, `{{link}}` is relative to the page**, and names the file: `{{link "l1/tab-2"}}` from `course/l1/tab-1.html` renders `tab-2.html`, and a link to an extension-less page renders `../tab-2/index.html`, never `/course/l1/tab-2/`. An LMS serves a package's files as they are, from wherever it unpacks them, so neither a root-relative path nor a folder would reach the page there; the relative file works there and on the web alike. `canonical` and `links.trailingSlash` do not apply to it. `relative=false` on the call gives the served path back, `relative=true` asks for the relative form on any page, and `absolute=true` is always absolute. With `packages: false`, a page's `package` option no longer changes its links.

## Development file changes

The development watcher handles asset additions, edits, renames and deletions, removing only outputs tracked for those copies. It watches configured content folders outside `src` too, excludes build output, and applies intentionally empty saves after a short grace period. Asset updates and page rebuilds share a serial queue. Pages re-render when emitted CSS/JS URLs change under hashing, including directory deletions; image/font edits keep the fast path. One changed Sass output swaps its stylesheet, while multiple affected outputs reload the page. Writers register output ownership after successful writes: collisions warn, and generated pages and auxiliary outputs take precedence over later asset copies and cleanup. Changes to the build script or cached imported modules still require the documented restart.

## Migrating from v1

- **Node ≥22.23.4 first** (`package.json` `engines.node`) — check this before anything else here: v2 will not install or run below it. If your project pins a dev Node version the way this repo's own `.nvmrc` does, bump yours before touching any code.
- v2 is ESM-only (`import Kiss from 'kiss-ssg'`). `require()` still works, and returns the class: the named exports are statics on it (`Kiss.utils`).
- `folders.root` and `folders.static` are gone — no module in v1 ever read them, so a config still passing them gets nothing rather than a quiet no-op. Delete the keys; with `// @ts-check` on your build script they are now a typing error too. The six folders v2 derives from `folders.src` / `folders.build` unless you override them (`pages`, `assets`, `layouts`, `partials`, `models`, `controllers`) are listed under "Usage" above.
- The `.generate()` callback now fires **after** the files are written (v1 fired it before). Use `await kiss.complete()` to await the whole build. Failures don't surface through `.generate()`, though: v1 logged a page's render/write failure and resolved anyway, while v2's `.complete()` **rejects** with an `AggregateError` (`err.failures` = `[{ view, buildTo, error }]`). The v1 callback-style idiom — `kiss.generate(function () { this.complete(function () { ... }) })` — now leaves that rejection unhandled the first time a page fails. Replace the callbacks with a bare await, which is all a script needs under the commands: `kiss-ssg build` prints the failures and exits 1, and `kiss-ssg dev` prints them and keeps serving:

  ```js
  kiss.scan().generate()

  await kiss.complete()
  ```

  A script still run as a plain `node router.js` can add a `.catch`, so a failed build prints one line per page instead of Node's stack:

  ```js
  kiss
    .scan()
    .generate()
    .complete()
    .catch((err) => {
      for (const f of err.failures) {
        console.error(`${f.view} | ${f.buildTo} | ${f.error.message}`)
      }
      process.exitCode = 1
    })
  ```

  A failed build never runs `.complete()`'s own callback, so anything you did there — writing a sitemap, generating an index, kicking off a deploy — has to run again in the `catch`. And a chain that ends at `.generate()` with no `.complete()` never sees any of this: from 2.18 it exits 1 with `built without complete()` and settles nothing, so every script must `await kiss.complete()`.

- Each `Kiss` instance has its own Handlebars environment. Register custom helpers on `kiss.handlebars` (as the docs always said), not on the global `handlebars` module. Partials live there too: a helper that reads `require('handlebars').partials` finds nothing in v2 — read `kiss.handlebars.partials`, or drop the helper and use Handlebars' native dynamic partial, `{{> (lookup this "partialName")}}`. Every entry of `kiss.handlebars.partials` is a function — a compiled template that also records which page invoked it — so a helper that renders one by name must accept a function, and must pass its own `options.data` through: `const p = kiss.handlebars.partials[name]; typeof p === 'function' ? p(ctx, { data: options.data }) : kiss.handlebars.compile(p)(ctx, { data: options.data })` (it was a string only until the partial's first render anyway). That data frame is how the page is recorded as using the partial: a bare `p(ctx)` renders correctly, but under `watch()` that page is not re-rendered when the partial changes (unless no page recorded it at all, when every page is).
- `utils` moved from `kiss-ssg/libs/utils.js` to a named export: `import { utils } from 'kiss-ssg'`. The package's `exports` map has one entry, so any deep path into it (`kiss-ssg/lib/…`, `kiss-ssg/libs/…`) now fails with `ERR_PACKAGE_PATH_NOT_EXPORTED` rather than half-working — everything public is reachable from `'kiss-ssg'` itself.
- Controller files may use `export default` (legacy `module.exports` still works).
- Duplicate output paths — including `.pages()` fan-out where a controller yields the same slug twice — are no longer written twice: the second page is not built, and the collision fails the build (`complete()` rejects, naming the path as `Page already processed: <path>`) — v1 built whichever page came last. If a site relied on that v1 skip to give one source priority over another — registering a low-priority fan-out last, so the engine silently dropped whatever slug a higher-priority source had already claimed — dedupe the slugs yourself before registering instead:

  ```js
  const claimed = new Set(catalogItems.map((c) => c.slug))
  const rdItems = allRdItems.filter((r) => !claimed.has(r.slug))
  kiss.pages({ view: 'rd.hbs', model: rdItems /* ... */ })
  ```

- New: `kiss.close()` stops the dev server and file watcher.
- **Upgrading from a v2 _prerelease_ rather than v1: `markdown.breaks` flipped.** It was hard-coded `true` in `2.0.0-alpha.5` and has been `false` since `2.0.0-beta.1`, where the option set became the configurable `DEFAULT_MARKDOWN` block; `2.0.0`, `2.1.0` and `2.2.x` all match beta.1. A project pinned to an alpha may carry a workaround for the old default — `kiss.remarkable.set({ breaks: false })` followed by `kiss.registerPartials()`, often with a comment asserting that v2 defaults to `breaks: true`. That comment was correct when written and has been wrong since beta.1: delete both calls, and set `markdown: { breaks: true }` in config if you actually want the old behaviour. The `registerPartials()` half is why the pair survives upgrades unnoticed: it did not look redundant, because until 2.16 `.md` partials were rendered to HTML at registration. Since 2.17 `kiss.remarkable` does not exist, so the pair throws a `TypeError` at start-up instead of surviving.
- **Unchanged in v2**, so there is nothing to migrate even though it looks load-bearing: the per-page `generate: false` option (default `true`, see `.page()`'s options above) still skips building one page; `callback.call(this, ...)` still binds the `Kiss` instance inside `.generate()`/`.complete()`/`.sitemap()` callbacks; the per-page `ext` option; `copyAssets(sourceDir, targetDir)` to a second directory; `.viewStats()`/`.getModelByID()`. Anything under `this._stack` was internal and unversioned, and from 2.19 the instance has no `_` members at all: `this._stack` is `undefined`, so code reading `_stack[].buildTo`/`_stack[].page.options` for a hand-rolled sitemap no longer works. `.sitemap()` is the supported way to enumerate registered pages, and once a build has settled, `kiss.report().pages` lists each one with its `view`, `buildTo`, `id` and `canonical` (not its options).
