#!/usr/bin/env node
// The fleet check: does a real site build the same on this branch as on the
// base? This repository's examples and docs site resolve kiss from the working
// tree, so they cannot show what a site installing kiss from npm gets. This
// can: it installs a packed tarball of each ref into a copy of the site.
//
//   node scripts/fleet-check.mjs <site folder> --base <ref> [--branch <ref>]
//                                [--out <folder>] [--entry "<script> [args]"]
//                                [--via <node|command>]
//   node scripts/fleet-check.mjs --sites scripts/fleet-sites.json --base <ref>
//                                [--only <name,…>] [--root <folder>] [...]
//
// What it does, in order:
//   1. Copies the site into <out>/site: `git clone --local` when the site is a
//      git repository (its committed state, or the list's `ref` fetched from
//      it), otherwise a copy without node_modules and .git. The site's own
//      folder is never written to. A site the list gives `data` then has the
//      named `.env` copied in, `npm ci --ignore-scripts` and its data command
//      run, once, before either side builds.
//   2. Packs each ref from THIS repository without touching its working tree:
//      `git archive <ref>` into <out>/<label>/src, then `npm pack` there. A ref
//      is its committed content, so uncommitted work is not what is checked.
//   3. For base, then branch, back to back in the same copy: removes
//      node_modules/kiss-ssg, installs the tarball (`npm install --no-save`),
//      runs `kiss-ssg check <entry>` from the installed package and keeps the
//      reports it prints, then runs the plain build and keeps a copy of each
//      build folder the reports name (the branch's build runs as
//      `kiss-ssg build <entry>` under `--via command`; the base's always runs
//      as `node <entry>`, because the base may have no `build`). Two builds
//      taken together: a report kept
//      from earlier is not a baseline (the same tarball gave different page
//      hashes hours apart on 2026-11-06).
//   4. Compares the build exit codes of the two sides, the reports
//      (`diffReports` from lib/check.js, plus the page
//      hashes one by one, each report's summary counts, and the whole reports
//      key by key with durations set aside) and the build
//      folders byte for byte, then again with each engine's version string
//      replaced by `<version>`.
//
// Each verdict says what each side reached: its page count, and the Phase 4
// features the run went through (purge, `{{image}}`, learning packages,
// consent, redirects, cache headers), read from the reports and the check's log, never declared. A
// site that reaches none of the changed code is identical without being
// evidence. With --sites, every site in the list runs in turn (in
// <out>/<name>), and a last block holds one verdict line per site.
//
// Exit 0 when nothing differs, 1 when something does, 2 when the check could
// not run (a usage error, a failed clone, pack or install, no report); over a
// list, 2 when any site could not run, else 1 when any differs. The
// decisions live in the exported functions, tested in
// test/unit/fleet-check.test.js; the git, npm and node calls are thin.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { isMain } from './is-main.mjs'
import { resolveSiteEntry, splitEntry } from './bench.mjs'
import {
  diffReports,
  formatDiff,
  identitiesByPath,
  readReportsFile,
} from '../lib/check.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export const USAGE = `Usage: node scripts/fleet-check.mjs <site folder> --base <ref> [--branch <ref>] [--out <folder>] [--entry "<script> [args]"] [--via <node|command>]
       node scripts/fleet-check.mjs --sites <list.json> --base <ref> [--only <name,…>] [--root <folder>] [--branch <ref>] [--out <folder>] [--via <node|command>]

  <site folder>  a kiss site; it is copied, never written to
  --sites <file> every site in the list, one after another (scripts/fleet-sites.json)
  --only <names> with --sites: only these, comma-separated
  --root <dir>   with --sites: the folder the list's paths start from (default
                 KISS_FLEET_ROOT, else the folder this repository sits in)
  --base <ref>   the ref of this repository to compare against (e.g. main)
  --branch <ref> the ref under test (default HEAD; committed content only)
  --out <folder> where the copy, tarballs and build folders go (default: a new
                 folder in the OS temp); must be empty or not exist
  --entry <s>    the site's build script, when package.json's build script is
                 not a bare \`node <script>\`
  --via <how>    how the branch's plain build runs: \`node\` (default, node
                 <script>) or \`command\` (kiss-ssg build <script>); the base
                 always runs through node

Exit 0: identical. Exit 1: something differs, the two builds' exit codes
included. Exit 2: the check could not run.`

/**
 * @typedef {Object} FleetArgs
 * @property {string|null} site
 * @property {string|null} base
 * @property {string} branch
 * @property {string|null} out
 * @property {string|null} entry
 * @property {string} via `node` or `command`
 * @property {string|null} sites the site list, instead of one site
 * @property {string|null} only with `sites`: the names to run, comma-separated
 * @property {string|null} root with `sites`: the folder its paths start from
 * @property {boolean} help
 * @property {string|null} error
 */

const VALUED = {
  '--base': 'base',
  '--branch': 'branch',
  '--out': 'out',
  '--entry': 'entry',
  '--via': 'via',
  '--sites': 'sites',
  '--only': 'only',
  '--root': 'root',
}

const VIAS = ['node', 'command']

/**
 * @param {string[]} argv `process.argv.slice(2)`
 * @returns {FleetArgs}
 */
export function parseArgs(argv = []) {
  /** @type {FleetArgs} */
  const parsed = {
    site: null,
    base: null,
    branch: 'HEAD',
    out: null,
    entry: null,
    via: 'node',
    sites: null,
    only: null,
    root: null,
    help: false,
    error: null,
  }
  const fail = (/** @type {string} */ message) => {
    parsed.error = message
    return parsed
  }
  for (let at = 0; at < argv.length; at++) {
    const arg = argv[at]
    if (arg === '--help' || arg === '-h') {
      parsed.help = true
      continue
    }
    if (arg.startsWith('-')) {
      const eq = arg.indexOf('=')
      const flag = eq === -1 ? arg : arg.slice(0, eq)
      const key = VALUED[flag]
      if (!key) return fail(`unknown option: ${flag}`)
      const value = eq === -1 ? argv[++at] : arg.slice(eq + 1)
      if (value === undefined || value === '' || value.startsWith('--'))
        return fail(`${flag} needs a value`)
      parsed[key] = value
      continue
    }
    if (parsed.site) return fail(`one site at a time: ${arg}`)
    parsed.site = arg
  }
  if (parsed.help) return parsed
  if (parsed.sites) {
    if (parsed.site)
      return fail(`a site folder or --sites, not both: ${parsed.site}`)
    // Each site's entry comes from the list.
    if (parsed.entry) return fail('--entry belongs in the list under --sites')
  } else {
    if (parsed.only || parsed.root)
      return fail(`${parsed.only ? '--only' : '--root'} needs --sites`)
    if (!parsed.site) return fail('name the site folder, or --sites <list>')
  }
  if (!parsed.base) return fail('--base <ref> is required')
  if (!VIAS.includes(parsed.via))
    return fail(`--via is node or command, not ${parsed.via}`)
  return parsed
}

