import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'
import {
  AUDIT_PIN_FILES,
  AUDIT_PIN_CONFIG,
  pinnedSections,
} from '../helpers/audit-pin-site.js'

// The checks are about the build, not serving: no dev server here.
vi.mock('../../lib/dev-server.js', () => ({
  startDevServer: () => ({
    ready: Promise.resolve(),
    close: async () => {},
    refresh: () => {},
  }),
}))
const { default: Kiss } = await import('../helpers/kiss.js')

// What a site sees of the audit, whole: the `audit`, `thirdParty` and
// `consent` report sections and the `Audit:` log line, from one build that
// fires consent and non-consent checks alike. Moving the audit behind the
// extension contract, and consent's checks into a contribution (the contract
// plan's move 2, 2026-12-04), must leave every byte of it as it was. The
// expected value was recorded from the code before the move.
const EXPECTED = JSON.parse(
  fs.readFileSync(
    path.resolve(import.meta.dirname, '../fixtures/audit-pin.json'),
    'utf8',
  ),
)

let site
let kiss
afterEach(async () => {
  if (kiss) await kiss.close()
  if (site) await site.cleanup()
  site = null
  kiss = null
})

describe('the audit, as a site sees it', () => {
  it('reports the same sections and log line, word for word', async () => {
    site = await makeSite(AUDIT_PIN_FILES)
    const lines = []
    kiss = new Kiss({
      folders: site.folders,
      ...AUDIT_PIN_CONFIG,
      logger: { ...silentLogger, info: (...a) => lines.push(a.join(' ')) },
    })
    for (const view of ['index.hbs', 'cookies.hbs', 'privacy.hbs', 'blog.hbs'])
      kiss.page({ view })
    kiss.generate()
    await kiss.complete()
    expect({
      ...pinnedSections(kiss, site.build),
      auditLine: lines.find((line) => line.startsWith('Audit:')) ?? null,
    }).toEqual(EXPECTED)
  })

  // A page written as JSON is not HTML, and the per-page checks that read no
  // markup still run over it: today every written page gets the audit's facts.
  it('still runs id-slug-mismatch over a page written as JSON', async () => {
    site = await makeSite({ 'src/pages/data.hbs': '{"ok": true}' })
    kiss = new Kiss({ folders: site.folders, logger: silentLogger })
    kiss.page({ view: 'data.hbs', ext: 'json', slug: '-feed', id: '-feed' })
    kiss.generate()
    await kiss.complete()
    expect(
      kiss
        .report()
        .audit.findings.filter((f) => f.check === 'id-slug-mismatch'),
    ).toEqual([
      {
        check: 'id-slug-mismatch',
        page: `${site.build.replace(/\\/g, '/')}/feed.json`,
        detail: `id '-feed' ends in the slug as given; the page was written as 'feed'`,
      },
    ])
  })

  // With the audit turned off, the report still carries the third-party
  // origins and the consent record: they are read from the same page facts,
  // not from the audit's run.
  it('keeps thirdParty and consent with audit: false', async () => {
    site = await makeSite(AUDIT_PIN_FILES)
    kiss = new Kiss({
      folders: site.folders,
      ...AUDIT_PIN_CONFIG,
      audit: false,
      logger: silentLogger,
    })
    for (const view of ['index.hbs', 'cookies.hbs', 'privacy.hbs', 'blog.hbs'])
      kiss.page({ view })
    kiss.generate()
    await kiss.complete()
    const sections = pinnedSections(kiss, site.build)
    expect(sections.audit).toBeNull()
    expect(sections.thirdParty).toEqual(EXPECTED.thirdParty)
    expect(sections.consent).toEqual(EXPECTED.consent)
  })
})
