import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'fs-extra'
import Kiss, {
  renderFirebaseRedirects,
  renderRedirects,
} from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { writeRoot } from '../../lib/staging.js'
import { makeSite } from '../helpers/site.js'
import { stateOf } from '../helpers/state.js'
import { replaySession } from '../../lib/rebuild.js'
import fsp from 'node:fs/promises'

let site
/** @type {any[]} */
let instances = []
afterEach(async () => {
  for (const kiss of instances) await kiss.close()
  if (site) await site.cleanup()
  vi.unstubAllEnvs()
  site = null
  instances = []
})

// Tracks every instance a test builds, so a test that records and then rebuilds
// still tears both of them down.
const track = (kiss) => {
  instances.push(kiss)
  return kiss
}
const last = () => instances[instances.length - 1]

const FILES = {
  'src/pages/index.hbs': 'home',
  'src/pages/about.hbs': 'about',
  'src/pages/post.hbs': '{{model.title}}',
  'src/models/posts/a.json': {
    title: 'Ay',
    slug: 'ay',
    // The record carries the alias. The `.pages()` registration below does not
    // — and carries one of its own that must never reach an item.
    aliases: ['/news/2024/ay.html?utm=1'],
  },
  'src/models/posts/b.json': { title: 'Bee', slug: 'bee' },
}

const buildSite = async ({ over = {}, aliases, onKiss } = {}) => {
  site = await makeSite(FILES)
  const kiss = track(
    new Kiss({
      folders: site.folders,
      siteUrl: 'https://e.com',
      logger: silentLogger,
      // This file is about `_redirects`, so it names the host that reads it.
      // Since the IR became the default that is no longer implicit — which is
      // the point of the change: a site states where it deploys.
      redirects: { format: 'netlify' },
      ...over,
    }),
  )
  onKiss?.(kiss)
  kiss
    .page({ view: 'index.hbs' })
    .page({ view: 'about.hbs', aliases: aliases ?? ['/about-us/', '/team'] })
    .pages({
      view: 'post.hbs',
      model: 'posts',
      path: 'blog',
      controller: ({ model }) => ({ slug: model.slug }),
      aliases: ['/never-inherited'],
    })
    .generate()
  await kiss.complete()
  return kiss
}