/**
 * The arguments to `node` for a side's plain build: the script itself, or the
 * installed command running it.
 *
 * @param {string} via `node` or `command`
 * @param {string} bin the installed kiss-ssg's bin, relative to the site
 * @param {string[]} entry `[script, ...args]`
 * @returns {string[]}
 */
export function buildArgs(via, bin, entry) {
  return via === 'command' ? [bin, 'build', ...entry] : entry
}

/**
 * The site's build script and its arguments, from `--entry` or from
 * package.json's `build` script: bench's rules (a bare `node <script>` only;
 * `node router`, with no extension, is read as `router`, which node resolves),
 * or a bare `[npx] kiss-ssg build [script] [args…]`, whose script defaults to
 * `router.js` as the command's does.
 *
 * @param {any} pkg the site's package.json, or null
 * @param {string|null} [explicit] `--entry`
 * @returns {string[]|null} `[script, ...args]`, or null when it cannot tell
 */
export function siteEntry(pkg, explicit = null) {
  // No quotes or backslashes: the words are split on whitespace only, so a
  // quoted or escaped argument would reach the build as different words.
  const command =
    /^(?:npx\s+)?kiss-ssg\s+build((?:\s+[^\s&|<>;"'\\]+)*)\s*$/.exec(
      String(pkg?.scripts?.build ?? '').trim(),
    )
  const entry =
    resolveSiteEntry(pkg, explicit) ??
    (command ? command[1].trim() || 'router.js' : null)
  if (!entry) return null
  const words = splitEntry(entry)
  return words.length > 0 ? words : null
}

/**
 * Whether `target` is `root` or inside it. A build folder outside the site
 * copy is refused: the check removes and copies build folders, and must
 * never do that to a folder it does not own.
 *
 * @param {string} root
 * @param {string} target
 */
export function isInside(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

/**
 * Puts the site copy back as it was before either engine ran, keeping only its
 * `node_modules` (each side installs its own engine there). Without it the
 * second side started from what the first left: an encode cache `check`
 * filled read as `encoded` on the base and `cached` on the branch, a
 * difference no engine made.
 *
 * @param {string} siteDir the copy both sides build in
 * @param {string} pristine a copy of it taken before either side ran, without `node_modules`
 */
export function resetSite(siteDir, pristine) {
  for (const name of fs.readdirSync(siteDir))
    if (name !== 'node_modules')
      fs.rmSync(path.join(siteDir, name), { recursive: true, force: true })
  fs.cpSync(pristine, siteDir, { recursive: true })
}

// A template beside a site's `.env` holds names, not secrets, and stays.
const ENV_TEMPLATES = new Set(['example', 'sample', 'template', 'dist'])

/**
 * Deletes every env file (`.env`, `.env.<name>`) at the top of each folder,
 * keeping the templates (`.env.example` and its like), and returns the paths
 * it removed. The out-folder is kept for reading after the run, so a CMS
 * site's credentials, copied in with the site, would otherwise stay in it
 * twice (`site/` and `site-pristine/`), and a build may write one of its own.
 *
 * @param {string[]} dirs
 * @returns {string[]}
 */
export function removeEnvFiles(dirs) {
  const removed = []
  for (const dir of dirs) {
    // A folder that is a link leads outside the out-folder: never reach
    // through it. lstat, not stat, so a link is seen as the link.
    if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) continue
    for (const name of fs.readdirSync(dir)) {
      const m = /^\.env(?:\.(.+))?$/.exec(name)
      if (!m || (m[1] && ENV_TEMPLATES.has(m[1]))) continue
      const file = path.join(dir, name)
      // A .env link, dangling or not, is removed itself, never its target.
      const entry = fs.lstatSync(file)
      if (!entry.isFile() && !entry.isSymbolicLink()) continue
      fs.rmSync(file, { force: true })
      removed.push(file)
    }
  }
  return removed
}

/**
 * The reports with every pipeline step's duration set to 0, copied rather than
 * changed in place. `diffReports` never reads a duration, so this changes no
 * verdict; it keeps the printed comparison free of a number that differs
 * between any two runs.
 *
 * @param {any[]} reports
 * @returns {any[]}
 */
export function zeroDurations(reports = []) {
  return reports.map((report) =>
    Array.isArray(report?.pipeline)
      ? {
          ...report,
          pipeline: report.pipeline.map((step) => ({ ...step, duration: 0 })),
        }
      : report,
  )
}

/**
 * One report as the counts a person compares at a glance.
 *
 * @param {any} report
 * @returns {string}
 */
export function reportLine(report) {
  const count = (/** @type {any} */ list) =>
    Array.isArray(list) ? list.length : 'n/a'
  return (
    `${report?.buildDir}: ok=${report?.ok} pages=${count(report?.pages)} ` +
    `failures=${count(report?.failures)} links.broken=${count(report?.links?.broken)} ` +
    `audit.findings=${count(report?.audit?.findings)}`
  )
}

// A CheckDiff that says nothing moved.
function diffIsEmpty(diff) {
  const pkg = diff.packages
  return (
    diff.added.length === 0 &&
    diff.removed.length === 0 &&
    diff.changed.length === 0 &&
    diff.assets.length === 0 &&
    !diff.consent &&
    (!pkg || pkg.added.length + pkg.removed.length + pkg.changed.length === 0)
  )
}

/**
 * The page hashes of every report, compared one by one by output path, by
 * `identitiesByPath`, the rule `diffReports` uses (a skipped page never
 * stands in for a written one at the same path): a null hash on either side
 * counts as changed, because a page with no bytes is never "the same", and a
 * page skipped with `generate: false` on both sides is.
 *
 * @param {any[]} before
 * @param {any[]} after
 */
export function compareHashes(before = [], after = []) {
  const a = identitiesByPath(before)
  const b = identitiesByPath(after)
  const changed = []
  for (const [page, hash] of a)
    if (b.has(page) && (hash === null || hash !== b.get(page)))
      changed.push(page)
  const removed = [...a.keys()].filter((page) => !b.has(page))
  const added = [...b.keys()].filter((page) => !a.has(page))
  return {
    before: a.size,
    after: b.size,
    changed: changed.sort(),
    added: added.sort(),
    removed: removed.sort(),
  }
}

/**
 * The reports compared whole, key by key, with every numeric `duration` set
 * to 0 (the build's own and each pipeline step's: the only values a report
 * holds that differ between two runs of one engine). `diffReports` and the
 * summary counts read pages, assets, packages, consent and four counts; this
 * reads every key, so a changed audit message, note or failure text is seen
 * too. Each difference is a path and the two values, the first `limit` of
 * them.
 *
 * @param {any[]} before the base engine's reports
 * @param {any[]} after the branch engine's reports
 * @param {number} [limit]
 * @returns {string[]}
 */
export function compareWhole(before = [], after = [], limit = 40) {
  const zero = (/** @type {any} */ value) => {
    if (Array.isArray(value)) return value.map(zero)
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        key === 'duration' && typeof v === 'number' ? 0 : zero(v),
      ]),
    )
  }
  const show = (/** @type {any} */ v) =>
    v === undefined ? 'missing' : JSON.stringify(v).slice(0, 120)
  /** @type {string[]} */
  const out = []
  const walk = (/** @type {any} */ a, /** @type {any} */ b, at = '') => {
    if (out.length >= limit) return
    const kind = (/** @type {any} */ v) =>
      v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v
    if (kind(a) === 'object' || kind(a) === 'array') {
      if (kind(a) === kind(b)) {
        const keys = new Set([...Object.keys(a), ...Object.keys(b)])
        for (const key of keys)
          walk(
            a[key],
            b[key],
            kind(a) === 'array' ? `${at}[${key}]` : `${at}.${key}`,
          )
        return
      }
    } else if (a === b) return
    out.push(`${at || '(root)'}: ${show(a)} vs ${show(b)}`)
  }
  walk(zero(before), zero(after))
  return out
}

