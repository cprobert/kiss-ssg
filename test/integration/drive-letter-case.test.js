import { describe, it, expect, afterEach } from 'vitest'
import Kiss from '../helpers/kiss.js'
import { silentLogger } from '../../lib/logger.js'
import { makeSite } from '../helpers/site.js'

// A working directory spelled `c:\…`, which is how VS Code starts a terminal,
// failed every page of a1k9training with "asset: 'favicon.ico' is not in the
// build" (reported 2026-11-29, kiss-ssg 2.18.1): the copy wrote the files, but
// glob spelled them `C:/…` and the manifest named each one by a case-sensitive
// relative path from `c:/…`. Folders handed in with a lowercase drive are the
// same shape, and need no change of directory.
let site
afterEach(async () => {
  if (site) await site.cleanup()
})

describe('a lowercase drive letter', () => {
  it.skipIf(process.platform !== 'win32')(
    'builds the assets a page asks for when the folders are spelled c:/…',
    async () => {
      site = await makeSite({
        'src/pages/index.hbs':
          '<link rel="icon" href="{{asset "favicon.ico"}}">',
        'src/assets/favicon.ico': 'icon',
      })
      const lower = (p) => p[0].toLowerCase() + p.slice(1)
      const kiss = new Kiss({
        folders: { src: lower(site.src), build: lower(site.build) },
        logger: silentLogger,
      })
      kiss.page({ view: 'index.hbs' })
      await kiss.generate().complete()

      expect(await site.read('public/index.html')).toContain('favicon.ico')
    },
  )
})
