// The decision core behind `bin/kiss-ssg.js`: what the argv asked for, what the
// reports file says, and what to exit with. Pure — the bin around it spawns the
// site's own build script, writes the temp file and prints. Keeping the three
// answers here is what makes them testable without a child process.

import fs from 'node:fs'
import path from 'node:path'

// The other half of the protocol the bin starts: it sets `KISS_CHECK` (and,
// for `kiss-ssg aikb`, `KISS_AIKB`) on the site's script, and the engine reads
// them back with these two — the only place it reads process state.
//
// Anything but these three counts as "on". `=== '1'` would let `KISS_CHECK=true`
// fall silently through to a real build over published output, which is the one
// outcome check mode exists to prevent — so the ambiguity is resolved towards
// the harmless answer.
export const CHECK_MODE_OFF = new Set(['', '0', 'false'])

/**
 * Whether this build runs under `kiss-ssg check`. Read once, in the `Kiss`
 * constructor: `resolveConfig` stays pure, so check mode is applied over the
 * resolved config there instead.
 *
 * @param {Record<string, string|undefined>} [env]
 * @returns {boolean}
 */
export function checkModeRequested(env = process.env) {
  return !CHECK_MODE_OFF.has(String(env.KISS_CHECK ?? '').toLowerCase())
}

/**
 * Whether this build was asked to *record* the site's knowledge base, read by
 * the same rule as check mode so the two env vars behave alike. `kiss-ssg aikb`
 * is what sets it: recording is a ceremony a person performs at the end of a
 * piece of work, never something an ordinary build does behind their back —
 * otherwise every run moves the baseline the next diff is measured against.
 *
 * @param {Record<string, string|undefined>} [env]
 * @returns {boolean}
 */
export function aikbRecordRequested(env = process.env) {
  return !CHECK_MODE_OFF.has(String(env.KISS_AIKB ?? '').toLowerCase())
}

export const HELP = `kiss-ssg <command> [args…]

  init             set this folder up for a coding agent and, if it has no
                   site yet, drop a starter one (kiss-ssg init --help)
  build [script]   run the site's own build script (router.js when none is
                   named) and exit with its verdict: one line per Kiss instance
                   on stderr, then each failed page by name (why it failed is
                   in the build's log above), 1 if any build failed, the
                   script exited non-zero, or it settled nothing. Everything
                   after the script is the script's own: kiss-ssg build
                   router.js production
  dev [script]     build, serve and watch: the command keeps the dev server up
                   and restarts the script when it is edited. Ctrl-C stops it
                   and everything it started.
  check [script]   run the site's own build script with the build staged and
                   then discarded, and print one JSON report per Kiss instance
                   it created. Nothing published is touched: the build folder is
                   neither emptied nor written. Before the build it says on
                   stderr which kiss-ssg the site resolves, and names a
                   node_modules/kiss-ssg that is a link to a working tree
                   rather than the registry package.
  aikb [script]    record the site's knowledge base from a passing build. The
                   same staged, discarded run as check — it publishes nothing —
                   but it rewrites config.folders.aikb: the site map, and the
                   report snapshot the diff measures against. It refuses to
                   record a failed build.
  session          find a branch's session log in planning/sessions/, read a
                   key from it, or list the logs (kiss-ssg session --help)
  base             the branch a piece of work merges into, and the ref to diff
                   against or start from (kiss-ssg base --help)
  issue            draft an issue for kiss-ssg and print the gh command that
                   files it (it never posts), or ask whether the installed
                   kiss-ssg ships a filed one (kiss-ssg issue --help)
  upgrade          install this kiss-ssg into the site, check it landed, and
                   print the upgrade notes since the site's version. Run it as
                   npx kiss-ssg@latest upgrade (kiss-ssg upgrade --help)
  speed <folder>   measure a built folder's pages, or a URL, with Lighthouse
                   (an optional peer: npm install -D lighthouse): the median
                   score, LCP, CLS, TBT, FCP, Speed Index, bytes and requests,
                   and a before/after against an earlier run
                   (kiss-ssg speed --help)
  css <folder>     audit how a built folder partitions its CSS, with no
                   browser (kiss-ssg css --help)
  images [script]  encode the image variants {{image}} asks for into the
                   committed encode cache, prune what no page asks for, and
                   list the originals carrying GPS or wider than the recipe
                   (--write rewrites them) (kiss-ssg images --help)
  --version        the installed kiss-ssg's version

Options, for check and aikb:

  --summary          one line per site instead of the JSON
  --subjects         one line per knowledge-base subject instead of the JSON:
                     <hash> <kind> <id> <note>, the hash to stamp a note with
  --against <file>   diff this build against an earlier report, and say which
                     pages were added, removed or changed
  --help             this text

The script is the first word that does not start with -, or the word after a
bare --; with none it is router.js. Everything after the script is passed through
to it, so a site that takes its own arguments is checked the way it is run —
--summary excepted, which is read wherever it appears. A site that needs that
word itself takes it after a bare --: kiss-ssg check menu.js -- --summary
build and dev keep no word after the script: it all goes to the script, and their
only option is --help.

--against takes a file this or another build wrote: a KISS_REPORT JSON Lines
file, the JSON array check itself prints, the { reports, diff } object it
prints once it diffs, or a single report object. Pages are
matched by output path and compared by the hash of the bytes they wrote, per
build folder. In --summary the diff prints under each site's line (+ added,
- removed, ~ changed, = N unchanged); otherwise stdout becomes
{ "reports": [...], "diff": [...] } instead of the bare array. It never changes
the exit code — a diff is a description of the build, not a verdict on it.

check diffs without being asked: a site that has recorded its knowledge base is
compared against <folders.aikb>/last-build.json unless --against names another
file. aikb has just overwritten that file, so it diffs only when --against is
given explicitly.

Exits 1 if any site failed to build, if the script itself exited non-zero, or if
it never settled a build (a script with no awaited complete() reports nothing).`