/**
 * A report with the two lists an engine can fill in the order async work
 * finished, `pages` (the stack, in the order models resolved before 2.19.1,
 * which the fleet still compares against) and `failures`, sorted, so two runs
 * compare equal whatever order their pages settled in. Every other list keeps
 * its order: a pipeline step's or a redirect format's order is meaningful.
 *
 * @param {any} report
 * @returns {any}
 */
export function settledOrder(report) {
  if (!report || typeof report !== 'object') return report
  const sorted = (/** @type {any} */ list) =>
    Array.isArray(list)
      ? [...list].sort((a, b) =>
          JSON.stringify(a).localeCompare(JSON.stringify(b)),
        )
      : list
  return {
    ...report,
    pages: sorted(report.pages),
    failures: sorted(report.failures),
  }
}

/**
 * The whole report comparison. Something differs when `diffReports` moved a
 * page, an asset, a package or the consent text; when a page hash differs;
 * when the two runs built different folders; when a report's summary counts
 * differ (an audit finding gained with every page unchanged is still a change
 * in what the site is told); or when anything else in the reports differs,
 * durations aside (`compareWhole`).
 *
 * @param {any[]} before the base engine's reports
 * @param {any[]} after the branch engine's reports
 */
export function compareReports(before = [], after = []) {
  const was = zeroDurations(before)
  const now = zeroDurations(after)
  const diffs = diffReports(was, now)
  const hashes = compareHashes(was, now)
  const baseLines = was.map(reportLine)
  const branchLines = now.map(reportLine)
  const folders = (/** @type {any[]} */ reports) =>
    reports
      .map((r) => r?.buildDir)
      .sort()
      .join('\n')
  const foldersDiffer = folders(was) !== folders(now)
  const linesDiffer =
    [...baseLines].sort().join('\n') !== [...branchLines].sort().join('\n')
  // Paired by build folder, as `diffReports` pairs them: the order `check`
  // prints a multi-folder site's reports in is not something the site sees.
  const byFolder = (/** @type {any[]} */ reports) =>
    [...reports]
      .sort((x, y) => String(x?.buildDir).localeCompare(String(y?.buildDir)))
      .map(settledOrder)
  const whole = compareWhole(byFolder(before), byFolder(after))
  const differs =
    foldersDiffer ||
    linesDiffer ||
    whole.length > 0 ||
    diffs.some((d) => !diffIsEmpty(d)) ||
    hashes.changed.length + hashes.added.length + hashes.removed.length > 0
  return {
    baseLines,
    branchLines,
    diffs,
    formatted: diffs.map((d) => `${d.buildDir}\n${formatDiff(d)}`),
    hashes,
    foldersDiffer,
    linesDiffer,
    whole,
    differs,
  }
}

/**
 * Two build folders, as maps from a file's path to its bytes, compared byte
 * for byte, and the files that differ compared again with each engine's
 * version string replaced by `<version>`. The bytes are read as latin1, one
 * character per byte, so the replacement never makes two different binaries
 * decode equal (utf8 would turn every invalid sequence into the same U+FFFD).
 *
 * @param {Map<string, Buffer>} filesA the base engine's build
 * @param {Map<string, Buffer>} filesB the branch engine's build
 * @param {string} versionA the base engine's version
 * @param {string} versionB the branch engine's version
 */
