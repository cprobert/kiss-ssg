import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import {
  hashedFiles,
  normaliseWriterOutput,
  writeCacheHeaders,
  writeRedirects,
  writeSecurityHeaders,
} from '../../lib/host-writers.js'
import { REDIRECT_FORMATS } from '../../lib/host-adapters.js'
import {
  IMMUTABLE,
  mergeHeadersFile,
  renderHeadersBlock,
} from '../../lib/cache-headers.js'
import {
  SECURITY_BLOCK,
  SECURITY_HEADERS,
  renderSecurityBlock,
} from '../../lib/security-headers.js'
import { resolveConfig } from '../../lib/config.js'
import { silentLogger } from '../../lib/logger.js'

// A stack entry, as `preparePage` builds one: the output path, and the
// page's options.
const entry = (buildTo, options = {}) => ({ buildTo, page: { options } })

let temp
afterEach(async () => {
  if (temp) await fs.remove(temp)
  temp = null
})

// The cache-header writer's folder, as its tests had it before they moved
// here with the writer (the contract plan's move 3, slice 3).
let root
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-cache-headers-'))
})
afterEach(async () => {
  await fs.remove(root)
})

const touch = (rel, contents = '') =>
  fs.outputFile(path.join(root, rel), contents)

describe('writeRedirects: a dropped alias', () => {
  it('names a dropped alias and its page in one warning from writeRedirects', async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-redirects-'))
    const buildDir = temp.replace(/\\/g, '/')
    const warnings = []
    const logger = { ...silentLogger, warn: (m) => warnings.push(m) }
    const result = await writeRedirects(
      [
        entry(`${buildDir}/about.html`, {
          view: 'about.hbs',
          aliases: ['/old', '/team/*', '/a b', '?utm=1', ''],
        }),
      ],
      { config: { folders: { build: buildDir } }, logger },
    )
    expect(result.rules).toEqual([{ from: '/old', to: '/about' }])
    // The wording follows the reason, so a query-only alias is not told it was
    // a pattern or had whitespace in it.
    expect(warnings).toEqual([
      'Alias "/team/*" on about.hbs dropped: an alias is one old path, and this one has characters a host reads as a pattern',
      'Alias "/a b" on about.hbs dropped: an alias is one old path, and this one has whitespace in it',
      'Alias "?utm=1" on about.hbs dropped: an alias is a path, and this one is only a query or a fragment',
    ])
  })
})