// The script when a command is given none: `router.js` in the cwd.
export const DEFAULT_SCRIPT = 'router.js'

const OPTIONS = { '--summary': 'summary', '--subjects': 'subjects' }
// Options that take the next word. Kept apart from the boolean ones so the
// parse loop cannot mistake a filename for a flag, or a flag for a filename.
const VALUE_OPTIONS = { '--against': 'against' }

/**
 * @typedef {Object} CheckArgs
 * @property {'check'|'aikb'|'build'|'dev'|'help'} command
 * @property {string|null} script the site's build script; `router.js` when none was named
 * @property {string[]} args everything after it, passed through to the script
 * @property {boolean} summary print `formatReport` lines instead of JSON
 * @property {boolean} subjects print `subjectLines` instead of JSON
 * @property {string|null} against an earlier report to diff this build against
 * @property {string|null} error a usage error: print it with the help and exit 1
 */

/**
 * Node's PACKAGE_SELF_RESOLVE, for the name `kiss-ssg`: the nearest
 * package.json above `from` decides, and it counts only if it is named
 * `kiss-ssg` and has an `exports` field. Node tries this before any
 * node_modules, which is how this repo's own examples import the package.
 *
 * @param {string} from an absolute folder
 * @returns {{ dir: string, version: string }|null}
 */