export function compareFolders(filesA, filesB, versionA, versionB) {
  const onlyA = [...filesA.keys()].filter((f) => !filesB.has(f)).sort()
  const onlyB = [...filesB.keys()].filter((f) => !filesA.has(f)).sort()
  const bytes = []
  const beyondVersion = []
  const blank = (/** @type {Buffer} */ buf, /** @type {string} */ version) =>
    version
      ? buf.toString('latin1').split(version).join('<version>')
      : buf.toString('latin1')
  for (const file of [...filesA.keys()].filter((f) => filesB.has(f)).sort()) {
    const a = /** @type {Buffer} */ (filesA.get(file))
    const b = /** @type {Buffer} */ (filesB.get(file))
    if (a.equals(b)) continue
    bytes.push(file)
    const textA = blank(a, versionA)
    const textB = blank(b, versionB)
    if (textA === textB) continue
    let at = 0
    while (at < textA.length && textA[at] === textB[at]) at++
    beyondVersion.push({
      file,
      at,
      a: textA.slice(Math.max(0, at - 60), at + 120),
      b: textB.slice(Math.max(0, at - 60), at + 120),
    })
  }
  return {
    countA: filesA.size,
    countB: filesB.size,
    onlyA,
    onlyB,
    bytes,
    beyondVersion,
    differs: onlyA.length + onlyB.length + beyondVersion.length > 0,
  }
}

/**
 * The exit code: 1 when either comparison found a difference, when the two
 * sides' plain builds exited differently, or when they reached different
 * features (`reachDiffers`); else 0.
 *
 * @param {{ differs: boolean }} reports
 * @param {{ differs: boolean }} folders
 * @param {{ base: { status: number|null }, branch: { status: number|null } }|null} [builds]
 * @param {Parameters<typeof reachDiffers>[0]} [reach]
 * @returns {0|1}
 */
export function exitCodeFor(reports, folders, builds = null, reach = null) {
  const statusDiffers =
    builds !== null && builds.base.status !== builds.branch.status
  return reports.differs ||
    folders.differs ||
    statusDiffers ||
    reachDiffers(reach)
    ? 1
    : 0
}

/**
 * @typedef {Object} ListedSite one entry of the site list
 * @property {string} name
 * @property {string} [dir] its folder, relative to the root; may come from the local list alone
 * @property {string} [entry] `--entry`, when package.json's build script is not a bare one
 * @property {string} [ref] a ref of the site's own repository to build instead of its checked-out HEAD
 * @property {{ run: string, env?: string }} [data] the command that fetches its content, and the site whose `.env` it needs (its own by default)
 */

const SITE_KEYS = new Set(['name', 'dir', 'entry', 'ref', 'data'])
const DATA_KEYS = new Set(['run', 'env'])

/**
 * The site list, checked: every entry a name and a relative folder, no key
 * the runner would ignore (a typo would otherwise build the site the wrong
 * way and still say "identical"), and every `data.env` the name of a site in
 * the list.
 *
 * @param {string} text the list file's contents
 * @returns {ListedSite[]}
 */
export function parseSiteList(text, localText = null) {
  const read = (/** @type {string} */ body, /** @type {string} */ what) => {
    try {
      return JSON.parse(body)
    } catch (err) {
      throw new Error(`${what} is not JSON: ${err.message}`, { cause: err })
    }
  }
  const json = read(text, 'the site list')
  // The local list (gitignored, beside the committed one) adds keys to a
  // listed site by name, or adds a site: what may not be published, such as
  // a folder whose name says whose site it is.
  if (localText !== null) {
    const local = read(localText, 'the local site list')
    if (!Array.isArray(local?.sites))
      throw new Error('the local site list needs a "sites" array')
    const sites = Array.isArray(json?.sites) ? [...json.sites] : []
    for (const extra of local.sites) {
      const at = sites.findIndex((site) => site?.name === extra?.name)
      if (at === -1) sites.push(extra)
      else sites[at] = { ...sites[at], ...extra }
    }
    json.sites = sites
  }
  const sites = json?.sites
  if (!Array.isArray(sites) || sites.length === 0)
    throw new Error('the site list needs a non-empty "sites" array')
  const names = new Set()
  for (const site of sites) {
    const at = `site ${JSON.stringify(site?.name ?? site)}`
    if (!site || typeof site !== 'object')
      throw new Error(`${at}: not an object`)
    for (const key of Object.keys(site))
      if (!SITE_KEYS.has(key)) throw new Error(`${at}: unknown key "${key}"`)
    if (typeof site.name !== 'string' || !/^[\w.-]+$/.test(site.name))
      throw new Error(`${at}: "name" must be letters, digits, ".", "_" or "-"`)
    if (names.has(site.name)) throw new Error(`${at}: listed twice`)
    names.add(site.name)
    // No `dir` is allowed here and refused when the site is chosen
    // (`resolveSites`): its folder may live only in the local list.
    if (
      site.dir !== undefined &&
      (typeof site.dir !== 'string' ||
        site.dir === '' ||
        path.isAbsolute(site.dir) ||
        /^[a-z]:/i.test(site.dir) ||
        site.dir.split(/[\\/]/).includes('..'))
    )
      throw new Error(
        `${at}: "dir" must be a path inside the root, never absolute (the list is committed to a public repository)`,
      )
    for (const key of ['entry', 'ref'])
      if (
        site[key] !== undefined &&
        (typeof site[key] !== 'string' || !site[key])
      )
        throw new Error(`${at}: "${key}" must be a non-empty string`)
    if (site.data !== undefined) {
      if (!site.data || typeof site.data !== 'object')
        throw new Error(`${at}: "data" must be an object`)
      for (const key of Object.keys(site.data))
        if (!DATA_KEYS.has(key))
          throw new Error(`${at}: unknown key "data.${key}"`)
      if (typeof site.data.run !== 'string' || !site.data.run)
        throw new Error(
          `${at}: "data.run" must be the command that fetches its content`,
        )
    }
  }
  for (const site of sites)
    if (site.data?.env !== undefined && !names.has(site.data.env))
      throw new Error(
        `site "${site.name}": "data.env" names no site in the list: ${site.data.env}`,
      )
  return sites
}