describe('writeRedirects', () => {
  const build = async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-redirects-'))
    return { folders: { build: temp.replace(/\\/g, '/') } }
  }

  it('writes the file, and reports the rules it wrote', async () => {
    const config = await build()
    config.redirects = { format: 'netlify' }
    const result = await writeRedirects(
      [entry(`${config.folders.build}/about.html`, { aliases: ['/old'] })],
      { config, logger: silentLogger },
    )

    expect(result.status).toBe('written')
    expect(result.rules).toEqual([{ from: '/old', to: '/about' }])
    expect(
      await fs.readFile(`${config.folders.build}/_redirects`, 'utf8'),
    ).toBe('/old /about 301\n')
  })

  it('writes nothing for a site with no aliases, and leaves an existing file alone', async () => {
    const config = await build()
    const file = `${config.folders.build}/_redirects`
    // What a project that keeps its own `_redirects` in `src/assets/` has: the
    // asset copy put it there, and kiss must not touch it.
    await fs.outputFile(file, '/hand-written /x 301\n')

    const result = await writeRedirects(
      [entry(`${config.folders.build}/about.html`)],
      { config, logger: silentLogger },
    )

    expect(result.status).toBe('none')
    expect(await fs.readFile(file, 'utf8')).toBe('/hand-written /x 301\n')
  })

  it('with no aliases now, names the redirect files an earlier build left, and deletes nothing', async () => {
    const config = await build()
    const root = config.folders.build
    await fs.outputFile(`${root}/redirects.json`, '{}')
    await fs.outputFile(`${root}/redirects.firebase.json`, '{}')
    // A `_redirects` this build's asset copy claimed is the site's own.
    await fs.outputFile(`${root}/_redirects`, '/hand-written /x 301\n')
    const claimed = new Set([path.join(root, '_redirects')])
    const result = await writeRedirects([entry(`${root}/about.html`)], {
      config,
      logger: silentLogger,
      outputs: {
        kind: (file) => (claimed.has(path.join(file)) ? 'asset' : null),
        claim: () => {},
      },
    })
    expect(result.status).toBe('none')
    expect(result.stale).toEqual(['redirects.json', 'redirects.firebase.json'])
    expect((await fs.readdir(root)).sort()).toEqual([
      '_redirects',
      'redirects.firebase.json',
      'redirects.json',
    ])
  })

  it('names an earlier host file the formats chosen now did not write', async () => {
    const config = await build()
    const root = config.folders.build
    config.redirects = { format: 'netlify' }
    await fs.outputFile(`${root}/redirects.vercel.json`, '{}')
    const result = await writeRedirects(
      [entry(`${root}/about.html`, { aliases: ['/old'] })],
      { config, logger: silentLogger },
    )
    expect(result.status).toBe('written')
    expect(result.stale).toEqual(['redirects.vercel.json'])
  })

  it('leaves an existing host file alone under overwrite:false, and still writes the IR', async () => {
    const config = await build()
    const file = `${config.folders.build}/_redirects`
    await fs.outputFile(file, 'kept\n')

    const result = await writeRedirects(
      [entry(`${config.folders.build}/about.html`, { aliases: ['/old'] })],
      { config, logger: silentLogger, overwrite: false },
    )

    // The invariant this test has always guarded: a `_redirects` the project
    // keeps in `src/assets/` is never clobbered.
    expect(await fs.readFile(file, 'utf8')).toBe('kept\n')
    expect(result.rules).toEqual([{ from: '/old', to: '/about' }])
    // The IR did not exist, so `overwrite` has nothing to protect and it is
    // written: the rules are the one thing a site cannot reconstruct if this
    // build declines to say them. `status` reports the build as a whole, so
    // it is `written` rather than `skipped`.
    expect(result.status).toBe('written')
    expect(result.files).toEqual([`${config.folders.build}/redirects.json`])
    expect(
      JSON.parse(
        await fs.readFile(`${config.folders.build}/redirects.json`, 'utf8'),
      ),
    ).toEqual({
      version: 1,
      rules: [{ from: '/old', to: '/about', status: 301 }],
    })
  })

  it('skips everything, and says so, when both files already exist', async () => {
    const config = await build()
    await fs.outputFile(`${config.folders.build}/_redirects`, 'kept\n')
    await fs.outputFile(`${config.folders.build}/redirects.json`, 'kept too\n')

    const result = await writeRedirects(
      [entry(`${config.folders.build}/about.html`, { aliases: ['/old'] })],
      { config, logger: silentLogger, overwrite: false },
    )

    expect(result.status).toBe('skipped')
    expect(result.files).toEqual([])
  })
})

