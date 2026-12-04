import { describe, it, expect } from 'vitest'
import { resolveConfig } from '../../lib/config.js'
import { CHECKS } from '../../lib/audit.js'

// Every sentence the four extension config keys whose resolver only checks
// (packages, assets.purge, assets.images, audit) refuse a value with, word
// for word, through resolveConfig, the path a site's `new Kiss()` takes.
// Moving their checks into schemas run through lib/validation.js (contract
// plan, 2026-12-04, moves 1 and 2) must leave each one exactly as it is.
const thrown = (config) => {
  try {
    resolveConfig(config)
  } catch (err) {
    return err.message
  }
  return null
}

const CASES = [
  // config.packages (lib/learning-packages.js)
  [
    { packages: 'scorm12' },
    `config.packages must be an object of settings, true or false (received "scorm12"); for SCORM 1.2, packages: { format: 'scorm12' }`,
  ],
  [
    { packages: { format: 'zip' } },
    `config.packages.format must be 'imscp' or 'scorm12', or a list of them (received "zip")`,
  ],
  [
    { packages: { format: [] } },
    `config.packages.format must be 'imscp' or 'scorm12', or a list of them (received [])`,
  ],
  [
    { packages: { dir: 3 } },
    'config.packages.dir must be a build-relative folder (received 3)',
  ],
  [
    { packages: { title: 'Course' } },
    'config.packages.title must be a function (id, pages) => string',
  ],
  [
    { packages: { only: 'l1' } },
    'config.packages.only must be a list of package ids (received "l1")',
  ],
  [
    { packages: { only: ['l1', 2] } },
    'config.packages.only must be a list of package ids (received ["l1",2])',
  ],
  [
    { packages: { schemas: 'yes' } },
    'config.packages.schemas must be true or false (received "yes")',
  ],
  // config.assets.purge (lib/css-purge.js)
  [
    { assets: { purge: 'css/site.css' } },
    'config.assets.purge must be null, false or { files: [...], safelist: [...] } (received "css/site.css")',
  ],
  [
    { assets: { purge: { files: [] } } },
    `config.assets.purge.files must be a non-empty list of stylesheet paths, as a template asks for them ('css/bootstrap.css') (received [])`,
  ],
  [
    { assets: { purge: { files: ['css/a.css'], safelist: 'x' } } },
    'config.assets.purge.safelist must be a list of class names and regular expressions',
  ],
  [
    { assets: { purge: { files: ['css/a.css'], scripts: 'no' } } },
    'config.assets.purge.scripts must be true or false (received "no")',
  ],
  // config.assets.images (lib/images.js)
  [
    { assets: { images: [800] } },
    'config.assets.images must be { widths, formats, quality, cache } (received [800])',
  ],
  [
    { assets: { images: { width: [800], sizes: 1 } } },
    'config.assets.images has no `width`, `sizes`: its keys are widths, formats, quality and cache',
  ],
  [
    { assets: { images: { cache: ' ' } } },
    'config.assets.images.cache must be a folder path or false (received " ")',
  ],
  [
    { assets: { images: { widths: [800, 1.5] } } },
    'config.assets.images.widths must be a non-empty list of whole pixel widths (received [800,1.5])',
  ],
  [
    { assets: { images: { formats: ['webp', 'webp'] } } },
    `config.assets.images.formats must list 'avif' and/or 'webp', each once (received ["webp","webp"])`,
  ],
  [
    { assets: { images: { quality: 80 } } },
    'config.assets.images.quality must be { avif, webp, jpeg } (received 80)',
  ],
  [
    { assets: { images: { quality: { png: 80 } } } },
    'config.assets.images.quality has no `png`: its keys are avif, webp and jpeg',
  ],
  [
    { assets: { images: { quality: { webp: 0 } } } },
    'config.assets.images.quality.webp must be a whole number from 1 to 100 (received 0)',
  ],
  // config.audit (lib/config.js's resolveAudit; moving behind the contract
  // with the audit, move 2)
  [
    { audit: 'yes' },
    'config.audit must be true, false or an object like { check, ignore } (received "yes")',
  ],
  [
    { audit: { ignore: 'title-missing' } },
    'config.audit.ignore must be an array of check ids (received "title-missing")',
  ],
  [
    { audit: { ignore: ['title-missin'] } },
    `config.audit.ignore: "title-missin" is not a check — valid ids are ${CHECKS.join(', ')}`,
  ],
  [
    { audit: { privacyPage: '' } },
    'config.audit.privacyPage must be a page id (a non-empty string) or null (received "")',
  ],
]

describe('the shape-only extension config keys refuse a value', () => {
  it.each(CASES)('%j, in these exact words', (config, message) => {
    expect(thrown(config)).toBe(message)
  })

  it('take undefined as the default, at every level', () => {
    expect(thrown({ packages: { dir: undefined, format: undefined } })).toBe(
      null,
    )
    expect(thrown({ assets: { purge: undefined, images: undefined } })).toBe(
      null,
    )
    expect(
      thrown({ assets: { images: { widths: undefined, quality: {} } } }),
    ).toBe(null)
  })
})