/**
 * The listed sites to run, in list order, with their folders resolved against
 * the root and each `data.env` turned into the folder whose `.env` is copied.
 *
 * @param {ListedSite[]} sites
 * @param {string} root
 * @param {string|null} [only] comma-separated names
 */
export function resolveSites(sites, root, only = null) {
  const byName = new Map(sites.map((site) => [site.name, site]))
  const folder = (/** @type {string} */ name) => {
    const dir = byName.get(name)?.dir
    if (!dir)
      throw new Error(
        `site "${name}" has no "dir": give it in the local list beside the committed one (fleet-sites.local.json, gitignored)`,
      )
    return path.resolve(root, dir)
  }
  let chosen = sites
  if (only) {
    const names = only
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean)
    // An empty selection would check nothing and exit 0.
    if (names.length === 0) throw new Error('--only names no site')
    const unknown = names.filter((name) => !byName.has(name))
    if (unknown.length > 0)
      throw new Error(`--only names no site in the list: ${unknown.join(', ')}`)
    chosen = sites.filter((site) => names.includes(site.name))
  }
  return chosen.map((site) => ({
    name: site.name,
    folder: folder(site.name),
    entry: site.entry ?? null,
    ref: site.ref ?? null,
    data: site.data
      ? { run: site.data.run, envFrom: folder(site.data.env ?? site.name) }
      : null,
  }))
}

/**
 * What one side's run went through, read from what it produced: the pages it
 * reported, and the Phase 4 features (purge, from the check's log, since the
 * report carries no purge section; `{{image}}`, learning packages, consent,
 * redirects and cache headers, from the reports). A fleet check that reaches none of the code a branch
 * changed is identical without being evidence of it.
 *
 * @param {any[]} reports
 * @param {string} checkLog the check run's stdout and stderr
 */
export function reachOf(reports = [], checkLog = '') {
  let pages = 0
  let images = 0
  let encoded = 0
  let packages = 0
  let consent = false
  let redirects = 0
  let cacheHeaders = 0
  for (const report of reports) {
    pages += Array.isArray(report?.pages) ? report.pages.length : 0
    images += report?.images ? Number(report.images.requested) || 0 : 0
    // The variants this run encoded rather than copied from the committed
    // cache: a fleet whose images all come from the cache never runs sharp
    // (every variant on 2026-12-03).
    encoded += report?.images ? Number(report.images.encoded) || 0 : 0
    packages += Array.isArray(report?.packages) ? report.packages.length : 0
    consent ||= Boolean(report?.consent)
    // The host adapters: the alias rules every redirects format renders, and
    // the cache-header files written. Security headers are written into those
    // files and have no report section of their own.
    redirects += Array.isArray(report?.redirects?.rules)
      ? report.redirects.rules.length
      : 0
    cacheHeaders += Array.isArray(report?.cacheHeaders?.files)
      ? report.cacheHeaders.files.length
      : 0
  }
  // The colour codes taken out first: kiss's logger colours the line even
  // under NO_COLOR (`\x1b[90mPurged …`, seen in a1k9training's check log), and
  // an escape's trailing `m` sits against the `P` with no word boundary.
  // eslint-disable-next-line no-control-regex
  const plain = checkLog.replace(/\x1b\[[0-9;]*m/g, '')
  const purge = (plain.match(/^\s*Purged \S.*: [\d.]+ KB → /gm) ?? []).length
  return {
    pages,
    purge,
    images,
    encoded,
    packages,
    consent,
    redirects,
    cacheHeaders,
  }
}

/**
 * Whether the two sides went through different features. Purge is read from
 * a log line inside the code a branch may move, so a move that dropped or
 * reworded it would leave the bytes identical and say nothing else: a
 * mismatch is a difference, not a note.
 *
 * @param {{ base: ReturnType<typeof reachOf>, branch: ReturnType<typeof reachOf> }|null} [reach]
 */
export function reachDiffers(reach = null) {
  return (
    reach !== null &&
    JSON.stringify(reach.base) !== JSON.stringify(reach.branch)
  )
}

/**
 * One side's reach as words.
 *
 * @param {ReturnType<typeof reachOf>} reach
 */
export function reachWords(reach) {
  const parts = [
    reach.purge > 0 ? `purge (${reach.purge} stylesheet(s))` : null,
    reach.images > 0
      ? `{{image}} (${reach.images} variant(s), ${reach.encoded > 0 ? `${reach.encoded} encoded` : 'all from the cache: no encode'})`
      : null,
    reach.packages > 0 ? `packages (${reach.packages})` : null,
    reach.consent ? 'consent' : null,
    reach.redirects > 0 ? `redirects (${reach.redirects} rule(s))` : null,
    reach.cacheHeaders > 0
      ? `cache headers (${reach.cacheHeaders} file(s))`
      : null,
  ].filter(Boolean)
  return `${reach.pages} page(s); ${parts.length > 0 ? parts.join(', ') : 'none of purge, {{image}}, packages, consent, redirects, cache headers'}`
}

/**
 * The exit code over a list: 2 when any site could not run, else 1 when any
 * differs, else 0.
 *
 * @param {number[]} codes
 * @returns {0|1|2}
 */
export function fleetExitCode(codes) {
  if (codes.includes(2)) return 2
  return codes.includes(1) ? 1 : 0
}

/**
 * The few lines a person pastes into a pulse log.
 *
 * @param {{ site: string, base: { ref: string, sha: string, version: string },
 *   branch: { ref: string, sha: string, version: string },
 *   reports: ReturnType<typeof compareReports>,
 *   folders: ReturnType<typeof compareFolders>,
 *   builds?: { base: { via: string, status: number|null }, branch: { via: string, status: number|null } },
 *   source?: string,
 *   reach?: { base: ReturnType<typeof reachOf>, branch: ReturnType<typeof reachOf> } }} input
 * @returns {string}
 */
export function summaryLines({
  site,
  base,
  branch,
  reports,
  folders,
  builds,
  source,
  reach,
}) {
  const h = reports.hashes
  const verdict =
    exitCodeFor(reports, folders, builds, reach) === 0 ? 'identical' : 'DIFFERS'
  const buildLine = builds
    ? [
        `- Builds: base by ${builds.base.via} exit ${builds.base.status}, branch by ${builds.branch.via} exit ${builds.branch.status}` +
          (builds.base.status === builds.branch.status
            ? ', equal.'
            : ', DIFFER.'),
      ]
    : []
  const reachLine = reach
    ? [
        `- Reached: base ${reachWords(reach.base)}; branch ${reachWords(reach.branch)}` +
          (reachDiffers(reach)
            ? '. The two sides reached different features: DIFFERS.'
            : reach.base.pages === 0 || reach.branch.pages === 0
              ? '. A side built no page: not evidence.'
              : '.'),
      ]
    : []
  return [
    `Fleet check: ${site}, ${base.ref} (${base.sha.slice(0, 7)}, ${base.version}) against ${branch.ref} (${branch.sha.slice(0, 7)}, ${branch.version}): ${verdict}.`,
    ...(source ? [`- Site source: ${source}.`] : []),
    ...buildLine,
    ...reachLine,
    `- Reports: ${reports.baseLines.length} on base, ${reports.branchLines.length} on branch; ` +
      `${reports.linesDiffer ? 'summary counts differ' : 'summary counts equal'}; ` +
      `${reports.diffs.every(diffIsEmpty) ? 'diffReports moved nothing' : 'diffReports moved something'}; ` +
      `${reports.whole.length === 0 ? 'whole reports equal, durations aside' : `whole reports differ at ${reports.whole.length}${reports.whole.length >= 40 ? '+' : ''} path(s)`}.`,
    `- Page hashes: ${h.before} on base, ${h.after} on branch, ${h.changed.length} changed, ${h.added.length} added, ${h.removed.length} removed.`,
    `- Build folders: ${folders.countA} files on base, ${folders.countB} on branch, ` +
      `${folders.onlyA.length} only on base, ${folders.onlyB.length} only on branch, ` +
      `${folders.bytes.length} differ as bytes, ${folders.beyondVersion.length} still differ with the version string taken out.`,
  ].join('\n')
}

// ---------------------------------------------------------------------------
// The thin part: processes and the filesystem.
// ---------------------------------------------------------------------------

class FleetError extends Error {}

function run(command, args, options = {}) {
  const r = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    ...options,
  })
  if (r.error) throw new FleetError(`${command} ${args[0]}: ${r.error.message}`)
  return r
}