describe('writeRedirects: format dispatch', () => {
  const build = async (redirects) => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-formats-'))
    return {
      folders: { build: temp.replace(/\\/g, '/') },
      links: { trailingSlash: true },
      redirects,
    }
  }
  const stack = (buildDir) => [
    entry(`${buildDir}/about.html`, { aliases: ['/old'] }),
  ]

  it('writes the IR beside _redirects under the default format', async () => {
    const config = await build({ format: 'netlify' })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.formats).toEqual(['netlify'])
    expect(result.files).toEqual([
      `${config.folders.build}/redirects.json`,
      `${config.folders.build}/_redirects`,
    ])
    expect(
      await fs.readFile(`${config.folders.build}/_redirects`, 'utf8'),
    ).toBe('/old /about 301\n')
  })

  it('writes a Firebase fragment instead of _redirects', async () => {
    const config = await build({ format: 'firebase' })
    await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    // The file a Firebase site actually needs, and *not* the one it does not:
    // writing `_redirects` there was the silent no-op this format exists to end.
    expect(
      await fs.pathExists(`${config.folders.build}/redirects.firebase.json`),
    ).toBe(true)
    expect(await fs.pathExists(`${config.folders.build}/_redirects`)).toBe(
      false,
    )
  })

  // The cross-module guard. `config.js` validates the format name against
  // `REDIRECT_FORMATS` and `writeRedirects` dispatches on `HOST_FORMATS`, both
  // derived from the adapters in `host-adapters.js`, and until the two were
  // tied together a name accepted by the validator alone would pass every
  // other test in this file: `HOST_FORMATS[format]` is `undefined`, the
  // `if (host)` skips, only
  // the IR is written, and the build reports success. That is precisely the
  // silent no-op this whole block exists to abolish, reintroduced one level up
  // in the maintainer's path rather than the user's. This iterates the
  // *validated* list rather than a hardcoded one, so it fails for any future
  // format the same way.
  it('writes a host file for every accepted format name', async () => {
    for (const format of REDIRECT_FORMATS) {
      const config = await build({ format })
      const result = await writeRedirects(stack(config.folders.build), {
        config,
        logger: silentLogger,
      })
      const ir = `${config.folders.build}/redirects.json`
      expect(result.files).toContain(ir)
      if (format === 'none') {
        expect(result.files).toEqual([ir])
      } else {
        const host = result.files.filter((file) => file !== ir)
        expect(
          host,
          `format '${format}' validates but writes no host file — give its adapter a file and a renderer`,
        ).toHaveLength(1)
        // Written, and not empty: a renderer returning '' would be the same
        // silent nothing wearing a filename.
        expect(await fs.readFile(host[0], 'utf8')).not.toBe('')
      }
      await fs.remove(temp)
      temp = null
    }
  })

  it('writes only the IR when no format is set, and flags the upgrade', async () => {
    // v2.3 always wrote `_redirects`, so a site with aliases that never chose
    // a format is an upgrade about to lose its redirects. `unset` is what
    // `Kiss` turns into the one notice that says so.
    const config = await build(undefined)
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.formats).toEqual([])
    expect(result.unset).toBe(true)
    expect(result.files).toEqual([`${config.folders.build}/redirects.json`])
    expect(await fs.pathExists(`${config.folders.build}/_redirects`)).toBe(
      false,
    )
  })

  it("does not flag an explicit 'none' — that is a decision, not a drift", async () => {
    const config = await build({ format: 'none' })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.unset).toBe(false)
    expect(result.formats).toEqual([])
  })

  it('writes one host file per format, so a site can deploy to two hosts', async () => {
    // Netlify previews and Firebase production is a real shape, and picking
    // one at build time would mean building twice.
    const config = await build({ format: ['netlify', 'firebase'] })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.formats).toEqual(['netlify', 'firebase'])
    expect(result.files).toEqual([
      `${config.folders.build}/redirects.json`,
      `${config.folders.build}/_redirects`,
      `${config.folders.build}/redirects.firebase.json`,
    ])
    expect(
      await fs.readFile(`${config.folders.build}/_redirects`, 'utf8'),
    ).toBe('/old /about 301\n')
    expect(
      JSON.parse(
        await fs.readFile(
          `${config.folders.build}/redirects.firebase.json`,
          'utf8',
        ),
      ).redirects,
    ).toEqual([{ source: '/old', destination: '/about', type: 301 }])
  })

  it('mixes a built-in format with a custom writer in one list', async () => {
    const config = await build({
      format: [
        'netlify',
        (rules) => ({
          file: 'redirects.conf',
          contents: rules.map((r) => `${r.from} ${r.to}`).join('\n'),
        }),
      ],
    })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.formats).toEqual(['netlify', 'custom'])
    expect(
      await fs.readFile(`${config.folders.build}/redirects.conf`, 'utf8'),
    ).toBe('/old /about')
    expect(await fs.pathExists(`${config.folders.build}/_redirects`)).toBe(true)
  })

  it('writes an Apache fragment, never the live .htaccess', async () => {
    const config = await build({ format: 'htaccess' })
    await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(
      await fs.readFile(`${config.folders.build}/redirects.htaccess`, 'utf8'),
    ).toBe('Redirect 301 /old /about\n')
    // The file Apache actually reads carries auth, rewrites and caching the
    // build knows nothing about. kiss does not write it.
    expect(await fs.pathExists(`${config.folders.build}/.htaccess`)).toBe(false)
  })

  it('writes only the IR under format:none', async () => {
    const config = await build({ format: 'none' })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(result.files).toEqual([`${config.folders.build}/redirects.json`])
    expect(await fs.pathExists(`${config.folders.build}/_redirects`)).toBe(
      false,
    )
  })

  it('writes nothing at all when no page has an alias, whatever the format', async () => {
    // Not an empty IR either: a `_redirects` a project keeps in src/assets/
    // and copies into the build must be left exactly as it was.
    for (const format of [
      'netlify',
      'firebase',
      'vercel',
      'htaccess',
      'none',
    ]) {
      const config = await build({ format })
      const result = await writeRedirects(
        [entry(`${config.folders.build}/about.html`)],
        { config, logger: silentLogger },
      )
      expect(result.status).toBe('none')
      expect(result.files).toEqual([])
      expect(
        await fs.pathExists(`${config.folders.build}/redirects.json`),
      ).toBe(false)
      await fs.remove(temp)
      temp = null
    }
  })

  it('hands the resolved rules to a custom writer and writes what it returns', async () => {
    /** @type {any[]} */
    const seen = []
    const config = await build({
      format: (rules, context) => {
        seen.push({ rules, buildDir: context.buildDir })
        return {
          file: 'nginx.conf',
          contents: rules
            .map((r) => `rewrite ^${r.from}$ ${r.to} permanent;`)
            .join('\n'),
        }
      },
    })
    const result = await writeRedirects(stack(config.folders.build), {
      config,
      logger: silentLogger,
    })

    expect(seen[0].rules).toEqual([{ from: '/old', to: '/about' }])
    expect(seen[0].buildDir).toBe(config.folders.build)
    // `'custom'` rather than the function: a machine-readable report should
    // not carry a source-code detail.
    expect(result.formats).toEqual(['custom'])
    expect(
      await fs.readFile(`${config.folders.build}/nginx.conf`, 'utf8'),
    ).toBe('rewrite ^/old$ /about permanent;')
    // The IR is the contract, not a side effect of the Netlify format: a
    // custom writer gets it too.
    expect(await fs.pathExists(`${config.folders.build}/redirects.json`)).toBe(
      true,
    )
  })

  it('lets a writer that throws fail the build rather than fail silently', async () => {
    // The whole complaint that started this block was a redirect feature
    // reporting success while doing nothing. A writer that dies quietly would
    // be the same trap one level up, so the rejection propagates to the
    // caller, which pushes it onto `failures.list`.
    const config = await build({
      format: () => {
        throw new Error('no credentials')
      },
    })
    await expect(
      writeRedirects(stack(config.folders.build), {
        config,
        logger: silentLogger,
      }),
    ).rejects.toThrow('no credentials')
  })

  it('refuses a writer path that escapes the build folder', async () => {
    // A redirect writer is site code running in a build. "Write any file on
    // this machine" is not the capability it asked for.
    for (const file of ['../escaped.conf', '/etc/nginx.conf', 'a/../../b.conf'])
      expect(() =>
        normaliseWriterOutput({ file, contents: 'x' }, '/build'),
      ).toThrow(/outside the build folder|absolute path/)
    expect(
      normaliseWriterOutput({ file: 'a/b.conf', contents: 'x' }, '/build'),
    ).toEqual([{ file: '/build/a/b.conf', contents: 'x' }])
    expect(normaliseWriterOutput(undefined, '/build')).toEqual([])
  })

  it('refuses a writer entry with no file or a non-string body', async () => {
    expect(() => normaliseWriterOutput({ contents: 'x' }, '/build')).toThrow(
      /no `file`/,
    )
    expect(() => normaliseWriterOutput({ file: 'a.conf' }, '/build')).toThrow(
      /non-string/,
    )
  })
})

