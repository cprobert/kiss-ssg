// scripts/fleet-check.mjs decides three things a pulse reads from its exit
// code: whether two engines' reports differ, whether two build folders differ
// once the engine's own version string is set aside, and how to run the site.
// Each is tested here on small in-memory fixtures; the git, npm and build
// calls around them are thin and run only from the command line.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import {
  buildArgs,
  compareFolders,
  compareHashes,
  compareWhole,
  compareReports,
  copyEnv,
  exitCodeFor,
  fleetExitCode,
  isInside,
  parseArgs,
  parseSiteList,
  reachDiffers,
  reachOf,
  reachWords,
  removeEnvFiles,
  resolveSites,
  reportLine,
  resetSite,
  settledOrder,
  siteEntry,
  summaryLines,
  zeroDurations,
} from '../../scripts/fleet-check.mjs'

const script = fileURLToPath(
  new URL('../../scripts/fleet-check.mjs', import.meta.url),
)

const report = (pages, extra = {}) => ({
  buildDir: 'docs',
  ok: true,
  pages: pages.map(([buildTo, hash]) => ({ buildTo, hash })),
  failures: [],
  links: { broken: [] },
  audit: { findings: [] },
  assets: [],
  ...extra,
})

const files = (entries) =>
  new Map(entries.map(([name, text]) => [name, Buffer.from(text, 'latin1')]))

describe('parseArgs', () => {
  it('reads the site, the base and the defaults', () => {
    expect(parseArgs(['../site', '--base', 'main'])).toEqual({
      site: '../site',
      base: 'main',
      branch: 'HEAD',
      out: null,
      entry: null,
      via: 'node',
      sites: null,
      only: null,
      root: null,
      help: false,
      error: null,
    })
  })

  it('reads --via, and builds through node unless told otherwise', () => {
    expect(parseArgs(['s', '--base', 'main', '--via', 'command']).via).toBe(
      'command',
    )
    expect(parseArgs(['s', '--base', 'main', '--via=node']).via).toBe('node')
  })

  it('refuses a --via that is neither node nor command', () => {
    expect(parseArgs(['s', '--base', 'main', '--via', 'npm']).error).toBe(
      '--via is node or command, not npm',
    )
  })

  it('takes --flag value and --flag=value alike', () => {
    const parsed = parseArgs([
      'site',
      '--base=main',
      '--branch',
      'fix/x',
      '--out=o',
      '--entry',
      'generate staging',
    ])
    expect(parsed).toMatchObject({
      base: 'main',
      branch: 'fix/x',
      out: 'o',
      entry: 'generate staging',
      error: null,
    })
  })

  it('requires --base: there is no comparison without one', () => {
    expect(parseArgs(['site']).error).toMatch(/--base/)
  })

  it('requires a site', () => {
    expect(parseArgs(['--base', 'main']).error).toMatch(/site/)
  })

  it('refuses an unknown option rather than checking the defaults', () => {
    expect(parseArgs(['site', '--base', 'main', '--brnach', 'x']).error).toBe(
      'unknown option: --brnach',
    )
  })

  it('refuses a flag with no value, or another flag as its value', () => {
    expect(parseArgs(['site', '--base']).error).toBe('--base needs a value')
    expect(parseArgs(['site', '--base', '--out', 'o']).error).toBe(
      '--base needs a value',
    )
  })

  it('refuses a second site', () => {
    expect(parseArgs(['a', 'b', '--base', 'main']).error).toMatch(/one site/)
  })

  it('answers --help with nothing else required', () => {
    expect(parseArgs(['--help'])).toMatchObject({ help: true, error: null })
  })

  it('takes a site list instead of a site, with --only and --root', () => {
    expect(
      parseArgs([
        '--sites',
        'list.json',
        '--base',
        'main',
        '--only',
        'a,b',
        '--root',
        'C:/Code',
      ]),
    ).toMatchObject({
      site: null,
      sites: 'list.json',
      only: 'a,b',
      root: 'C:/Code',
      error: null,
    })
  })

  it('refuses a site folder and a list together, and --entry with a list', () => {
    expect(parseArgs(['s', '--sites', 'l', '--base', 'main']).error).toMatch(
      /not both/,
    )
    expect(
      parseArgs(['--sites', 'l', '--base', 'main', '--entry', 'x.js']).error,
    ).toMatch(/--entry belongs in the list/)
  })

  it('refuses --only or --root without a list', () => {
    expect(parseArgs(['s', '--base', 'main', '--only', 'a']).error).toBe(
      '--only needs --sites',
    )
    expect(parseArgs(['s', '--base', 'main', '--root', 'r']).error).toBe(
      '--root needs --sites',
    )
  })
})