function must(r, what) {
  if (r.status !== 0)
    throw new FleetError(
      `${what} failed (exit ${r.status})\n${String(r.stderr ?? '').trim()}`,
    )
  return r
}

// npm is npm.cmd on Windows, which Node will not spawn without a shell. One
// command string, every argument quoted: they are paths and our own flags.
function npm(args, cwd) {
  const quoted = args.map((a) => (/^[\w@./:=-]+$/.test(a) ? a : `"${a}"`))
  return process.platform === 'win32'
    ? run(`npm ${quoted.join(' ')}`, [], { cwd, shell: true })
    : run('npm', args, { cwd })
}

function git(args, cwd = ROOT, extra = {}) {
  return run('git', args, { cwd, ...extra })
}

// `ref` is a ref of the site's own repository (`refs/remotes/origin/main`),
// fetched into the clone and checked out there, so a site whose checkout is on
// another session's branch is built from the ref the list names without its
// own checkout being touched. core.longpaths for a site with deep paths on
// Windows (oxford-medical's clone failed "Filename too long" without it).
function copySite(site, dest, ref = null) {
  const isRepo =
    git(['rev-parse', '--is-inside-work-tree'], site).stdout.trim() ===
      'true' &&
    path.resolve(git(['rev-parse', '--show-toplevel'], site).stdout.trim()) ===
      path.resolve(site)
  if (isRepo) {
    const longpaths = ['-c', 'core.longpaths=true']
    must(
      git([...longpaths, 'clone', '--quiet', '--local', site, dest], ROOT),
      'git clone',
    )
    if (ref) {
      must(
        git([...longpaths, 'fetch', '--quiet', site, ref], dest),
        `git fetch ${ref}`,
      )
      must(
        git(
          [...longpaths, 'checkout', '--quiet', '--detach', 'FETCH_HEAD'],
          dest,
        ),
        `git checkout ${ref}`,
      )
    }
    const sha = git(['rev-parse', '--short', 'HEAD'], dest).stdout.trim()
    const named =
      ref ?? (git(['branch', '--show-current'], site).stdout.trim() || 'HEAD')
    return `git clone --local, ${named} at ${sha}`
  }
  // A build folder in the copy is harmless: each build's folder is removed
  // before the build that writes it.
  fs.cpSync(site, dest, {
    recursive: true,
    filter: (src) => !['node_modules', '.git'].includes(path.basename(src)),
  })
  return 'copy without node_modules and .git (not a git repository)'
}

/**
 * Copy a `.env` into the site's copy. Whatever the copy already holds at
 * `.env` is removed first: a link copied from the site would otherwise be
 * written through, onto the original or a shared credentials file.
 *
 * @param {string} envFile
 * @param {string} siteDir
 */
export function copyEnv(envFile, siteDir) {
  const dest = path.join(siteDir, '.env')
  fs.rmSync(dest, { force: true })
  fs.copyFileSync(envFile, dest)
}

// A CMS site's content, fetched once into the copy before either side builds,
// so both build the same records: its `.env` (or the named site's) copied in,
// its locked dependencies installed, its data command run. Any failure is the
// check not running, never "identical". The `.env` is removed with the
// out-folder's others, whatever happens.
function prepareData(siteDir, data, out) {
  const envFile = path.join(data.envFrom, '.env')
  if (!fs.existsSync(envFile))
    throw new FleetError(`no .env to fetch the content with: ${envFile}`)
  copyEnv(envFile, siteDir)
  const log = (name, r) =>
    fs.writeFileSync(
      path.join(out, `data-${name}.log`),
      `${r.stdout ?? ''}\n${r.stderr ?? ''}`,
    )
  const ci = npm(['ci', '--ignore-scripts', '--no-audit', '--no-fund'], siteDir)
  log('ci', ci)
  must(ci, 'npm ci')
  const fetched = run(data.run, [], {
    cwd: siteDir,
    shell: true,
    env: { ...process.env, NO_COLOR: '1' },
    timeout: 1200000,
  })
  log('fetch', fetched)
  must(fetched, `the data command (${data.run})`)
}