describe('hashedFiles', () => {
  it('takes the renamed .css and .js entries that are in the build folder', async () => {
    await touch('css/site.a1b2c3d4.css')
    await touch('js/app.0f0f0f0f.js')
    await touch('img/logo.png')
    const files = hashedFiles({
      manifest: {
        'css/site.css': 'css/site.a1b2c3d4.css',
        'js/app.js': 'js/app.0f0f0f0f.js',
        'img/logo.png': 'img/logo.png',
        'js/plain.js': 'js/plain.js',
      },
      root,
    })
    expect(files).toEqual(['/css/site.a1b2c3d4.css', '/js/app.0f0f0f0f.js'])
  })

  it('adds each declared file, and leaves out an entry that is not on disk', async () => {
    await touch('kiss-consent.0123456789.js')
    const files = hashedFiles({
      manifest: { 'css/site.css': 'css/site.a1b2c3d4.css' },
      immutable: [
        { path: 'kiss-consent.0123456789.js', pattern: 'unused here' },
        { path: 'not-written.js', pattern: 'unused here' },
      ],
      root,
    })
    expect(files).toEqual(['/kiss-consent.0123456789.js'])
  })

  it('drops a path with whitespace in it, which would write two lines', async () => {
    await touch('css/my site.a1b2c3d4.css')
    expect(
      hashedFiles({
        manifest: { 'css/my site.css': 'css/my site.a1b2c3d4.css' },
        root,
      }),
    ).toEqual([])
  })
})