describe('_redirects, written from page aliases', () => {
  it('writes one 301 per alias, sorted, and never inherits a .pages() alias', async () => {
    await buildSite()

    // Exactly these lines: the two from `.page()`, and the one the *record*
    // carried. `/never-inherited` was on the `.pages()` registration and
    // belongs to no page; `bee` has no alias and contributes nothing.
    expect(await site.read('public/_redirects')).toBe(
      [
        '/about-us/ /about 301',
        '/news/2024/ay.html /blog/ay 301',
        '/team /about 301',
      ].join('\n') + '\n',
    )
    expect(await site.read('public/_redirects')).not.toContain(
      'never-inherited',
    )
    expect(last().report().redirects).toEqual({
      file: `${site.build}/_redirects`,
      aliases: 3,
      removed: [],
      collisions: [],
      moved: [],
      // The portable fact beside the vendor encoding of it: the same three
      // rules `_redirects` carries, as data a site on another host can use.
      rules: [
        { from: '/about-us/', to: '/about' },
        { from: '/news/2024/ay.html', to: '/blog/ay' },
        { from: '/team', to: '/about' },
      ],
      json: `${site.build}/redirects.json`,
      formats: ['netlify'],
      files: [`${site.build}/redirects.json`, `${site.build}/_redirects`],
      dropped: [],
    })
  })

  it('targets the path the sitemap lists, for an index page as well as a file page', async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/courses/index.hbs': 'courses',
    })
    const kiss = track(
      new Kiss({
        folders: site.folders,
        siteUrl: 'https://e.com',
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .page({ view: 'index.hbs', aliases: ['/home.html'] })
      .page({ view: 'courses/index.hbs', aliases: ['/training'] })
      .generate()
      .sitemap()
    await kiss.complete()

    // `/courses/` and `/`, never `/courses/index` or `/index` — the two shapes
    // a naive `toCanonicalPath` gets wrong, and both 404 on Netlify.
    expect(await site.read('public/_redirects')).toBe(
      '/home.html / 301\n/training /courses/ 301\n',
    )
    const sitemap = await site.read('public/sitemap.xml')
    expect(sitemap).toContain('<loc>https://e.com/courses/</loc>')
    expect(sitemap).toContain('<loc>https://e.com/</loc>')
  })

  it('writes the same bytes twice, and is written before the atomic swap', async () => {
    // The ordering property, probed where it is decided: at the moment the
    // staged folder is swapped in, `_redirects` has to be *inside* it. Written
    // any later and the site is live for a window with none of its redirects,
    // which is the one promise `'atomic'` makes.
    let stagedRedirects = null
    const rename = fsp.rename
    const swap = vi.spyOn(fsp, 'rename')
    await buildSite({
      over: { cleanBuild: 'atomic' },
      // The swap is the rename of the staging folder onto the build folder.
      onKiss: (kiss) => {
        const staging = stateOf(kiss).staging.stagingDir
        swap.mockImplementation(async (from, to) => {
          if (from === staging && stagedRedirects === null)
            stagedRedirects = await fs.pathExists(`${staging}/_redirects`)
          return rename(from, to)
        })
      },
    }).finally(() => swap.mockRestore())
    const first = await site.read('public/_redirects')
    const report = last().report()

    expect(stagedRedirects).toBe(true)
    // Promoted with the rest of the folder: the file is there, and the report
    // names the folder the site asked for rather than the staging sibling.
    expect(report.redirects.file).toBe(`${site.build}/_redirects`)
    expect(JSON.stringify(report)).not.toContain('kiss-staging')

    await site.cleanup()
    await buildSite({ over: { cleanBuild: 'atomic' } })
    expect(await site.read('public/_redirects')).toBe(first)
  })

  it('fails the build when _redirects cannot be written, and an atomic build keeps the old site', async () => {
    // A site whose aliases are lost is a site whose old URLs 404 — the loss the
    // aliases exist to prevent — so a `_redirects` that did not reach the disk
    // is a failure of the build, not an advisory. The write is made to fail
    // for real: a directory squats on the path inside the staging folder.
    site = await makeSite({ ...FILES, 'public/index.html': 'old' })
    const kiss = track(
      new Kiss({
        folders: site.folders,
        siteUrl: 'https://e.com',
        cleanBuild: 'atomic',
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
    kiss
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs', aliases: ['/team'] })
      // The squat has to land in the STAGING folder, which is exactly what
      // config no longer exposes — so the test reaches for the engine's own
      // write root rather than the folder the author named.
      .generate(() =>
        fs.ensureDirSync(`${writeRoot(stateOf(kiss))}/_redirects`),
      )

    const err = await kiss.complete().catch((e) => e)
    expect(err).toBeInstanceOf(AggregateError)
    expect(err.failures.map((f) => f.view)).toEqual(['<redirects>'])
    expect(kiss.report().ok).toBe(false)
    // Discarded, not promoted: the previous deployment is still what is served.
    expect(await site.read('public/index.html')).toBe('old')
    expect(await site.exists('public/_redirects')).toBe(false)
  })

  it('names the real build folder under check mode, having published nothing', async () => {
    vi.stubEnv('KISS_CHECK', '1')
    await buildSite()
    const report = last().report()

    expect(report.mode).toBe('check')
    expect(report.redirects.file).toBe(`${site.build}/_redirects`)
    expect(JSON.stringify(report)).not.toContain('kiss-staging')
    expect(await site.exists('public/_redirects')).toBe(false)
    expect(await site.exists('public')).toBe(false)
    // And no staging sibling either: `fs.outputFile` creates its parents, so a
    // write that happened after `discardStaging()` would *resurrect* the very
    // folder the check had just thrown away, beside the published output.
    expect(
      (await fs.readdir(site.root)).filter((name) => name.includes('.kiss-')),
    ).toEqual([])
  })

  it('is written again by a watch replay', async () => {
    await buildSite()
    await fs.remove(`${site.build}/_redirects`)

    // What an edited model or controller triggers: the whole site is replayed
    // from its registrations, and everything the build publishes is written
    // again — a replay that forgot this would publish a site with no redirects.
    await replaySession(stateOf(last()))

    expect(await site.exists('public/_redirects')).toBe(true)
    expect(last().report().redirects.file).toBe(`${site.build}/_redirects`)
  })

  it('reports null, and writes nothing, for a site with neither aliases nor a record', async () => {
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    const kiss = track(
      new Kiss({
        folders: site.folders,
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .scan()
      .generate()
    await kiss.complete()

    // `null` is "there was nothing to say", which is not the same as a verdict
    // of "no findings" — and no empty file is left behind.
    expect(kiss.report().redirects).toBeNull()
    expect(await site.exists('public/_redirects')).toBe(false)
  })

  it('reports an alias a live page already answers', async () => {
    const notices = []
    await buildSite({
      aliases: ['/about', '/index.html'],
      over: {
        logger: { ...silentLogger, notice: (msg) => notices.push(String(msg)) },
      },
    })

    // `/about` is the page's own canonical path and `/index.html` is a real
    // file: a non-forced rule at either source is silently skipped by the host.
    expect(last().report().redirects.collisions).toEqual([
      '/about',
      '/index.html',
    ])
    expect(notices).toContain('alias collides with a page: /about')
    // Advisory to the last: the build still passed.
    expect(last().report().ok).toBe(true)
  })
})

describe('the host format, and the upgrade it must not lose in silence', () => {
  // The error line names the configured format, so a throwing custom writer
  // is named as one. It printed the formats that ran, which only a write that
  // succeeded records: `[]` for every failure (/code-review, 2026-12-05).
  it('names the configured format when a writer throws', async () => {
    const errors = []
    await buildSite({
      over: {
        redirects: {
          format: [
            'netlify',
            () => {
              throw new Error('boom')
            },
          ],
        },
        logger: { ...silentLogger, error: (msg) => errors.push(String(msg)) },
      },
    }).catch(() => {})
    expect(errors).toContain(
      'Error writing redirects (config.redirects.format: ["netlify","custom"])',
    )
  })

  it('writes only the IR by default, and says so once', async () => {
    // v2.3 always wrote `_redirects`. Now the IR is the baseline and the host
    // encoding is opt-in, so a site upgrading with aliases and no `format`
    // would otherwise lose its redirects with nothing in the log — the exact
    // silent failure the format block was built to abolish, delivered by the
    // block itself.
    // A warning, not a notice: measured on a1k9training during the 2.5.0 fleet
    // upgrade, fourteen aliases and no format, and one cyan line was all that
    // stood between the site and fourteen live 404s on the next deploy.
    const warns = []
    const notices = []
    await buildSite({
      over: {
        redirects: undefined,
        logger: {
          ...silentLogger,
          warn: (msg) => warns.push(String(msg)),
          notice: (msg) => notices.push(String(msg)),
        },
      },
    })

    expect(await site.exists('public/redirects.json')).toBe(true)
    expect(await site.exists('public/_redirects')).toBe(false)
    expect(
      notices.filter((line) => line.includes('redirects.json only')),
    ).toEqual([])
    expect(warns).toContain(
      'aliases written to redirects.json only — set config.redirects.format' +
        " (e.g. 'netlify', 'firebase', or ['netlify','firebase']) to emit a file your host reads",
    )
    expect(last().report().redirects.formats).toEqual([])
  })

  it('stays silent when the site chose the IR deliberately', async () => {
    const notices = []
    await buildSite({
      over: {
        redirects: { format: 'none' },
        logger: { ...silentLogger, notice: (msg) => notices.push(String(msg)) },
      },
    })

    expect(await site.exists('public/redirects.json')).toBe(true)
    expect(
      notices.filter((line) => line.includes('redirects.json only')),
    ).toEqual([])
  })

  it('warns nobody when no page has an alias, whatever format says', async () => {
    // The operator's condition for the warning: only a site that would have a
    // redirect file to lose is told it is missing one. A guard, not a red-first
    // test — it pins the existing condition against the level change.
    const warns = []
    site = await makeSite({ 'src/pages/index.hbs': 'home' })
    const kiss = track(
      new Kiss({
        folders: site.folders,
        siteUrl: 'https://e.com',
        logger: { ...silentLogger, warn: (msg) => warns.push(String(msg)) },
      }),
    )
    kiss.page({ view: 'index.hbs' }).generate()
    await kiss.complete()

    expect(await site.exists('public/redirects.json')).toBe(false)
    expect(
      warns.filter((line) => line.includes('redirects.json only')),
    ).toEqual([])
  })

  it('emits both host files for a site that deploys to two hosts', async () => {
    await buildSite({
      over: { redirects: { format: ['netlify', 'firebase'] } },
    })

    expect(await site.read('public/_redirects')).toContain('/team /about 301')
    expect(
      JSON.parse(await site.read('public/redirects.firebase.json')).redirects,
    ).toContainEqual({ source: '/team', destination: '/about', type: 301 })
    const report = last().report().redirects
    expect(report.formats).toEqual(['netlify', 'firebase'])
    // `file` names the first host file; `files` is the complete list and the
    // authoritative one once more than one format runs.
    expect(report.file).toBe(`${site.build}/_redirects`)
    expect(report.files).toEqual([
      `${site.build}/redirects.json`,
      `${site.build}/_redirects`,
      `${site.build}/redirects.firebase.json`,
    ])
  })
})

describe('the renderers a custom writer builds on', () => {
  it('lets a writer compose a shipped encoding instead of reimplementing it', async () => {
    // The point of re-exporting them. Before this a site that needed a host
    // kiss does not encode had to write the encoding from scratch — and could
    // not copy ours, because the `exports` map makes `kiss-ssg/lib/…` an
    // ERR_PACKAGE_PATH_NOT_EXPORTED. Here the writer takes Netlify's exact
    // bytes and puts them somewhere else, and appends a rule of its own.
    await buildSite({
      over: {
        redirects: {
          format: (rules) => [
            {
              file: 'edge/_redirects',
              contents:
                renderRedirects(rules) +
                '/vendor/* https://cdn.example/:splat 200\n',
            },
            {
              file: 'hosting/redirects.json',
              contents: renderFirebaseRedirects(rules),
            },
          ],
        },
      },
    })

    const netlify = await site.read('public/edge/_redirects')
    // Identical to the built-in format's output, plus the site's own line —
    // which is the composition that was impossible before.
    expect(netlify).toContain('/about-us/ /about 301')
    expect(netlify).toContain('/team /about 301')
    expect(netlify.trim().split('\n').at(-1)).toBe(
      '/vendor/* https://cdn.example/:splat 200',
    )
    expect(
      JSON.parse(await site.read('public/hosting/redirects.json')).redirects,
    ).toContainEqual({ source: '/team', destination: '/about', type: 301 })
    // The IR is still the baseline underneath a custom writer.
    expect(await site.exists('public/redirects.json')).toBe(true)
    expect(last().report().redirects.formats).toEqual(['custom'])
  })
})

describe('the removed-without-a-redirect finding', () => {
  const record = () => vi.stubEnv('KISS_AIKB', '1')
  const stopRecording = () => vi.stubEnv('KISS_AIKB', '')

  // A site with a knowledge base, built once to record it and then rebuilt with
  // one page renamed — the rename the finding exists to catch.
  const recorded = async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/old-post.hbs': 'post',
    })
    record()
    const first = track(
      new Kiss({
        folders: { ...site.folders, aikb: `${site.root}/AIKB` },
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .scan()
      .generate()
    await first.complete()
    // The record is the baseline; the first build itself had nothing to
    // compare with, and no aliases.
    expect(await site.exists('AIKB/last-build.json')).toBe(true)
    expect(first.report().redirects).toBeNull()
    stopRecording()
  }

  const rebuildRenamed = async ({ aliases } = {}) => {
    await fs.remove(`${site.src}/pages/old-post.hbs`)
    await site.touch('src/pages/new-post.hbs', 'post')
    const kiss = track(
      new Kiss({
        folders: { ...site.folders, aikb: `${site.root}/AIKB` },
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
    kiss.page({ view: 'index.hbs' }).page({ view: 'new-post.hbs', aliases })
    kiss.generate()
    await kiss.complete()
    return kiss.report()
  }

  it('says nothing at all when a recorded site has not changed', async () => {
    await recorded()
    const kiss = track(
      new Kiss({
        folders: { ...site.folders, aikb: `${site.root}/AIKB` },
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .scan()
      .generate()
    await kiss.complete()

    // `null`, not an empty verdict — which is also what keeps two identical
    // records byte-identical: the first is written before there is a baseline
    // to read and the second after, and neither has anything to report.
    expect(kiss.report().redirects).toBeNull()
  })

  it('names the page the last record had and this build does not', async () => {
    await recorded()
    const report = await rebuildRenamed()

    expect(report.redirects).toEqual({
      file: null,
      aliases: 0,
      removed: ['/old-post.html'],
      collisions: [],
      moved: [],
      // No alias anywhere, so nothing was written and there is nothing to
      // hand over — the finding stands on its own.
      rules: [],
      json: null,
      formats: ['netlify'],
      files: [],
      dropped: [],
    })
    // The record is read, not `isRecorded()` — which `buildAikb()` has just
    // made true one line earlier on a site's very first record.
    expect(report.aikb.written).toBe(false)
  })

  it('says nothing once an alias covers it, and writes the redirect instead', async () => {
    await recorded()
    const report = await rebuildRenamed({ aliases: ['/old-post'] })

    expect(report.redirects).toEqual({
      file: `${site.build}/_redirects`,
      aliases: 1,
      removed: [],
      collisions: [],
      moved: [],
      rules: [{ from: '/old-post', to: '/new-post' }],
      json: `${site.build}/redirects.json`,
      formats: ['netlify'],
      files: [`${site.build}/redirects.json`, `${site.build}/_redirects`],
      dropped: [],
    })
    expect(await site.read('public/_redirects')).toBe(
      '/old-post /new-post 301\n',
    )
  })

  it('reads the baseline the last record wrote, not the one this build is writing', async () => {
    await recorded()
    // `kiss-ssg aikb` on a renamed site: the report is assembled *before*
    // `last-build.json` is replaced, so this build is measured against the
    // previous record rather than against itself — which would always be
    // empty, and the finding would never fire on the one run that matters.
    record()
    const report = await rebuildRenamed()

    expect(report.aikb.written).toBe(true)
    expect(report.redirects.removed).toEqual(['/old-post.html'])
    // ...and the record it just wrote carries the finding with it.
    const written = JSON.parse(await site.read('AIKB/last-build.json'))
    expect(written.redirects.removed).toEqual(['/old-post.html'])
  })

  it('treats a record it cannot parse as no baseline at all', async () => {
    await recorded()
    await site.touch('AIKB/last-build.json', '{ this is not json')

    const report = await rebuildRenamed()

    // No throw, no failure, and no finding invented out of an unreadable file.
    expect(report.ok).toBe(true)
    expect(report.redirects).toBeNull()
  })
})

describe('the moved-without-a-redirect finding', () => {
  const record = () => vi.stubEnv('KISS_AIKB', '1')
  const stopRecording = () => vi.stubEnv('KISS_AIKB', '')

  const folders = () => ({ ...site.folders, aikb: `${site.root}/AIKB` })

  // One page recorded at `/about.html`, under the id its view gives it. The
  // rename that follows moves the *file* and leaves the identity alone, which
  // is the only kind of rename this finding can see.
  const recorded = async () => {
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/about.hbs': 'about',
    })
    record()
    const first = track(
      new Kiss({
        folders: folders(),
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs' })
      .generate()
    await first.complete()
    expect(first.report().redirects).toBeNull()
    stopRecording()
  }

  const rebuildMoved = async ({ aliases, notices } = {}) => {
    const kiss = track(
      new Kiss({
        folders: folders(),
        logger: notices
          ? { ...silentLogger, notice: (msg) => notices.push(String(msg)) }
          : silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
    kiss
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs', path: 'company', aliases })
      .generate()
    await kiss.complete()
    return kiss.report()
  }

  it('names the page that moved, with its id, and does not also call it removed', async () => {
    const notices = []
    await recorded()
    const report = await rebuildMoved({ notices })

    expect(report.redirects).toEqual({
      file: null,
      aliases: 0,
      removed: [],
      collisions: [],
      moved: [{ id: 'about', from: '/about.html', to: '/company/about.html' }],
      rules: [],
      json: null,
      formats: ['netlify'],
      files: [],
      dropped: [],
    })
    // The notice carries the fix, because the fix is one line of the page's
    // own registration.
    expect(notices).toContain(
      'moved without redirect: /about.html -> /company/about.html (about) — add "/about.html" to that page\'s aliases',
    )
    // Advisory: the build still passed.
    expect(report.ok).toBe(true)
  })

  it('says nothing once the alias is there', async () => {
    await recorded()
    const report = await rebuildMoved({ aliases: ['/about'] })

    expect(report.redirects.moved).toEqual([])
    expect(report.redirects.removed).toEqual([])
    expect(await site.read('public/_redirects')).toBe(
      '/about /company/about 301\n',
    )
  })

  it('lists a dropped alias in the report, with its page and a reason, even when no rule survives', async () => {
    site = await makeSite({ 'src/pages/about.hbs': 'about' })
    const warns = []
    const kiss = track(
      new Kiss({
        folders: site.folders,
        logger: { ...silentLogger, warn: (m) => warns.push(String(m)) },
        redirects: { format: 'netlify' },
      }),
    )
    kiss.page({
      view: 'about.hbs',
      aliases: ['/team/*', '/a b', '?utm=1', ''],
    })
    await kiss.generate().complete()

    // Not `null`: the dropped aliases are the only thing the block has to say.
    expect(kiss.report().redirects.aliases).toBe(0)
    expect(kiss.report().redirects.dropped).toEqual([
      { alias: '/team/*', page: 'about.hbs', reason: 'pattern' },
      { alias: '/a b', page: 'about.hbs', reason: 'whitespace' },
      { alias: '?utm=1', page: 'about.hbs', reason: 'query-only' },
    ])
    expect(warns).toHaveLength(3)
  })

  it('reports a move even when the site has no aliases at all', async () => {
    await recorded()
    const report = await rebuildMoved()

    // The `null` short-circuit is "no rules and no findings" — a move on its
    // own is a finding, and a site with no alias anywhere must still hear it.
    expect(report.redirects).not.toBeNull()
    expect(report.redirects.aliases).toBe(0)
    // And the move is the only thing holding it open: nothing was removed and
    // nothing collided.
    expect(report.redirects.removed).toEqual([])
    expect(report.redirects.collisions).toEqual([])
    expect(report.redirects.moved).toHaveLength(1)
  })

  it('names an extension-less page by its served URL, which is the alias that silences it', async () => {
    // The shape every blog on this engine has, and the one the finding was
    // wrong about: the page is `about/index.html` on disk and `/about/` to a
    // reader. A finding that named the file would recommend an alias no
    // browser ever requested — and `_redirects` sources are URLs.
    site = await makeSite({
      'src/pages/index.hbs': 'home',
      'src/pages/about.hbs': 'about',
    })
    record()
    const first = track(
      new Kiss({
        folders: folders(),
        extensionLess: true,
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs' })
      .generate()
    await first.complete()
    stopRecording()

    const moved = async (aliases) => {
      const kiss = track(
        new Kiss({
          folders: folders(),
          extensionLess: true,
          logger: silentLogger,
          redirects: { format: 'netlify' },
        }),
      )
      kiss
        .page({ view: 'index.hbs' })
        .page({ view: 'about.hbs', path: 'company', aliases })
        .generate()
      await kiss.complete()
      return kiss.report()
    }

    expect((await moved()).redirects.moved).toEqual([
      { id: 'about', from: '/about/', to: '/company/about/' },
    ])
    // The alias the notice asked for, verbatim — and it silences the finding
    // and writes the rule.
    expect((await moved(['/about/'])).redirects.moved).toEqual([])
    expect(await site.read('public/_redirects')).toBe(
      '/about/ /company/about/ 301\n',
    )
  })

  it('reports null for a recorded site with no alias, no removal and no move', async () => {
    await recorded()
    const kiss = track(
      new Kiss({
        folders: folders(),
        logger: silentLogger,
        redirects: { format: 'netlify' },
      }),
    )
      .page({ view: 'index.hbs' })
      .page({ view: 'about.hbs' })
      .generate()
    await kiss.complete()

    expect(kiss.report().redirects).toBeNull()
  })
})

// The stale warning must not name a site's own `_redirects`: the asset copy
// writes it into the build each time and claims it, so it is this build's.
// Built twice into one kept folder, because the second copy lands on a file
// that is already there.
describe('the redirect stale warning and a site-owned _redirects', () => {
  it('names nothing across two builds into one kept folder', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<p>home</p>',
      'src/assets/_redirects': '/hand-written /x 301\n',
    })
    for (const _round of [1, 2]) {
      const warnings = []
      const kiss = track(
        new Kiss({
          folders: site.folders,
          cleanBuild: false,
          host: 'netlify',
          logger: {
            ...silentLogger,
            warn: (...a) => warnings.push(a.join(' ')),
          },
        })
          .scan()
          .generate(),
      )
      await kiss.complete()
      expect(warnings.filter((line) => line.startsWith('redirects:'))).toEqual(
        [],
      )
      expect(await site.read('public/_redirects')).toBe(
        '/hand-written /x 301\n',
      )
    }
  })

  it('names the _redirects an earlier build wrote once the aliases are gone', async () => {
    site = await makeSite({
      'src/pages/index.hbs': '<p>home</p>',
      'src/pages/about.hbs': '<p>about</p>',
    })
    const build = async (aliases) => {
      const warnings = []
      const kiss = track(
        new Kiss({
          folders: site.folders,
          cleanBuild: false,
          host: 'netlify',
          logger: {
            ...silentLogger,
            warn: (...a) => warnings.push(a.join(' ')),
          },
        })
          .page({ view: 'index.hbs' })
          .page({ view: 'about.hbs', aliases })
          .generate(),
      )
      await kiss.complete()
      return warnings.filter((line) => line.startsWith('redirects:'))
    }
    expect(await build(['/old'])).toEqual([])
    const [warning] = await build([])
    expect(warning).toMatch(
      /^redirects: the build folder still has redirects\.json, _redirects, from an earlier build/,
    )
  })
})