// `git archive` piped into `tar` run in the target folder: no path is handed
// to tar, so neither a drive letter nor which tar is on PATH matters.
function pack(ref, dir) {
  const sha = must(
    git(['rev-parse', '--verify', `${ref}^{commit}`]),
    `git rev-parse ${ref}`,
  ).stdout.trim()
  const src = path.join(dir, 'src')
  fs.mkdirSync(src, { recursive: true })
  const archive = must(
    git(['archive', '--format=tar', sha], ROOT, { encoding: 'buffer' }),
    `git archive ${ref}`,
  ).stdout
  must(run('tar', ['-xf', '-'], { cwd: src, input: archive }), 'tar')
  const version = JSON.parse(
    fs.readFileSync(path.join(src, 'package.json'), 'utf8'),
  ).version
  const packed = must(
    npm(['pack', '--ignore-scripts', '--json', '--pack-destination', dir], src),
    `npm pack ${ref}`,
  )
  const filename = JSON.parse(packed.stdout)[0]?.filename
  if (!filename) throw new FleetError(`npm pack ${ref} named no tarball`)
  return { ref, sha, version, tarball: path.join(dir, filename) }
}

function walk(root, dir = root, out = new Map()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(root, full, out)
    else if (entry.isFile())
      out.set(
        path.relative(root, full).replaceAll('\\', '/'),
        fs.readFileSync(full),
      )
  }
  return out
}

// One engine, end to end in the copy: install, check, plain build, keep the
// build folders. Logs go to files in <out>, so stdout stays the comparison.
function buildWith(engine, label, siteDir, entry, out, via = 'node') {
  const log = (name, r) =>
    fs.writeFileSync(
      path.join(out, `${label}-${name}.log`),
      `${r.stdout ?? ''}\n${r.stderr ?? ''}`,
    )
  fs.rmSync(path.join(siteDir, 'node_modules', 'kiss-ssg'), {
    recursive: true,
    force: true,
  })
  const install = npm(
    [
      'install',
      '--no-save',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      engine.tarball,
    ],
    siteDir,
  )
  log('install', install)
  must(install, `npm install ${label}`)
  const installed = JSON.parse(
    fs.readFileSync(
      path.join(siteDir, 'node_modules', 'kiss-ssg', 'package.json'),
      'utf8',
    ),
  ).version
  if (installed !== engine.version)
    throw new FleetError(
      `${label}: node_modules/kiss-ssg is ${installed}, the tarball is ${engine.version}`,
    )

  const env = { ...process.env, NO_COLOR: '1' }
  const bin = path.join('node_modules', 'kiss-ssg', 'bin', 'kiss-ssg.js')
  const check = run(process.execPath, [bin, 'check', ...entry], {
    cwd: siteDir,
    env,
    timeout: 600000,
  })
  log('check', check)
  let reports
  try {
    reports = readReportsFile(check.stdout)
  } catch (err) {
    throw new FleetError(
      `${label}: could not read check's report (${err.message})`,
    )
  }
  if (reports.length === 0)
    throw new FleetError(`${label}: kiss-ssg check printed no report`)

  const folders = [...new Set(reports.map((r) => r.buildDir))]
  for (const folder of folders)
    if (!isInside(siteDir, path.resolve(siteDir, folder)))
      throw new FleetError(
        `${label}: build folder ${folder} is outside the site copy; refusing to remove it`,
      )
  for (const folder of folders)
    fs.rmSync(path.resolve(siteDir, folder), { recursive: true, force: true })
  const build = run(process.execPath, buildArgs(via, bin, entry), {
    cwd: siteDir,
    env,
    timeout: 600000,
  })
  log('build', build)

  const files = new Map()
  for (const folder of folders) {
    const from = path.resolve(siteDir, folder)
    const rel = path.relative(siteDir, from).replaceAll('\\', '/') || '.'
    if (!fs.existsSync(from)) continue
    const kept = path.join(out, `${label}-build`, rel)
    fs.cpSync(from, kept, { recursive: true })
    for (const [file, bytes] of walk(from)) files.set(`${rel}/${file}`, bytes)
  }
  // Leave the copy as this side found it: the other side's `check` runs in
  // the same folder, and a build folder left here is something its report
  // sees (a note citing `docs/sitemap.xml` resolved on the second side only).
  for (const folder of folders)
    fs.rmSync(path.resolve(siteDir, folder), { recursive: true, force: true })
  return {
    reports,
    files,
    checkStatus: check.status,
    buildStatus: build.status,
    reach: reachOf(reports, `${check.stdout ?? ''}\n${check.stderr ?? ''}`),
  }
}