describe('writeCacheHeaders', () => {
  const manifest = { 'css/site.css': 'css/site.a1b2c3d4.css' }

  it('writes nothing when no file was hashed', async () => {
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'netlify' }),
      root,
      manifest: { 'css/site.css': 'css/site.css' },
    })
    expect(result.status).toBe('none')
    expect(await fs.pathExists(path.join(root, 'cache-headers.json'))).toBe(
      false,
    )
  })

  it('with nothing hashed, deletes nothing and names what an earlier build left', async () => {
    const site = '/*\n  X-Frame-Options: SAMEORIGIN\n'
    await fs.outputFile(
      path.join(root, '_headers'),
      mergeHeadersFile(
        site,
        renderHeadersBlock([
          { path: '/a.1234abcd.css', headers: { 'Cache-Control': IMMUTABLE } },
        ]),
      ),
    )
    await fs.outputFile(path.join(root, 'cache-headers.json'), '{}')
    await fs.outputFile(path.join(root, 'cache-headers.firebase.json'), '{}')
    const before = await fs.readFile(path.join(root, '_headers'), 'utf8')
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'netlify' }),
      root,
      manifest: {},
    })
    expect(result.stale).toEqual([
      '_headers',
      'cache-headers.json',
      'cache-headers.firebase.json',
    ])
    expect(await fs.readFile(path.join(root, '_headers'), 'utf8')).toBe(before)
    expect((await fs.readdir(root)).length).toBe(3)
  })

  it("host: 'netlify' writes the list and _headers", async () => {
    await touch('css/site.a1b2c3d4.css')
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'netlify' }),
      root,
      manifest,
    })
    expect(result.formats).toEqual(['netlify'])
    expect(result.unset).toBe(false)
    expect(
      JSON.parse(
        await fs.readFile(path.join(root, 'cache-headers.json'), 'utf8'),
      ),
    ).toEqual({
      version: 1,
      rules: [
        {
          path: '/css/site.a1b2c3d4.css',
          headers: { 'Cache-Control': IMMUTABLE },
        },
      ],
    })
    expect(await fs.readFile(path.join(root, '_headers'), 'utf8')).toBe(
      renderHeadersBlock(result.rules),
    )
  })

  it("appends to a _headers the asset copy put there, keeping the site's lines", async () => {
    await touch('css/site.a1b2c3d4.css')
    const site = '/*\n  Content-Security-Policy: default-src self\n'
    await touch('_headers', site)
    const claimed = []
    const outputs = {
      kind: (file) => (path.basename(file) === '_headers' ? 'asset' : null),
      claim: (file) => claimed.push(path.basename(file)),
    }
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'netlify' }),
      root,
      manifest,
      outputs,
    })
    const written = await fs.readFile(path.join(root, '_headers'), 'utf8')
    expect(written.startsWith(site)).toBe(true)
    expect(written).toContain('/css/site.a1b2c3d4.css')
    expect(result.merged).toBe(true)
    expect(claimed).not.toContain('_headers')
  })

  it('keeps a security block another instance left in a shared folder (Codex review, 2026-11-06)', async () => {
    // cleanBuild: false, two Kiss instances, one folder: this instance's
    // registry does not own the file, but replacing it would drop the other's
    // security headers. Only kiss's cache block is replaced.
    await touch('css/site.a1b2c3d4.css')
    const other = `${SECURITY_BLOCK.start}\n/*\n  X-Content-Type-Options: nosniff\n${SECURITY_BLOCK.end}\n`
    await touch('_headers', other)
    const claimed = []
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'netlify' }),
      root,
      manifest,
      outputs: {
        kind: () => null,
        claim: (file) => claimed.push(path.basename(file)),
      },
    })
    const written = await fs.readFile(path.join(root, '_headers'), 'utf8')
    expect(written.startsWith(other)).toBe(true)
    expect(written).toContain('/css/site.a1b2c3d4.css')
    expect(result.merged).toBe(false)
    expect(claimed).toContain('_headers')
  })

  it("host: 'firebase' writes the fragment, never firebase.json", async () => {
    await touch('css/site.a1b2c3d4.css')
    await touch('vendor/lib.deadbeef.js')
    const result = await writeCacheHeaders({
      config: resolveConfig({ host: 'firebase' }),
      root,
      manifest,
    })
    expect(result.formats).toEqual(['firebase'])
    expect(
      await fs.pathExists(path.join(root, 'cache-headers.firebase.json')),
    ).toBe(true)
    expect(await fs.pathExists(path.join(root, 'firebase.json'))).toBe(false)
    expect(result.lookalikes).toEqual(['/vendor/lib.deadbeef.js'])
  })

  // The rule follows the declaration, not the file: before `immutableFiles`
  // it followed the consent client being named (`Boolean(consentClient)`),
  // and filtering by what is on disk would drop it.
  it('renders one Firebase rule per declared file, on disk or not', async () => {
    await touch('css/site.a1b2c3d4.css')
    const regexes = async (immutable) => {
      await writeCacheHeaders({
        config: resolveConfig({ host: 'firebase' }),
        root,
        manifest,
        immutable,
      })
      const text = await fs.readFile(
        path.join(root, 'cache-headers.firebase.json'),
        'utf8',
      )
      return JSON.parse(text).headers.map((rule) => rule.regex)
    }
    expect(await regexes([])).toHaveLength(1)
    const declared = await regexes([
      { path: 'not-on-disk.0123456789.js', pattern: '^/declared$' },
    ])
    expect(declared).toHaveLength(2)
    expect(declared[1]).toBe('^/declared$')
  })

  it("is unset with no host and no format, silent for 'github-pages', and names a host with no encoding", async () => {
    await touch('css/site.a1b2c3d4.css')
    const unset = await writeCacheHeaders({
      config: resolveConfig({}),
      root,
      manifest,
    })
    expect(unset.unset).toBe(true)
    expect(unset.formats).toEqual([])
    const pages = await writeCacheHeaders({
      config: resolveConfig({ host: 'github-pages' }),
      root,
      manifest,
    })
    expect(pages.unset).toBe(false)
    expect(pages.uncovered).toEqual([])
    const vercel = await writeCacheHeaders({
      config: resolveConfig({ host: 'vercel' }),
      root,
      manifest,
    })
    expect(vercel.unset).toBe(false)
    expect(vercel.uncovered).toEqual(['vercel'])
  })

  it('lets cacheHeaders.format override host', async () => {
    await touch('css/site.a1b2c3d4.css')
    const result = await writeCacheHeaders({
      config: resolveConfig({
        host: 'netlify',
        cacheHeaders: { format: 'none' },
      }),
      root,
      manifest,
    })
    expect(result.formats).toEqual([])
    expect(await fs.pathExists(path.join(root, '_headers'))).toBe(false)
  })

  // A writer function is site code running in a build: what it returns is
  // written under the build folder or refused, never anywhere else. The
  // redirect writer's guards have had these cases since 2.4; the cache
  // writer's had none until pulse 3 of the hosting move found the gap.
  it('writes what a writer function returns, and refuses an entry that would write elsewhere', async () => {
    await touch('css/site.a1b2c3d4.css')
    const run = (returned) =>
      writeCacheHeaders({
        config: resolveConfig({ cacheHeaders: { format: () => returned } }),
        root,
        manifest,
      })
    const written = await run({ file: 'hosting/cache.txt', contents: 'x' })
    expect(written.formats).toEqual(['custom'])
    expect(
      await fs.readFile(path.join(root, 'hosting', 'cache.txt'), 'utf8'),
    ).toBe('x')
    await expect(run({ contents: 'x' })).rejects.toThrow(
      'config.cacheHeaders.format writer returned an entry with no `file`',
    )
    await expect(run({ file: 'a.txt', contents: 1 })).rejects.toThrow(
      'config.cacheHeaders.format writer returned a non-string `contents` for a.txt',
    )
    const absolute = path.resolve(root, '..', 'elsewhere.txt')
    await expect(run({ file: absolute, contents: 'x' })).rejects.toThrow(
      `config.cacheHeaders.format writer returned an absolute path (${absolute}); paths are relative to the build folder`,
    )
    await expect(
      run({ file: '../elsewhere.txt', contents: 'x' }),
    ).rejects.toThrow(
      'config.cacheHeaders.format writer returned a path outside the build folder (../elsewhere.txt)',
    )
    expect(await fs.pathExists(path.resolve(root, '..', 'elsewhere.txt'))).toBe(
      false,
    )
  })
})