function selfReference(from) {
  let dir = from
  for (;;) {
    let raw = null
    try {
      raw = fs.readFileSync(path.join(dir, 'package.json'), 'utf8')
    } catch {
      /* no manifest here — one level up */
    }
    if (raw !== null) {
      try {
        const pkg = JSON.parse(raw)
        return pkg.name === 'kiss-ssg' && pkg.exports != null
          ? { dir, version: pkg.version ?? 'unknown' }
          : null
      } catch {
        return null
      }
    }
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/**
 * Which kiss-ssg the site's script will import: the nearest
 * `node_modules/kiss-ssg` walking up from `from` — the script's own folder,
 * which is where Node resolves its imports from, not the caller's cwd (Codex,
 * on review: `check sites/one/build.js` would otherwise report the caller's
 * copy). Paths in the answer are relative to `cwd`, the folder the person is
 * standing in.
 * Says whether that folder is a link — the upgrade hazard the 2.5.0 fleet run
 * hit on six of six sites: after `file:../../kiss-ssg` is edited to `^2.5.0`,
 * a plain `npm install` keeps the link because the lockfile's entry already
 * satisfies the range, so the site reports a registry version while building
 * against a working tree. `check` is the one command every upgrade runs.
 *
 * @param {{ cwd: string, from?: string }} where `from` defaults to `cwd`
 * A script inside a package named `kiss-ssg` that has `exports` resolves that
 * package itself, first: `self` is true, `dir` is the package's folder and
 * `linked` is false.
 *
 * @returns {{ version: string, dir: string, linked: boolean, target: string|null, self: boolean }|null}
 * `null` when neither a self-reference nor a `node_modules/kiss-ssg` exists above `from`
 */
export function describeEngine({ cwd, from = cwd }) {
  const self = selfReference(path.resolve(from))
  if (self)
    return {
      version: self.version,
      dir: path.relative(cwd, self.dir).replace(/\\/g, '/') || '.',
      linked: false,
      target: null,
      self: true,
    }
  let dir = path.resolve(from)
  for (;;) {
    const candidate = path.join(dir, 'node_modules', 'kiss-ssg')
    let stat = null
    try {
      stat = fs.lstatSync(candidate)
    } catch {
      /* not here — one level up */
    }
    if (stat) {
      let version = 'unknown'
      try {
        version = JSON.parse(
          fs.readFileSync(path.join(candidate, 'package.json'), 'utf8'),
        ).version
      } catch {
        /* a folder with no readable manifest still counts as found */
      }
      // A junction on Windows is a symbolic link to `lstat`, which is what
      // `npm install` makes of a `file:` dependency there.
      const linked = stat.isSymbolicLink()
      return {
        version,
        dir: path.relative(cwd, candidate).replace(/\\/g, '/'),
        linked,
        target: linked ? fs.realpathSync(candidate).replace(/\\/g, '/') : null,
        self: false,
      }
    }
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

/**
 * Whether the engine a site resolves is a link to a working tree rather than
 * a registry package. A link says where the files are, not where they came
 * from: pnpm's node_modules/kiss-ssg is a link into node_modules/.pnpm/…, and
 * that IS the registry package (Codex, on the close's review). Only a target
 * outside any node_modules — a working tree — counts. `check` warns on it and
 * `upgrade` replaces it.
 *
 * @param {ReturnType<typeof describeEngine>} engine
 * @returns {boolean}
 */
export function isWorkingTreeLink(engine) {
  return Boolean(
    engine?.linked && !/\/node_modules\//.test(engine.target ?? ''),
  )
}

/**
 * The line the bin prints on stderr before the build, in both output modes,
 * from `describeEngine`.
 *
 * @param {ReturnType<typeof describeEngine>} engine
 * @returns {string}
 */
export function engineLine(engine) {
  if (!engine)
    return 'kiss-ssg: no node_modules/kiss-ssg found from here — the script resolves the package some other way'
  const from = `kiss-ssg ${engine.version} from ${engine.dir}`
  if (engine.self) return `${from} (this package itself)`
  if (!engine.linked) return from
  return isWorkingTreeLink(engine)
    ? `${from} — a link to ${engine.target}, not the registry package`
    : `${from} — a link into ${engine.target}`
}

/**
 * One line per subject that wants a note, across the reports: `<hash> <kind>
 * <id> <note>`, the hash a note is stamped with (`subject-hash:`). From the
 * check's reports, never the map on disk: that holds the last record's
 * hashes, and a subject this work changed has a new one.
 *
 * @param {import('./build-report.js').BuildReport[]} reports
 * @returns {string}
 */
export function subjectLines(reports) {
  return reports
    .flatMap((report) => report.aikb?.subjects ?? [])
    .map((s) => `${s.hash} ${s.kind} ${s.id} ${s.note}`)
    .join('\n')
}

/**
 * @param {string[]} [argv] `process.argv.slice(2)`
 * @returns {CheckArgs}
 */
export function parseArgs(argv = []) {
  // Annotated, or `command: 'help'` infers `string` and every return below
  // fails against the `'check'|'aikb'|'help'` union the typedef promises.
  /** @type {CheckArgs} */
  const parsed = {
    command: 'help',
    script: null,
    args: [],
    summary: false,
    subjects: false,
    against: null,
    error: null,
  }
  const [command, ...rest] = argv
  if (command === undefined) {
    parsed.error = 'nothing to do'
    return parsed
  }
  if (command === '--help' || command === '-h' || command === 'help')
    return parsed
  // Four commands, one parse: `aikb` runs the identical staged build and
  // takes the identical options, and differs only in the one env var the bin
  // adds and in what it says afterwards. `build` and `dev` run the script for
  // real and take no option of their own but `--help` (spec § 4.4).
  if (
    command !== 'check' &&
    command !== 'aikb' &&
    command !== 'build' &&
    command !== 'dev'
  ) {
    parsed.error = `unknown command: ${command}`
    return parsed
  }

  parsed.command = command
  const building = command === 'build' || command === 'dev'
  let at = 0
  // Before the script, an unrecognised flag is a usage error rather than
  // something to pass on: there is no script yet for it to belong to.
  for (; at < rest.length; at++) {
    if (!rest[at].startsWith('-')) break
    if (rest[at] === '--') break
    // Every one of the four takes `--help` before its script: the help text
    // lists it for all of them. `check --help` and `aikb --help` were refused
    // as unknown options until 2026-12-05 (a clean room found it).
    if (rest[at] === '--help' || rest[at] === '-h') {
      parsed.command = 'help'
      return parsed
    }
    const option = building ? undefined : OPTIONS[rest[at]]
    if (option) {
      parsed[option] = true
      continue
    }
    const valued = building ? undefined : VALUE_OPTIONS[rest[at]]
    if (valued) {
      // `--` is the end of our options, never a filename — a bare `--against`
      // at the end of the line is a typo, and reading the script as the file
      // would check the site against its own build script.
      const value = rest[at + 1]
      if (value === undefined || value === '--') {
        parsed.error = `${rest[at]} needs a report file: kiss-ssg ${command} ${rest[at]} <file> <script>`
        return parsed
      }
      parsed[valued] = value
      at++
      continue
    }
    parsed.error = building
      ? `unknown option: ${rest[at]} — a word starting with - before the script is the command's own. To pass it to the script, name the script first: kiss-ssg ${command} ${DEFAULT_SCRIPT} ${rest[at]}`
      : `unknown option: ${rest[at]}`
    return parsed
  }
  if (rest[at] === '--') at++
  // The first positional word is always the script; with none, `router.js`,
  // the name the starter and `llms.txt` tell an agent to use.
  parsed.script = rest[at] ?? DEFAULT_SCRIPT
  const passed = rest.slice(at + 1)
  // `build` keeps no word after the script: it is all the script's own.
  if (building) {
    parsed.args = passed
    return parsed
  }
  // Everything after the script belongs to the script — except `--summary`,
  // which reads as a request about the report wherever it is written, and is
  // the one word `--` exists to hand through (`check site.js -- --summary`).
  const separator = passed.indexOf('--')
  const ours = separator === -1 ? passed : passed.slice(0, separator)
  if (ours.includes('--summary')) parsed.summary = true
  parsed.args = [
    ...ours.filter((arg) => arg !== '--summary'),
    ...(separator === -1 ? [] : passed.slice(separator + 1)),
  ]
  return parsed
}

/**
 * Reads the JSON Lines file `KISS_REPORT` collects — one line per `Kiss`
 * instance that settled a build. Blank lines (a trailing newline, above all)
 * are skipped; a malformed one throws, because a report nobody can read is a
 * finding rather than an absence.
 *
 * @param {string} [text]
 * @returns {import('./build-report.js').BuildReport[]}
 */
export function readReports(text = '') {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

/**
 * Reads whatever file `--against` was given. Four shapes reach this, and all
 * four are a report file somebody kept: the JSON Lines `KISS_REPORT` appends
 * to, the JSON array `check` itself prints, the `{ reports, diff }` object it
 * prints instead whenever it diffs (which is every run once a site has
 * recorded its knowledge base), and a single report object (what a site that
 * keeps its last build in one file has). Sniffing beats asking the caller which
 * one they have — the extension is `.json` for three of the four, and being
 * wrong about it is a usage error over something the bytes already say.
 *
 * The `{ reports, diff }` shape was once read as a single report with no
 * pages, so feeding one check's output into the next diffed every page as
 * added — found upgrading a real site from 2.6.0 to 2.6.2.
 *
 * JSON Lines is the fallback rather than the first guess because a one-line
 * file holding a single report is valid JSON too: `JSON.parse` answers that
 * case correctly, and only a multi-line file it cannot parse is JSON Lines.
 * A file that is neither still throws, from `readReports`, naming the line.
 *
 * @param {string} [text]
 * @returns {import('./build-report.js').BuildReport[]}
 */
export function readReportsFile(text = '') {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    return readReports(text)
  }
  if (Array.isArray(parsed)) return parsed
  if (parsed && Array.isArray(parsed.reports)) return parsed.reports
  return parsed && typeof parsed === 'object' ? [parsed] : []
}

/**
 * The report file `check` diffs against when nobody named one: the knowledge
 * base's own snapshot of the last recorded build. Pure — the bin decides
 * whether the path exists, because a site that has never recorded one is the
 * ordinary case and a missing file there is not an error.
 *
 * The first report that names a folder wins. A script that builds several sites
 * writes one report each, but they share a working tree and therefore a
 * knowledge base: `diffReports` already pairs the file's contents with this
 * run's reports by `buildDir`, so one baseline covers all of them.
 *
 * @param {import('./build-report.js').BuildReport[]} [reports]
 * @returns {string|null} the path, or `null` when no site recorded a folder
 */
export function defaultBaseline(reports = []) {
  for (const report of reports ?? []) {
    const folder = report?.aikb?.folder
    if (folder) return `${folder}/last-build.json`
  }
  return null
}

/**
 * What `kiss-ssg aikb` says about one site under `--summary`, printed under
 * that site's `formatReport` line. A record either happened or it did not, and
 * a run that wrote nothing has to say why — silence after a command whose whole
 * job is to write a folder reads as success.
 *
 * @param {import('./build-report.js').BuildReport} report
 * @returns {string}
 */
export function recordedLine(report) {
  if (report?.aikb?.written) return `  recorded ${report.aikb.folder}`
  // Order matters: a failed build is the reason worth naming, whether or not
  // the site even has a folder configured.
  if (!report?.ok) return '  not recorded — build failed'
  if (!report?.aikb) return '  not recorded — folders.aikb is null'
  return '  not recorded'
}

/**
 * One build folder's worth of difference between two reports.
 *
 * @typedef {Object} CheckDiff
 * @property {string} buildDir the folder both sides were built for
 * @property {string[]} added output paths only the new build wrote
 * @property {string[]} removed output paths only the old build wrote
 * @property {string[]} changed output paths whose bytes differ
 * @property {number} unchanged how many pages wrote byte-identical output
 * @property {CheckDiffAsset[]} assets emitted assets that changed filename
 * @property {CheckDiffPackages} [packages] the learning packages, present only
 * when this build wrote them: a build with packaging off, or one that failed
 * and wrote none, says nothing about them, rather than calling every package
 * removed
 * @property {CheckDiffConsent} [consent] the consent manager's version and
 * banner text, present only when either changed
 */

/**
 * What changed in what a visitor is asked. A new banner hash is words the
 * consent record does not hold until `kiss-ssg aikb` records them; a new
 * version asks every visitor again.
 *
 * @typedef {Object} CheckDiffConsent
 * @property {{ from: string|null, to: string|null }|null} version
 * @property {{ added: string[], removed: string[] }} banners
 */

/**
 * The learning packages of a site against the baseline's, by zip file and the
 * hash of its bytes, so a course knows which packages to upload again.
 *
 * @typedef {Object} CheckDiffPackages
 * @property {string[]} added zips only the new build wrote
 * @property {string[]} removed zips only the baseline wrote
 * @property {string[]} changed zips whose bytes differ
 * @property {number} unchanged how many zips are byte-identical
 */

/**
 * One asset whose emitted file changed name between the two builds. Under
 * `assets.hash` the filename *is* the content hash, so this is the row that
 * explains a page diff nothing in the page sources accounts for.
 *
 * @typedef {Object} CheckDiffAsset
 * @property {string} source the path a template asks for (`css/site.css`)
 * @property {string} from the file it resolved to in the baseline
 * @property {string} to the file it resolves to now
 */

function hashesByPath(report) {
  return identitiesByPath([report])
}

/**
 * Every output path the reports' pages name, and what each is compared by
 * (`pageIdentity`). A page with no output path (a `.pages()` item that failed
 * before it had one) is not a row: there is no file to have added, removed or
 * changed. Later entries win, the way the last write to a path does, with one
 * exception: a skipped page wrote nothing, and claims no path, so a written
 * page can share its `buildTo`. It never replaces an entry already there, or
 * a change to the written page would read as unchanged.
 *
 * @param {any[]} reports
 * @returns {Map<string, string|null>}
 */
export function identitiesByPath(reports = []) {
  const identities = new Map()
  for (const report of reports)
    for (const page of report?.pages ?? []) {
      if (typeof page?.buildTo !== 'string') continue
      if (page.skipped === true && identities.has(page.buildTo)) continue
      identities.set(page.buildTo, pageIdentity(page))
    }
  return identities
}

/**
 * What a report's page is compared by: its hash, `'skipped'` for a page
 * registered with `generate: false` (no sha1 is that word, so two skipped
 * pages are equal and a skipped page never equals a written one), or `null`
 * for a page with no bytes and no reason, which every comparison counts as
 * changed. A record written before 2.17.1 has no `skipped`, so its skipped
 * pages are `null` until the record is made again.
 *
 * @param {{ hash?: string|null, skipped?: boolean }|null|undefined} page one entry of a report's `pages`
 * @returns {string|null}
 */
export function pageIdentity(page) {
  if (page?.skipped === true) return 'skipped'
  return page?.hash ?? null
}

// Each zip a report wrote and the hash of its bytes; empty for a report with
// none, including one written before packages existed.
function packageHashes(report) {
  const hashes = new Map()
  for (const pkg of Array.isArray(report?.packages) ? report.packages : [])
    if (typeof pkg?.file === 'string') hashes.set(pkg.file, pkg.hash ?? null)
  return hashes
}

// The manifest keyed by the path templates ask for. A report written before
// assets were recorded simply has none, which reads as an empty map rather
// than as every asset having been removed.
function targetsBySource(report) {
  const targets = new Map()
  for (const asset of report?.assets ?? [])
    if (typeof asset?.source === 'string')
      targets.set(asset.source, asset.target ?? null)
  return targets
}

/**
 * What this build did to the last one, per build folder — pure, so the whole
 * comparison is testable without a filesystem.
 *
 * Reports are paired by `buildDir` because one script may build several sites
 * and their page paths are not comparable across folders. An `after` report
 * with no partner is a site the old file never saw, so every page it wrote is
 * an addition; a `before` report with no partner is ignored — this run did not
 * build that site, which is not the same as having removed its pages.
 *
 * A `null` hash on either side counts as changed rather than unchanged: a page
 * that failed, or came from a report written before hashes existed, has no
 * bytes to compare, and "unchanged" is the one answer that would be a lie. The
 * exception is a page skipped with `generate: false` on both sides, which is
 * unchanged (`pageIdentity`).
 *
 * @param {import('./build-report.js').BuildReport[]} [before]
 * @param {import('./build-report.js').BuildReport[]} [after]
 * @returns {CheckDiff[]} one entry per `after` report, in `after` order
 */
export function diffReports(before = [], after = []) {
  // Last one wins: a KISS_REPORT file is appended to across builds, so when it
  // holds several reports for one folder the newest is the baseline a
  // developer means by "since the last build".
  const partners = new Map()
  for (const report of before ?? [])
    if (report) partners.set(report.buildDir, report)

  return (after ?? []).map((report) => {
    const was = hashesByPath(partners.get(report?.buildDir))
    const now = hashesByPath(report)
    const added = []
    const changed = []
    let unchanged = 0
    for (const [buildTo, hash] of now) {
      if (!was.has(buildTo)) added.push(buildTo)
      else if (
        hash === null ||
        was.get(buildTo) === null ||
        hash !== was.get(buildTo)
      )
        changed.push(buildTo)
      else unchanged++
    }
    const removed = [...was.keys()].filter((buildTo) => !now.has(buildTo))

    // Only assets both builds emitted: one the baseline never saw has no
    // previous filename to have moved from, and is the asset copy doing its
    // job rather than a fact that explains a page diff.
    const wasAssets = targetsBySource(partners.get(report?.buildDir))
    const assets = []
    for (const [source, to] of targetsBySource(report)) {
      const from = wasAssets.get(source)
      if (wasAssets.has(source) && from !== to)
        assets.push({ source, from, to })
    }

    const diff = {
      buildDir: report?.buildDir,
      added: added.sort(),
      removed: removed.sort(),
      changed: changed.sort(),
      unchanged,
      assets: assets.sort((a, b) => a.source.localeCompare(b.source)),
    }
    // The packages, by the same rules as the pages, only when this build wrote
    // some: a null hash is changed, never unchanged.
    if (Array.isArray(report?.packages)) {
      const wasZips = packageHashes(partners.get(report?.buildDir))
      const nowZips = packageHashes(report)
      const packages = { added: [], removed: [], changed: [], unchanged: 0 }
      for (const [file, hash] of nowZips) {
        if (!wasZips.has(file)) packages.added.push(file)
        else if (hash === null || hash !== wasZips.get(file))
          packages.changed.push(file)
        else packages.unchanged++
      }
      packages.removed = [...wasZips.keys()].filter((f) => !nowZips.has(f))
      for (const list of [packages.added, packages.removed, packages.changed])
        list.sort()
      diff.packages = packages
    }
    const consent = consentChange(partners.get(report?.buildDir), report)
    if (consent) diff.consent = consent
    return diff
  })
}

/**
 * The version and banner hashes that differ between two reports' `consent`
 * keys, or `null` when nothing a visitor is asked has changed (or neither
 * report has a consent manager).
 *
 * @param {any} before
 * @param {any} after
 * @returns {CheckDiffConsent|null}
 */
function consentChange(before, after) {
  const was = before?.consent ?? null
  const now = after?.consent ?? null
  if (!now) return null
  const hashes = (c) => new Set((c?.banners ?? []).map((b) => b.hash))
  const wasHashes = hashes(was)
  const nowHashes = hashes(now)
  const added = [...nowHashes].filter((h) => !wasHashes.has(h)).sort()
  const removed = [...wasHashes].filter((h) => !nowHashes.has(h)).sort()
  const from = was?.version ?? null
  const version = from === now.version ? null : { from, to: now.version }
  if (!version && added.length === 0 && removed.length === 0) return null
  return { version, banners: { added, removed } }
}

// A safety valve, not a display limit: only `.css`/`.js` are hashable at all
// (`AIKB/asset-manifest.md`), and under `version` nothing is renamed, so every
// manifest entry records `target === source` and no row can fire. A real site
// moves one or two. The cap costs nothing and bounds a site that bundles per
// page.
const ASSET_LINES = 10

/**
 * The human rendering of one `CheckDiff`, indented to sit under the
 * `formatReport` line for the same site. One character per verdict, so a page
 * that moved reads as one line out and one line in rather than as prose.
 *
 * The asset rows come **first**, and only when a page moved. Under
 * `assets.hash` a stylesheet's filename is its content hash, so one changed
 * asset rewrites the `<link href>` of every page that references it — a
 * whole-site page diff whose cause is in no page source. Naming the asset is
 * the difference between that diff being a five-minute read and an afternoon
 * spent in the wrong tree, and it only does that work where the reader already
 * is: cause first, then consequence. Put after the page list it is a footnote
 * you reach by scrolling past the two hundred rows it explains — which is the
 * same wrong-tree problem it exists to prevent. Nothing is printed when no page
 * moved: the rows are there to explain a diff, not to be one.
 *
 * @param {CheckDiff} diff
 * @returns {string}
 */
export function formatDiff(diff) {
  const moved = diff.assets ?? []
  const pagesMoved =
    diff.added.length + diff.removed.length + diff.changed.length
  const assets = []
  if (pagesMoved > 0 && moved.length > 0) {
    for (const asset of moved.slice(0, ASSET_LINES))
      assets.push(
        `  ~ asset ${asset.source} -> ${asset.to} (was ${asset.from})`,
      )
    if (moved.length > ASSET_LINES)
      assets.push(`  … and ${moved.length - ASSET_LINES} more assets changed`)
  }
  // The packages after the pages they are made of: the rows that say which
  // zips to upload again.
  const zips = diff.packages
    ? [
        ...diff.packages.added.map((file) => `  + package ${file}`),
        ...diff.packages.removed.map((file) => `  - package ${file}`),
        ...diff.packages.changed.map((file) => `  ~ package ${file}`),
        `  = ${diff.packages.unchanged} packages unchanged`,
      ]
    : []
  // First of all, before the page rows they explain: a new banner text changes
  // every page, and its words must be recorded before they reach a visitor.
  const consent = []
  if (diff.consent?.version)
    consent.push(
      `  ! consent version ${diff.consent.version.from ?? 'none'} -> ${diff.consent.version.to}: every visitor is asked again`,
    )
  for (const hash of diff.consent?.banners.added ?? [])
    consent.push(
      `  ! consent banner ${hash}${diff.consent?.banners.removed.length ? ` (was ${diff.consent.banners.removed.join(', ')})` : ''}: record it with kiss-ssg aikb and commit before deploying`,
    )
  return [
    ...consent,
    ...assets,
    ...diff.added.map((buildTo) => `  + ${buildTo}`),
    ...diff.removed.map((buildTo) => `  - ${buildTo}`),
    ...diff.changed.map((buildTo) => `  ~ ${buildTo}`),
    `  = ${diff.unchanged} unchanged`,
    ...zips,
  ].join('\n')
}

/**
 * The whole verdict. A build nobody reported is a failure of its own: a script
 * that never awaited `complete()` exits 0 on a broken site, which is the exact
 * silence the check exists to break.
 *
 * @param {import('./build-report.js').BuildReport[]} reports
 * @param {number|null} scriptStatus the script's own exit code
 * @returns {0|1}
 */
export function exitCodeFor(reports, scriptStatus) {
  if (scriptStatus !== 0) return 1
  if (!reports || reports.length === 0) return 1
  return reports.every((report) => report?.ok === true) ? 0 : 1
}
