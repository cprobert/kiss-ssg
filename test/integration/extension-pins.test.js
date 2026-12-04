import { describe, it, expect, afterEach, vi } from 'vitest'

// The dev pin checks a warning, not serving: a real server would bind
// 127.0.0.1:3001 and fail beside the docs preview.
vi.mock('../../lib/dev-server.js', () => ({
  startDevServer: () => ({
    ready: Promise.resolve(),
    close: async () => {},
    refresh: () => {},
  }),
}))
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import { buildReport, formatReport } from '../../lib/build-report.js'

// What a site can observe that moving consent, embeds and `{{image}}` behind
// the extension contract must not change (planning/plans/
// 2026-12-02-extension-contract.md, the 2026-12-03 consent section). Each
// passes on the base by design: a pin proves nothing until it has been seen
// to fail under a scratch edit.

let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  if (site) await site.cleanup()
  site = null
  kiss = null
})

describe('the report sections an extension will fill', () => {
  const staging = './public.kiss-staging-1-abc'
  const failed = [
    { view: 'x.hbs', buildTo: './public/x.html', error: new Error('no') },
  ]
  const packages = [
    {
      id: 'l1',
      format: 'imscp',
      file: `${staging}/packages/l1.imscp.zip`,
      title: 'Lesson one',
      hash: 'abc123',
      pages: [`${staging}/l1/index.html`],
      files: 4,
      bytes: 2048,
      outside: [
        {
          page: `${staging}/l1/index.html`,
          href: '../x/',
          reason: 'not in the package: …',
        },
      ],
    },
  ]
  const images = { requested: 2, variants: 6, encoded: 1, cached: 5 }
  const consent = {
    version: 3,
    banners: [{ hash: '0123456789ab', pages: [`${staging}/a.html`] }],
    categories: [],
    services: [
      { name: 'gtm', category: 'marketing', origins: [], cookies: [] },
    ],
    pagesWithoutHead: [],
  }

  it('maps packages on a failed build, and nulls consent and images', () => {
    const report = buildReport({
      buildDir: './public',
      stagingDir: staging,
      startedAt: 0,
      failures: failed,
      packages,
      consent,
      images,
    })
    expect(report.packages?.map((p) => [p.file, p.pages])).toEqual([
      ['./public/packages/l1.imscp.zip', ['./public/l1/index.html']],
    ])
    expect(report.consent).toBeNull()
    expect(report.images).toBeNull()
  })

  it('writes the packages lines, then third-party origins, then consent, last in the summary', () => {
    const report = buildReport({
      buildDir: './public',
      stagingDir: staging,
      startedAt: 0,
      packages,
      thirdParty: {
        siteUrl: null,
        pages: [],
        origins: ['https://a.example'],
      },
      consent,
      images,
    })
    const lines = formatReport(report).split('\n')
    expect(lines.slice(-4)).toEqual([
      '  package: ./public/packages/l1.imscp.zip (1 page, 4 files, 2.0 KB)',
      '  package outside: ./public/l1/index.html -> ../x/ (not in the package)',
      '  third-party origins (1): https://a.example',
      '  consent: version 3, banner 0123456789ab, 1 service',
    ])
  })
})

describe('the consent wiring check on a rendered page', () => {
  const FILES = {
    'src/pages/gated.hbs':
      '<html><head><title>G</title></head><body><script type="text/plain" data-kiss-service="maps" data-src="https://maps.example.com/x.js"></script></body></html>',
  }
  const run = async (dev) => {
    site = await makeSite(FILES)
    const warnings = []
    kiss = new Kiss({
      folders: site.folders,
      dev,
      logger: { ...silentLogger, warn: (...a) => warnings.push(a.join(' ')) },
    })
    kiss.page({ view: 'gated.hbs' }).generate()
    try {
      await kiss.complete()
      return { errors: [], warnings }
    } catch (err) {
      const errors = (err.errors ?? [err]).map((e) => String(e?.message ?? e))
      return { errors, warnings }
    }
  }

  const MESSAGE =
    'consent: the page gates maps but has no {{consentHead}} — put it in <head>, after <meta charset> (gated.hbs)'

  it('fails the page in a build, word for word, with its view', async () => {
    const { errors } = await run(false)
    expect(errors).toEqual([MESSAGE])
  })

  it('warns in dev with the same words, and builds', async () => {
    const { errors, warnings } = await run(true)
    expect(errors).toEqual([])
    expect(warnings.filter((w) => w.startsWith('consent:'))).toEqual([MESSAGE])
  })
})

describe('the built-in helpers', () => {
  it('register in the order kiss.handlebars.helpers lists them', async () => {
    site = await makeSite({ 'src/pages/index.hbs': '<p>hi</p>' })
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    // Handlebars' own helpers first, then handlebars-layouts', then kiss's in
    // registration order. An override keeps its key's place: kiss's `lookup`
    // sits where Handlebars' was, and kiss's `{{embed}}` where layouts' was.
    expect(Object.keys(kiss.handlebars.helpers)).toEqual([
      'blockHelperMissing',
      'each',
      'helperMissing',
      'if',
      'unless',
      'log',
      'lookup',
      'with',
      'extend',
      'embed',
      'block',
      'content',
      'markdown',
      'sass',
      'offset',
      'stringify',
      'canonical',
      'absUrl',
      'asset',
      'link',
      'isActive',
      'env',
      'scormBridge',
      'consentHead',
      'consentBanner',
      'consentScript',
      'image',
      'consentSettings',
      'consentTable',
      'consentRecord',
    ])
  })
})