describe('writeSecurityHeaders', () => {
  let root
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-security-'))
  })
  afterEach(async () => {
    await fs.remove(root)
  })
  const config = (extra) => ({ securityHeaders: true, host: [], ...extra })

  it('writes nothing when the site has not turned it on', async () => {
    const result = await writeSecurityHeaders({
      config: { host: ['netlify'] },
      root,
    })
    expect(result.status).toBe('none')
    expect(await fs.readdir(root)).toEqual([])
  })

  it('turned off, deletes nothing and names what an earlier build left', async () => {
    // cleanBuild: false keeps the folder, and several Kiss instances can
    // share it, so a block this run did not write may be another's: kiss
    // names it for the build to warn about, and never deletes it.
    const site = '/*\n  X-Frame-Options: SAMEORIGIN\n'
    const before = mergeHeadersFile(
      site,
      renderSecurityBlock(SECURITY_HEADERS),
      SECURITY_BLOCK,
    )
    await fs.outputFile(path.join(root, '_headers'), before)
    await fs.outputFile(path.join(root, 'security-headers.json'), '{}')
    await fs.outputFile(path.join(root, 'security-headers.firebase.json'), '{}')
    const result = await writeSecurityHeaders({
      config: { host: ['netlify'] },
      root,
    })
    expect(result.stale).toEqual([
      '_headers',
      'security-headers.json',
      'security-headers.firebase.json',
    ])
    expect(await fs.readFile(path.join(root, '_headers'), 'utf8')).toBe(before)
    expect((await fs.readdir(root)).sort()).toEqual([
      '_headers',
      'security-headers.firebase.json',
      'security-headers.json',
    ])
  })

  it('names a `_headers` block it did not write this run, and keeps it', async () => {
    const block = renderSecurityBlock(SECURITY_HEADERS)
    await fs.outputFile(path.join(root, '_headers'), block)
    const result = await writeSecurityHeaders({
      config: { host: ['firebase'], securityHeaders: true },
      root,
    })
    expect(result.stale).toEqual(['_headers'])
    expect(await fs.readFile(path.join(root, '_headers'), 'utf8')).toBe(block)
  })

  it('does not name a file of the same name that another step made this build', async () => {
    // An assets.pipeline step registers its output as `pipeline` (Codex review).
    const file = path.join(root, 'security-headers.firebase.json')
    await fs.outputFile(file, '{}')
    const result = await writeSecurityHeaders({
      config: { host: [] },
      root,
      outputs: { claim() {}, kind: (f) => (f === file ? 'pipeline' : null) },
    })
    expect(result.stale).toEqual([])
  })

  it('a rebuild replaces its block without adding blank lines', () => {
    const site = '/*\n  X-Frame-Options: SAMEORIGIN\n'
    const block = renderSecurityBlock(SECURITY_HEADERS)
    const once = mergeHeadersFile(site, block, SECURITY_BLOCK)
    expect(mergeHeadersFile(once, block, SECURITY_BLOCK)).toBe(once)
  })

  it('merges into a `_headers` the site and the cache headers already wrote', async () => {
    const site = '/*\n  X-Content-Type-Options: nosniff\n'
    await fs.outputFile(path.join(root, '_headers'), site)
    const result = await writeSecurityHeaders({
      config: config({ host: ['netlify', 'cloudflare'] }),
      root,
    })
    const file = await fs.readFile(path.join(root, '_headers'), 'utf8')
    expect(file.startsWith(site)).toBe(true)
    expect(file).toContain('  Strict-Transport-Security: max-age=63072000')
    expect(file).not.toContain('  X-Content-Type-Options: nosniff\n# kiss')
    expect(result.skipped).toEqual(['X-Content-Type-Options'])
    expect(result.formats).toEqual(['netlify'])
  })

  it('writes the Firebase fragment, never firebase.json', async () => {
    const result = await writeSecurityHeaders({
      config: config({ host: ['firebase'] }),
      root,
    })
    expect(result.formats).toEqual(['firebase'])
    expect(await fs.pathExists(path.join(root, 'firebase.json'))).toBe(false)
    expect(
      await fs.pathExists(path.join(root, 'security-headers.firebase.json')),
    ).toBe(true)
  })

  // Codex review, 2026-11-06: Firebase never reads `_headers`, so a header
  // the site sets there must not be dropped from the Firebase fragment.
  it('keeps the full baseline in the Firebase fragment whatever _headers sets', async () => {
    await fs.outputFile(
      path.join(root, '_headers'),
      '/*\n  X-Content-Type-Options: nosniff\n',
    )
    await writeSecurityHeaders({
      config: config({ host: ['netlify', 'firebase'] }),
      root,
    })
    const fragment = JSON.parse(
      await fs.readFile(
        path.join(root, 'security-headers.firebase.json'),
        'utf8',
      ),
    )
    expect(fragment.headers[0].headers.map((h) => h.key)).toEqual(
      Object.keys(SECURITY_HEADERS),
    )
  })

  it('with no host, writes the portable list alone and says so', async () => {
    const result = await writeSecurityHeaders({ config: config(), root })
    expect(result.unset).toBe(true)
    expect(await fs.readdir(root)).toEqual(['security-headers.json'])
  })

  it('names Vercel as uncovered, and writes nothing for GitHub Pages', async () => {
    const result = await writeSecurityHeaders({
      config: config({ host: ['vercel', 'github-pages'] }),
      root,
    })
    expect(result.uncovered).toEqual(['vercel'])
    expect(result.formats).toEqual([])
  })
})