describe('parseSiteList', () => {
  const list = (sites) => JSON.stringify({ sites })

  it('reads every site with its optional keys', () => {
    expect(
      parseSiteList(
        list([
          { name: 'a', dir: 'kiss/a' },
          {
            name: 'b',
            dir: 'kiss/b',
            entry: 'router.js production',
            ref: 'refs/remotes/origin/main',
            data: { run: 'npm run get-data', env: 'a' },
          },
        ]),
      ),
    ).toHaveLength(2)
  })

  it('refuses a path that is absolute or leaves the root: the list is public', () => {
    for (const dir of ['C:/Code/kiss/a', '/home/x/a', '../a', 'kiss/../../a'])
      expect(() => parseSiteList(list([{ name: 'a', dir }]))).toThrow(
        /never absolute/,
      )
  })

  it('refuses a key the runner would ignore, at the top of a site and in data', () => {
    expect(() =>
      parseSiteList(list([{ name: 'a', dir: 'a', entyr: 'x.js' }])),
    ).toThrow(/unknown key "entyr"/)
    expect(() =>
      parseSiteList(
        list([{ name: 'a', dir: 'a', data: { run: 'x', evn: 'a' } }]),
      ),
    ).toThrow(/unknown key "data.evn"/)
  })

  it('refuses a name listed twice, a data block without a command, and an env naming no site', () => {
    expect(() =>
      parseSiteList(
        list([
          { name: 'a', dir: 'a' },
          { name: 'a', dir: 'b' },
        ]),
      ),
    ).toThrow(/listed twice/)
    expect(() =>
      parseSiteList(list([{ name: 'a', dir: 'a', data: {} }])),
    ).toThrow(/data.run/)
    expect(() =>
      parseSiteList(
        list([{ name: 'a', dir: 'a', data: { run: 'x', env: 'zz' } }]),
      ),
    ).toThrow(/names no site in the list: zz/)
  })

  it('refuses a list that is not JSON or has no sites', () => {
    expect(() => parseSiteList('{')).toThrow(/not JSON/)
    expect(() => parseSiteList('{"sites": []}')).toThrow(/non-empty/)
  })

  it('merges the local list by name: a dir that may not be published, or a site', () => {
    const sites = parseSiteList(
      list([
        { name: 'a', dir: 'kiss/a' },
        { name: 'p', entry: 'x.js --package', ref: 'refs/remotes/origin/main' },
      ]),
      list([
        { name: 'p', dir: 'private/p' },
        { name: 'z', dir: 'kiss/z' },
      ]),
    )
    expect(sites).toEqual([
      { name: 'a', dir: 'kiss/a' },
      {
        name: 'p',
        entry: 'x.js --package',
        ref: 'refs/remotes/origin/main',
        dir: 'private/p',
      },
      { name: 'z', dir: 'kiss/z' },
    ])
    // The local list is held to the same rules.
    expect(() =>
      parseSiteList(list([{ name: 'p' }]), list([{ name: 'p', dir: '/abs' }])),
    ).toThrow(/never absolute/)
  })

  it('reads a site with no dir, and refuses it only when it is chosen', () => {
    const sites = parseSiteList(
      list([{ name: 'a', dir: 'kiss/a' }, { name: 'p' }]),
    )
    expect(resolveSites(sites, '/r', 'a').map((s) => s.name)).toEqual(['a'])
    expect(() => resolveSites(sites, '/r', 'p')).toThrow(
      /site "p" has no "dir": give it in the local list/,
    )
  })

  it('reads the committed list', () => {
    const text = fs.readFileSync(
      fileURLToPath(new URL('../../scripts/fleet-sites.json', import.meta.url)),
      'utf8',
    )
    const sites = parseSiteList(text)
    expect(sites.map((s) => s.name)).toContain('a1k9training')
    // The one site that builds learning packages is built from a ref of its
    // own repository, its checkout being another session's branch.
    expect(sites.some((s) => s.ref)).toBe(true)
  })
})

describe('resolveSites', () => {
  const sites = [
    { name: 'medulla', dir: 'kiss/medulla', data: { run: 'npm run get-data' } },
    {
      name: 'metacarpus',
      dir: 'kiss/metacarpus',
      entry: 'new-cohort.js 2026-sept',
      data: { run: 'npm run get-data', env: 'medulla' },
    },
    { name: 'plain', dir: 'kiss/plain' },
  ]
  const root = path.resolve('/fleet-root')

  it('resolves each folder against the root, and data.env to that site’s folder', () => {
    const [medulla, metacarpus, plain] = resolveSites(sites, root)
    expect(medulla.data.envFrom).toBe(path.join(root, 'kiss/medulla'))
    expect(metacarpus).toMatchObject({
      folder: path.join(root, 'kiss/metacarpus'),
      entry: 'new-cohort.js 2026-sept',
      data: {
        run: 'npm run get-data',
        envFrom: path.join(root, 'kiss/medulla'),
      },
    })
    expect(plain).toMatchObject({ entry: null, ref: null, data: null })
  })

  it('keeps list order under --only, and refuses a name not in the list', () => {
    expect(
      resolveSites(sites, root, 'plain, medulla').map((s) => s.name),
    ).toEqual(['medulla', 'plain'])
    expect(() => resolveSites(sites, root, 'medula')).toThrow(/medula/)
  })

  // An empty selection ran no site and exited 0: a check that checked nothing.
  it('refuses an --only that names no site', () => {
    expect(() => resolveSites(sites, root, ',')).toThrow(/--only names no site/)
    expect(() => resolveSites(sites, root, '  ')).toThrow(
      /--only names no site/,
    )
  })
})