function main(argv) {
  const args = parseArgs(argv)
  if (args.help) {
    console.log(USAGE)
    return 0
  }
  if (args.error) {
    console.error(`fleet-check: ${args.error}\n\n${USAGE}`)
    return 2
  }
  const out = args.out
    ? path.resolve(args.out)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'kiss-fleet-'))
  if (fs.existsSync(out) && fs.readdirSync(out).length > 0)
    throw new FleetError(`--out ${out} is not empty`)
  fs.mkdirSync(out, { recursive: true })

  if (!args.sites) {
    const site = {
      name: path.basename(path.resolve(/** @type {string} */ (args.site))),
      folder: path.resolve(/** @type {string} */ (args.site)),
      entry: args.entry,
      ref: null,
      data: null,
    }
    return checkSite(site, out, args).code
  }

  let listed
  try {
    listed = resolveSites(
      parseSiteList(
        fs.readFileSync(path.resolve(args.sites), 'utf8'),
        localListText(path.resolve(args.sites)),
      ),
      path.resolve(
        args.root ?? process.env.KISS_FLEET_ROOT ?? path.dirname(ROOT),
      ),
      args.only,
    )
  } catch (err) {
    throw new FleetError(err.message)
  }
  // One after another: a CMS rate-limits back-to-back fetches (Orchard's
  // Cloudflare answers 429), and each site's builds are timed by nobody else.
  const verdicts = []
  for (const site of listed) {
    console.error(`\nfleet-check: ${site.name}`)
    const dir = path.join(out, site.name)
    fs.mkdirSync(dir)
    try {
      verdicts.push(checkSite(site, dir, args))
    } catch (err) {
      if (!(err instanceof FleetError)) throw err
      console.error(`fleet-check: ${site.name}: ${err.message}`)
      verdicts.push({
        code: 2,
        summary: `Fleet check: ${site.name}: COULD NOT RUN: ${err.message.split('\n')[0]}`,
      })
    }
  }
  console.log(`\n=== Fleet: ${verdicts.length} site(s)\n`)
  for (const { summary } of verdicts) console.log(`${summary}\n`)
  console.log(`Kept in ${out}`)
  return fleetExitCode(verdicts.map((v) => v.code))
}

// The gitignored local list beside the committed one (`x.json` →
// `x.local.json`), or null when there is none.
function localListText(list) {
  const local = list.replace(/\.json$/i, '.local.json')
  return local !== list && fs.existsSync(local)
    ? fs.readFileSync(local, 'utf8')
    : null
}

// One site, in its own out-folder: everything after the folder exists, with
// the copied credentials removed afterwards whether it returns or throws.
function checkSite(site, out, args) {
  if (!fs.existsSync(site.folder))
    throw new FleetError(`no such site folder: ${site.folder}`)
  // The real folder, so the copy is of the files: a site named through a link
  // would otherwise be copied as the link, and the builds and the .env
  // cleanup would then run in the site itself.
  const real = fs.realpathSync(site.folder)
  const siteDir = path.join(out, 'site')
  const pristine = path.join(out, 'site-pristine')
  try {
    return compareSite({ ...site, folder: real }, out, siteDir, pristine, args)
  } finally {
    // Whatever happened, no credential stays in the folder kept for reading.
    for (const file of removeEnvFiles([siteDir, pristine]))
      console.error(
        `fleet-check: removed the copied ${path.relative(out, file)}`,
      )
  }
}

// checkSite's body: copy, fetch data, pack, build both sides, compare and
// print.
function compareSite(listed, out, siteDir, pristine, args) {
  const site = listed.folder
  const how = copySite(site, siteDir, listed.ref)
  if (listed.data) prepareData(siteDir, listed.data, out)
  const pkgPath = path.join(siteDir, 'package.json')
  const pkg = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    : null
  const entry = siteEntry(pkg, listed.entry)
  if (!entry)
    throw new FleetError(
      `could not tell how ${site} builds: name it with --entry "<script> [args]"`,
    )

  console.error(`fleet-check: site copied to ${siteDir} by ${how}`)
  const base = pack(/** @type {string} */ (args.base), path.join(out, 'base'))
  const branch = pack(args.branch, path.join(out, 'branch'))
  console.error(
    `fleet-check: packed ${base.ref} ${base.version} and ${branch.ref} ${branch.version}; building ${entry.join(' ')}`,
  )
  // Both sides build in one copy; the branch starts from the state the base
  // started from, not from what the base's check and build wrote into it.
  fs.cpSync(siteDir, pristine, {
    recursive: true,
    filter: (src) => path.basename(src) !== 'node_modules',
  })
  const a = buildWith(base, 'base', siteDir, entry, out)
  resetSite(siteDir, pristine)
  const b = buildWith(branch, 'branch', siteDir, entry, out, args.via)
  const builds = {
    base: { via: 'node', status: a.buildStatus },
    branch: { via: args.via, status: b.buildStatus },
  }

  const reports = compareReports(a.reports, b.reports)
  const folders = compareFolders(a.files, b.files, base.version, branch.version)

  console.log(
    `base   check exit ${a.checkStatus}, build (${builds.base.via}) exit ${a.buildStatus}`,
  )
  for (const line of reports.baseLines) console.log(`base   ${line}`)
  console.log(
    `branch check exit ${b.checkStatus}, build (${builds.branch.via}) exit ${b.buildStatus}`,
  )
  for (const line of reports.branchLines) console.log(`branch ${line}`)
  if (a.buildStatus !== b.buildStatus)
    console.log(
      `\nbuild exit codes differ: base ${a.buildStatus}, branch ${b.buildStatus}`,
    )
  console.log('\n--- diffReports (base -> branch)')
  for (const text of reports.formatted) console.log(text)
  for (const page of reports.hashes.changed)
    console.log(`hash changed: ${page}`)
  for (const page of reports.hashes.added) console.log(`hash added: ${page}`)
  for (const page of reports.hashes.removed)
    console.log(`hash removed: ${page}`)
  console.log('\n--- whole reports (base -> branch, durations aside)')
  for (const line of reports.whole) console.log(line)
  console.log('\n--- build folders')
  for (const file of folders.onlyA) console.log(`only on base: ${file}`)
  for (const file of folders.onlyB) console.log(`only on branch: ${file}`)
  for (const d of folders.beyondVersion) {
    console.log(`differs beyond the version: ${d.file} at ${d.at}`)
    console.log(`  base:   ${JSON.stringify(d.a)}`)
    console.log(`  branch: ${JSON.stringify(d.b)}`)
  }
  const summary = summaryLines({
    // The list's name, not the folder: a verdict is pasted into a public
    // log, and a folder can say whose site it is.
    site: listed.name,
    base,
    branch,
    reports,
    folders,
    builds,
    source: how,
    reach: { base: a.reach, branch: b.reach },
  })
  console.log(`\n${summary}\n\nKept in ${out}`)
  return {
    code: exitCodeFor(reports, folders, builds, {
      base: a.reach,
      branch: b.reach,
    }),
    summary,
  }
}

if (isMain(import.meta.filename)) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (err) {
    console.error(`fleet-check: ${err.message}`)
    process.exitCode = 2
  }
}