// A file link needs a privilege Windows may not grant; the test runs where it can.
const canLinkFiles = (() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-link-'))
  try {
    fs.writeFileSync(path.join(dir, 'target'), '')
    fs.symlinkSync(path.join(dir, 'target'), path.join(dir, 'link'), 'file')
    return true
  } catch {
    return false
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})()

describe('copyEnv', () => {
  it.skipIf(!canLinkFiles)(
    'replaces a .env link in the copy rather than writing through it',
    () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-env-'))
      try {
        const original = path.join(root, 'original.env')
        const chosen = path.join(root, 'chosen.env')
        const site = path.join(root, 'site')
        fs.mkdirSync(site)
        fs.writeFileSync(original, 'ORCHARD_SECRET=original')
        fs.writeFileSync(chosen, 'ORCHARD_SECRET=chosen')
        fs.symlinkSync(original, path.join(site, '.env'), 'file')

        copyEnv(chosen, site)

        expect(fs.readFileSync(original, 'utf8')).toBe(
          'ORCHARD_SECRET=original',
        )
        expect(fs.lstatSync(path.join(site, '.env')).isSymbolicLink()).toBe(
          false,
        )
        expect(fs.readFileSync(path.join(site, '.env'), 'utf8')).toBe(
          'ORCHARD_SECRET=chosen',
        )
      } finally {
        fs.rmSync(root, { recursive: true, force: true })
      }
    },
  )

  // A hard link shares its bytes the same way and needs no privilege, so the
  // promise is checked on every platform.
  it('replaces a .env that shares its bytes with another file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-env-'))
    try {
      const original = path.join(root, 'original.env')
      const chosen = path.join(root, 'chosen.env')
      const site = path.join(root, 'site')
      fs.mkdirSync(site)
      fs.writeFileSync(original, 'ORCHARD_SECRET=original')
      fs.writeFileSync(chosen, 'ORCHARD_SECRET=chosen')
      fs.linkSync(original, path.join(site, '.env'))

      copyEnv(chosen, site)

      expect(fs.readFileSync(original, 'utf8')).toBe('ORCHARD_SECRET=original')
      expect(fs.readFileSync(path.join(site, '.env'), 'utf8')).toBe(
        'ORCHARD_SECRET=chosen',
      )
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('reachOf', () => {
  it('reads purge from the log and the rest from the reports', () => {
    const reach = reachOf(
      [
        {
          pages: [{}, {}],
          images: { requested: 12, encoded: 5, cached: 7 },
          packages: [{}],
          consent: null,
        },
        { pages: [{}], images: null, packages: null, consent: { version: 1 } },
      ],
      'Built 3 pages\nPurged css/site.css: 210.4 KB → 31.2 KB (85% removed)\n',
    )
    expect(reach).toEqual({
      pages: 3,
      purge: 1,
      images: 12,
      encoded: 5,
      packages: 1,
      consent: true,
      redirects: 0,
      cacheHeaders: 0,
    })
    expect(reachWords(reach)).toContain('{{image}} (12 variant(s), 5 encoded)')
  })

  it('says when every variant came from the cache, so nothing was encoded', () => {
    const reach = reachOf(
      [{ pages: [{}], images: { requested: 447, encoded: 0, cached: 447 } }],
      '',
    )
    expect(reachWords(reach)).toBe(
      '1 page(s); {{image}} (447 variant(s), all from the cache: no encode)',
    )
  })

  it('reads a purge line the logger coloured, as a site’s check log has it', () => {
    expect(
      reachOf(
        [{ pages: [{}] }],
        '\x1b[90mPurged css/site.css: 72.0 KB → 53.5 KB (26% removed)\x1b[39m\n',
      ).purge,
    ).toBe(1)
  })

  it('reads the redirects and cache-header files from the reports', () => {
    const reach = reachOf(
      [
        {
          pages: [{}],
          redirects: { rules: [{ from: '/a/', to: '/b/' }], files: [] },
          cacheHeaders: { files: ['cache-headers.json', '_headers'] },
        },
        { pages: [{}], redirects: null, cacheHeaders: null },
      ],
      '',
    )
    expect(reach.redirects).toBe(1)
    expect(reach.cacheHeaders).toBe(2)
    expect(reachWords(reach)).toBe(
      '2 page(s); redirects (1 rule(s)), cache headers (2 file(s))',
    )
  })

  it('reaches nothing when nothing ran', () => {
    expect(reachOf([{ pages: [] }], '')).toEqual({
      pages: 0,
      purge: 0,
      images: 0,
      encoded: 0,
      packages: 0,
      consent: false,
      redirects: 0,
      cacheHeaders: 0,
    })
    expect(reachWords(reachOf([{ pages: [{}] }], ''))).toBe(
      '1 page(s); none of purge, {{image}}, packages, consent, redirects, cache headers',
    )
  })
})

describe('reachDiffers', () => {
  const side = {
    pages: 20,
    purge: 1,
    images: 447,
    encoded: 0,
    packages: 0,
    consent: false,
  }
  const same = { equal: true, differs: false }

  it('fails the check when the branch stopped reaching a feature, the bytes equal', () => {
    // A move that dropped the `Purged …` line would read this way.
    const reach = { base: side, branch: { ...side, purge: 0 } }
    expect(reachDiffers(reach)).toBe(true)
    expect(exitCodeFor(same, same, null, reach)).toBe(1)
  })

  it('passes when both sides reached the same, and without a reach', () => {
    expect(
      exitCodeFor(same, same, null, { base: side, branch: { ...side } }),
    ).toBe(0)
    expect(exitCodeFor(same, same)).toBe(0)
  })
})

describe('fleetExitCode', () => {
  it('is 2 when any site could not run, else 1 when any differs', () => {
    expect(fleetExitCode([0, 1, 2])).toBe(2)
    expect(fleetExitCode([0, 1, 0])).toBe(1)
    expect(fleetExitCode([0, 0])).toBe(0)
  })
})

describe('siteEntry', () => {
  // a1k9training's build script: no extension, which node resolves.
  it('reads `node router` as the script `router`', () => {
    expect(siteEntry({ scripts: { build: 'node router' } })).toEqual(['router'])
  })

  it('splits an explicit entry into the script and its arguments', () => {
    expect(siteEntry(null, 'generate staging')).toEqual(['generate', 'staging'])
  })

  // Since the 2026-11-17 upgrades the fleet's build scripts run through the
  // command: `kiss-ssg build` alone means `router.js`, its default.
  it('reads a `kiss-ssg build` script, its default entry included', () => {
    const entry = (build) => siteEntry({ scripts: { build } })
    expect(entry('kiss-ssg build')).toEqual(['router.js'])
    expect(entry('kiss-ssg build router.js production')).toEqual([
      'router.js',
      'production',
    ])
    expect(entry('npx kiss-ssg build new-cohort.js 2026-sept')).toEqual([
      'new-cohort.js',
      '2026-sept',
    ])
    expect(entry('kiss-ssg build && node after.js')).toBeNull()
    expect(entry('kiss-ssg dev router.js dev')).toBeNull()
  })

  // The words are split on whitespace only, so a quoted or escaped argument
  // would reach the build as different words: `"2026 sept"` became
  // `['"2026', 'sept"']` (Copilot, PR #104). Such a script is refused, and
  // `--entry` says what to run.
  it('refuses a `kiss-ssg build` script with quoted or escaped arguments', () => {
    const entry = (build) => siteEntry({ scripts: { build } })
    expect(entry('kiss-ssg build router.js "2026 sept"')).toBeNull()
    expect(entry("kiss-ssg build 'my router.js'")).toBeNull()
    expect(entry('kiss-ssg build router.js 2026\\ sept')).toBeNull()
  })

  it('returns null when the build script is not a bare node call', () => {
    expect(
      siteEntry({ scripts: { build: 'npm run a && node b.js' } }),
    ).toBeNull()
    expect(siteEntry(null)).toBeNull()
  })
})

describe('isInside', () => {
  const root = path.resolve('copy', 'site')
  it('accepts the root and a folder in it', () => {
    expect(isInside(root, root)).toBe(true)
    expect(isInside(root, path.join(root, 'docs'))).toBe(true)
  })

  it('refuses a folder beside or above it', () => {
    expect(isInside(root, path.resolve('copy', 'elsewhere'))).toBe(false)
    expect(isInside(root, path.resolve('copy', 'site-2'))).toBe(false)
    expect(isInside(root, path.dirname(root))).toBe(false)
  })
})

describe('zeroDurations', () => {
  it('zeroes each pipeline duration without changing the input', () => {
    const input = [report([], { pipeline: [{ run: 'x', duration: 812 }] })]
    const out = zeroDurations(input)
    expect(out[0].pipeline[0]).toEqual({ run: 'x', duration: 0 })
    expect(input[0].pipeline[0].duration).toBe(812)
  })
})

describe('reportLine', () => {
  it('names the counts a person compares', () => {
    expect(reportLine(report([['docs/index.html', 'a']]))).toBe(
      'docs: ok=true pages=1 failures=0 links.broken=0 audit.findings=0',
    )
  })
})

describe('compareHashes', () => {
  it('lists changed, added and removed pages by output path', () => {
    const result = compareHashes(
      [
        report([
          ['docs/a.html', '1'],
          ['docs/b.html', '2'],
          ['docs/gone.html', '3'],
        ]),
      ],
      [
        report([
          ['docs/a.html', '1'],
          ['docs/b.html', '9'],
          ['docs/new.html', '4'],
        ]),
      ],
    )
    expect(result).toEqual({
      before: 3,
      after: 3,
      changed: ['docs/b.html'],
      added: ['docs/new.html'],
      removed: ['docs/gone.html'],
    })
  })

  it('counts a null hash as changed, never the same', () => {
    expect(
      compareHashes(
        [report([['docs/a.html', null]])],
        [report([['docs/a.html', null]])],
      ).changed,
    ).toEqual(['docs/a.html'])
  })

  // The rule `diffReports` uses, not a copy of it: a page skipped with
  // `generate: false` on both sides is the same.
  it('counts a page skipped on both sides as the same', () => {
    const skipped = {
      pages: [
        { buildTo: 'docs/hidden.html', hash: null, skipped: true },
        { buildTo: 'docs/failed.html', hash: null, skipped: false },
      ],
    }
    expect(compareHashes([skipped], [skipped]).changed).toEqual([
      'docs/failed.html',
    ])
  })

  it('never lets a skipped page hide the written page that shares its path', () => {
    const at = (hash) => ({
      pages: [
        { buildTo: 'docs/about.html', hash, skipped: false },
        { buildTo: 'docs/about.html', hash: null, skipped: true },
      ],
    })
    expect(compareHashes([at('aaa')], [at('bbb')]).changed).toEqual([
      'docs/about.html',
    ])
  })
})

describe('compareReports', () => {
  const pages = [
    ['docs/index.html', 'h1'],
    ['docs/about/index.html', 'h2'],
  ]

  it('finds nothing in two equal reports, whatever their pipeline durations', () => {
    const result = compareReports(
      [report(pages, { pipeline: [{ run: 'tw', duration: 100 }] })],
      [report(pages, { pipeline: [{ run: 'tw', duration: 250 }] })],
    )
    expect(result.differs).toBe(false)
    expect(result.formatted).toEqual(['docs\n  = 2 unchanged'])
  })

  it('differs when a page hash moves', () => {
    const result = compareReports(
      [report(pages)],
      [
        report([
          ['docs/index.html', 'h1'],
          ['docs/about/index.html', 'CHANGED'],
        ]),
      ],
    )
    expect(result.differs).toBe(true)
    expect(result.hashes.changed).toEqual(['docs/about/index.html'])
    expect(result.formatted[0]).toContain('~ docs/about/index.html')
  })

  // diffReports never reads the audit: every page the same and one finding
  // more is still a change in what the site is told.
  it('differs when only a summary count moves', () => {
    const result = compareReports(
      [report(pages)],
      [report(pages, { audit: { findings: [{ code: 'x' }] } })],
    )
    expect(result.diffs[0].changed).toEqual([])
    expect(result.linesDiffer).toBe(true)
    expect(result.differs).toBe(true)
  })

  it('differs when an asset moves with every page the same', () => {
    const result = compareReports(
      [report(pages, { assets: [{ source: 'css/a.css', target: 'a.1.css' }] })],
      [report(pages, { assets: [{ source: 'css/a.css', target: 'a.2.css' }] })],
    )
    expect(result.differs).toBe(true)
  })

  // diffReports ignores a base report with no partner; the fleet check must
  // not, or a build folder the branch stopped writing goes unnoticed.
  it('differs when the branch built a folder fewer', () => {
    const result = compareReports(
      [report(pages), report([], { buildDir: 'archive' })],
      [report(pages)],
    )
    expect(result.foldersDiffer).toBe(true)
    expect(result.differs).toBe(true)
  })

  // diffReports pairs reports by build folder; the whole comparison must too,
  // or two engines that print a multi-folder site's reports in another order
  // differ with nothing changed.
  it('pairs the whole reports by build folder, not by the order printed', () => {
    const docs = report(pages)
    const archive = report([], { buildDir: 'archive' })
    const result = compareReports([docs, archive], [archive, docs])
    expect(result.whole).toEqual([])
    expect(result.differs).toBe(false)
  })

  // Every reading above passes this pair: same pages, assets and counts. Only
  // the whole comparison sees that the finding now says something else.
  it('differs when only a finding’s text moves, and says where', () => {
    const finding = (message) => ({
      audit: { findings: [{ code: 'x', message }] },
    })
    const result = compareReports(
      [report(pages, finding('old words'))],
      [report(pages, finding('new words'))],
    )
    expect(result.diffs.every((d) => d.changed.length === 0)).toBe(true)
    expect(result.linesDiffer).toBe(false)
    expect(result.whole).toEqual([
      '[0].audit.findings[0].message: "old words" vs "new words"',
    ])
    expect(result.differs).toBe(true)
  })

  it('sets aside the build’s and each pipeline step’s duration, and nothing else', () => {
    const timed = (duration, step) =>
      report(pages, { duration, pipeline: [{ name: 'tw', duration: step }] })
    expect(compareReports([timed(10, 100)], [timed(99, 250)]).whole).toEqual([])
    const named = (duration) => report(pages, { notes: [{ duration }] })
    expect(compareReports([named('1s')], [named('2s')]).whole).toEqual([
      '[0].notes[0].duration: "1s" vs "2s"',
    ])
  })

  it('names a key only one side has', () => {
    const result = compareReports(
      [report(pages)],
      [report(pages, { extra: true })],
    )
    expect(result.whole).toEqual(['[0].extra: missing vs true'])
  })
})

describe('settledOrder', () => {
  // The stack holds pages in the order their models resolved, so two runs of
  // one engine can list the same pages in another order (Copilot, PR #105).
  it('compares the same pages and failures in another order as equal', () => {
    const a = { buildTo: 'docs/a.html', hash: 'h1' }
    const b = { buildTo: 'docs/b.html', hash: 'h2' }
    const fa = { buildTo: 'docs/x.html', message: 'one' }
    const fb = { buildTo: 'docs/y.html', message: 'two' }
    const result = compareReports(
      [{ ...report([]), pages: [a, b], failures: [fa, fb] }],
      [{ ...report([]), pages: [b, a], failures: [fb, fa] }],
    )
    expect(result.whole).toEqual([])
    expect(result.differs).toBe(false)
  })

  it('keeps the order of every other list', () => {
    const steps = (names) => ({
      ...report([]),
      pipeline: names.map((name) => ({ name, duration: 0 })),
    })
    expect(settledOrder(steps(['b', 'a'])).pipeline.map((s) => s.name)).toEqual(
      ['b', 'a'],
    )
    expect(
      compareReports([steps(['a', 'b'])], [steps(['b', 'a'])]).whole,
    ).not.toEqual([])
  })
})

describe('removeEnvFiles', () => {
  // A CMS site's .env is copied into the kept out-folder twice (site/ and
  // site-pristine/); it must not stay there once the run is over.
  it('deletes every env file at the top of each folder, keeping the templates', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-env-'))
    try {
      const site = path.join(root, 'site')
      const pristine = path.join(root, 'site-pristine')
      for (const dir of [site, pristine]) {
        fs.mkdirSync(path.join(dir, 'src'), { recursive: true })
        fs.writeFileSync(path.join(dir, '.env'), 'ORCHARD_SECRET=x')
        fs.writeFileSync(path.join(dir, '.env.example'), 'ORCHARD_SECRET=')
        fs.writeFileSync(path.join(dir, 'src', 'page.hbs'), 'kept')
      }
      fs.writeFileSync(path.join(site, '.env.local'), 'TOKEN=y')

      const removed = removeEnvFiles([site, pristine, path.join(root, 'gone')])

      expect(removed.map((f) => path.relative(root, f)).sort()).toEqual(
        [
          path.join('site', '.env'),
          path.join('site', '.env.local'),
          path.join('site-pristine', '.env'),
        ].sort(),
      )
      for (const dir of [site, pristine]) {
        expect(fs.existsSync(path.join(dir, '.env'))).toBe(false)
        expect(fs.existsSync(path.join(dir, '.env.example'))).toBe(true)
        expect(fs.existsSync(path.join(dir, 'src', 'page.hbs'))).toBe(true)
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  // A junction needs no privilege on Windows and is a plain symlink elsewhere.
  it('never reaches through a folder that is itself a link', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-env-'))
    try {
      const real = path.join(root, 'real-site')
      fs.mkdirSync(real)
      fs.writeFileSync(path.join(real, '.env'), 'ORCHARD_SECRET=x')
      const link = path.join(root, 'site')
      fs.symlinkSync(real, link, 'junction')

      expect(removeEnvFiles([link])).toEqual([])
      expect(fs.existsSync(path.join(real, '.env'))).toBe(true)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it('removes a .env link, dangling or not, without following it', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-env-'))
    try {
      const site = path.join(root, 'site')
      const other = path.join(root, 'other')
      fs.mkdirSync(site)
      fs.mkdirSync(other)
      fs.writeFileSync(path.join(other, 'kept'), 'x')
      fs.symlinkSync(
        path.join(root, 'missing'),
        path.join(site, '.env'),
        'junction',
      )
      fs.symlinkSync(other, path.join(site, '.env.local'), 'junction')

      const removed = removeEnvFiles([site])

      expect(removed.map((f) => path.basename(f)).sort()).toEqual([
        '.env',
        '.env.local',
      ])
      expect(fs.readdirSync(site)).toEqual([])
      expect(fs.existsSync(path.join(other, 'kept'))).toBe(true)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('resetSite', () => {
  it('puts the copy back as it was before a side ran, keeping node_modules', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-reset-'))
    try {
      const site = path.join(root, 'site')
      const pristine = path.join(root, 'pristine')
      fs.mkdirSync(path.join(site, 'node_modules', 'kiss-ssg'), {
        recursive: true,
      })
      fs.mkdirSync(path.join(site, 'src'))
      fs.writeFileSync(path.join(site, 'src', 'page.hbs'), 'as committed')
      fs.cpSync(site, pristine, {
        recursive: true,
        filter: (src) => path.basename(src) !== 'node_modules',
      })
      // What a side's check and build leave behind.
      fs.mkdirSync(path.join(site, '.image-cache'))
      fs.writeFileSync(path.join(site, '.image-cache', 'v.webp'), 'encoded')
      fs.writeFileSync(path.join(site, 'src', 'page.hbs'), 'changed')
      fs.writeFileSync(path.join(site, 'node_modules', 'kiss-ssg', 'x'), 'kept')

      resetSite(site, pristine)

      expect(fs.existsSync(path.join(site, '.image-cache'))).toBe(false)
      expect(fs.readFileSync(path.join(site, 'src', 'page.hbs'), 'utf8')).toBe(
        'as committed',
      )
      expect(
        fs.readFileSync(
          path.join(site, 'node_modules', 'kiss-ssg', 'x'),
          'utf8',
        ),
      ).toBe('kept')
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('compareWhole', () => {
  it('stops at the limit', () => {
    const many = (v) => [{ list: Array.from({ length: 50 }, () => v) }]
    expect(compareWhole(many(1), many(2), 5)).toHaveLength(5)
  })

  it('compares a value and an object of a different kind at the path', () => {
    expect(compareWhole([{ a: null }], [{ a: {} }])).toEqual([
      '[0].a: null vs {}',
    ])
    expect(compareWhole([{ a: [] }], [{ a: {} }])).toEqual(['[0].a: [] vs {}'])
  })
})

describe('compareFolders', () => {
  it('finds nothing in two identical folders', () => {
    const a = files([
      ['docs/index.html', '<p>hi</p>'],
      ['docs/a.css', 'p{}'],
    ])
    const result = compareFolders(a, new Map(a), '2.13.0', '2.14.0')
    expect(result).toMatchObject({
      countA: 2,
      countB: 2,
      onlyA: [],
      onlyB: [],
      bytes: [],
      beyondVersion: [],
      differs: false,
    })
  })

  it('sets aside a difference that is only the engine version', () => {
    const result = compareFolders(
      files([['docs/kiss-consent.js', '/* kiss-ssg 2.13.0 */x']]),
      files([['docs/kiss-consent.js', '/* kiss-ssg 2.14.0 */x']]),
      '2.13.0',
      '2.14.0',
    )
    expect(result.bytes).toEqual(['docs/kiss-consent.js'])
    expect(result.beyondVersion).toEqual([])
    expect(result.differs).toBe(false)
  })

  it('reports a difference beyond the version, with where it starts', () => {
    const result = compareFolders(
      files([['docs/index.html', 'v2.13.0 <p>old</p>']]),
      files([['docs/index.html', 'v2.14.0 <p>new</p>']]),
      '2.13.0',
      '2.14.0',
    )
    expect(result.differs).toBe(true)
    expect(result.beyondVersion).toHaveLength(1)
    expect(result.beyondVersion[0]).toMatchObject({
      file: 'docs/index.html',
      at: 'v<version> <p>'.length,
    })
  })

  it('lists files only one build wrote', () => {
    const result = compareFolders(
      files([
        ['docs/a.html', 'a'],
        ['docs/old.html', 'o'],
      ]),
      files([
        ['docs/a.html', 'a'],
        ['docs/new.html', 'n'],
      ]),
      '1',
      '1',
    )
    expect(result.onlyA).toEqual(['docs/old.html'])
    expect(result.onlyB).toEqual(['docs/new.html'])
    expect(result.differs).toBe(true)
  })

  // Two different invalid utf8 sequences both decode to U+FFFD; read as utf8,
  // two different images would compare equal after the substitution.
  it('never calls two different binaries equal', () => {
    const result = compareFolders(
      new Map([['docs/a.png', Buffer.from([0xff, 0x01])]]),
      new Map([['docs/a.png', Buffer.from([0xfe, 0x01])]]),
      '2.13.0',
      '2.14.0',
    )
    expect(result.beyondVersion.map((d) => d.file)).toEqual(['docs/a.png'])
  })
})

describe('exitCodeFor', () => {
  it('is 0 only when neither comparison differs', () => {
    expect(exitCodeFor({ differs: false }, { differs: false })).toBe(0)
    expect(exitCodeFor({ differs: true }, { differs: false })).toBe(1)
    expect(exitCodeFor({ differs: false }, { differs: true })).toBe(1)
  })
})

describe('buildArgs', () => {
  const bin = 'node_modules/kiss-ssg/bin/kiss-ssg.js'

  it('runs the script itself under node', () => {
    expect(buildArgs('node', bin, ['router.js', 'production'])).toEqual([
      'router.js',
      'production',
    ])
  })

  it('runs the installed command, with the script and its arguments, under command', () => {
    expect(buildArgs('command', bin, ['router.js', 'production'])).toEqual([
      bin,
      'build',
      'router.js',
      'production',
    ])
  })
})

describe('exitCodeFor, build exit codes', () => {
  const same = { differs: false }
  const built = (base, branch) => ({
    base: { status: base },
    branch: { status: branch },
  })

  it('fails when the two builds exited differently, though nothing else differs', () => {
    expect(exitCodeFor(same, same, built(0, 1))).toBe(1)
    expect(exitCodeFor(same, same, built(1, 0))).toBe(1)
    expect(exitCodeFor(same, same, built(0, null))).toBe(1)
  })

  it('passes when both exited the same way, success or failure', () => {
    expect(exitCodeFor(same, same, built(0, 0))).toBe(0)
    expect(exitCodeFor(same, same, built(1, 1))).toBe(0)
  })

  it('says both codes and how each side was built in the summary', () => {
    const pages = [['docs/index.html', 'h']]
    const input = {
      site: 's',
      base: { ref: 'main', sha: 'abcdef0123', version: '2.17.0' },
      branch: { ref: 'HEAD', sha: '1234567890', version: '2.18.0' },
      reports: compareReports([report(pages)], [report(pages)]),
      folders: compareFolders(files([]), files([]), '2.17.0', '2.18.0'),
    }
    const text = summaryLines({
      ...input,
      builds: {
        base: { via: 'node', status: 0 },
        branch: { via: 'command', status: 1 },
      },
    })
    expect(text).toContain('DIFFERS.')
    expect(text).toContain(
      '- Builds: base by node exit 0, branch by command exit 1, DIFFER.',
    )
  })
})

describe('summaryLines', () => {
  it('says what was compared and what differed, in pasteable lines', () => {
    const pages = [['docs/index.html', 'h']]
    const text = summaryLines({
      site: 'a1k9training',
      base: { ref: 'main', sha: 'abcdef0123', version: '2.13.2' },
      branch: { ref: 'HEAD', sha: '1234567890', version: '2.14.0' },
      reports: compareReports([report(pages)], [report(pages)]),
      folders: compareFolders(
        files([['docs/index.html', '2.13.2']]),
        files([['docs/index.html', '2.14.0']]),
        '2.13.2',
        '2.14.0',
      ),
    })
    expect(text.split('\n')[0]).toBe(
      'Fleet check: a1k9training, main (abcdef0, 2.13.2) against HEAD (1234567, 2.14.0): identical.',
    )
    expect(text).toContain(
      '1 differ as bytes, 0 still differ with the version string taken out',
    )
  })

  it('names the site’s source and what each side reached, and a side that built nothing', () => {
    const pages = [['docs/index.html', 'h']]
    const none = {
      pages: 0,
      purge: 0,
      images: 0,
      encoded: 0,
      packages: 0,
      consent: false,
    }
    const text = summaryLines({
      site: 'a1k9training',
      base: { ref: 'main', sha: 'abcdef0123', version: '2.13.2' },
      branch: { ref: 'HEAD', sha: '1234567890', version: '2.14.0' },
      reports: compareReports([report(pages)], [report(pages)]),
      folders: compareFolders(new Map(), new Map(), '2.13.2', '2.14.0'),
      source: 'git clone --local, master at 1a2b3c4',
      reach: {
        base: { ...none, pages: 20, purge: 1, images: 34 },
        branch: none,
      },
    })
    expect(text).toContain(
      '- Site source: git clone --local, master at 1a2b3c4.',
    )
    expect(text).toContain(
      '- Reached: base 20 page(s); purge (1 stylesheet(s)), {{image}} (34 variant(s), all from the cache: no encode); branch 0 page(s); none of purge, {{image}}, packages, consent, redirects, cache headers. The two sides reached different features: DIFFERS.',
    )
    expect(text.split('\n')[0]).toMatch(/: DIFFERS\.$/)
  })

  it('says a side with no page is not evidence when both reached the same', () => {
    const none = {
      pages: 0,
      purge: 0,
      images: 0,
      encoded: 0,
      packages: 0,
      consent: false,
    }
    const text = summaryLines({
      site: 's',
      base: { ref: 'main', sha: 'abcdef0123', version: '2.13.2' },
      branch: { ref: 'HEAD', sha: '1234567890', version: '2.14.0' },
      reports: compareReports([], []),
      folders: compareFolders(new Map(), new Map(), '2.13.2', '2.14.0'),
      reach: { base: none, branch: { ...none } },
    })
    expect(text).toContain('A side built no page: not evidence.')
  })
})

describe('the command line', () => {
  it('loads and answers --help without running anything', () => {
    const r = spawnSync(process.execPath, [script, '--help'], {
      encoding: 'utf8',
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('--base <ref>')
  })

  it('exits 2 on a usage error, never 1, which means "differs"', () => {
    const r = spawnSync(process.execPath, [script, 'site'], {
      encoding: 'utf8',
    })
    expect(r.status).toBe(2)
    expect(r.stderr).toContain('--base <ref> is required')
  })

  // The run stops before any build (no package.json, so no entry point), but
  // after the copy and the cleanup: the copy must be of the real folder, never
  // the link itself, or the cleanup deletes the real site's .env.
  it('copies a site named through a link as a real folder, leaving its .env alone', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-link-'))
    try {
      const real = path.join(root, 'real-site')
      fs.mkdirSync(real)
      fs.writeFileSync(path.join(real, '.env'), 'ORCHARD_SECRET=x')
      const link = path.join(root, 'link-site')
      fs.symlinkSync(real, link, 'junction')
      const out = path.join(root, 'out')

      const r = spawnSync(
        process.execPath,
        [script, link, '--base', 'HEAD', '--out', out],
        { encoding: 'utf8' },
      )

      expect(r.stderr).toContain('could not tell how')
      expect(fs.lstatSync(path.join(out, 'site')).isSymbolicLink()).toBe(false)
      expect(fs.existsSync(path.join(out, 'site', '.env'))).toBe(false)
      expect(fs.existsSync(path.join(real, '.env'))).toBe(true)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})
