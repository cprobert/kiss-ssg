import { describe, it, expect, afterEach } from 'vitest'
import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'
import {
  renderFirebaseRedirects,
  resolveRedirectFormats,
  renderHtaccessRedirects,
  renderRedirects,
  renderRedirectsJson,
  renderVercelRedirects,
  normaliseWriterOutput,
  writeRedirects,
} from '../../lib/redirects.js'
import { silentLogger } from '../../lib/logger.js'
import { REDIRECT_FORMATS } from '../../lib/config.js'

// A stack entry, as `preparePage` builds one: the output path, and the
// page's options.
const entry = (buildTo, options = {}) => ({ buildTo, page: { options } })

let temp
afterEach(async () => {
  if (temp) await fs.remove(temp)
  temp = null
})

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

describe('renderRedirects', () => {
  const rules = [
    { from: '/z', to: '/zed' },
    { from: '/a', to: '/ay' },
    { from: '/m/', to: '/em/' },
  ]

  it('writes one 301 line per rule, sorted, newline-terminated', () => {
    expect(renderRedirects(rules)).toBe(
      '/a /ay 301\n/m/ /em/ 301\n/z /zed 301\n',
    )
  })

  it('is byte-stable whatever order the rules arrive in', () => {
    const shuffled = [rules[2], rules[0], rules[1]]
    expect(renderRedirects(shuffled)).toBe(renderRedirects(rules))
  })

  it('writes nothing at all for no rules', () => {
    expect(renderRedirects([])).toBe('')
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

// `aliases` records a fact about the site — "this page used to answer /old" —
// and that fact is portable. `_redirects` is one vendor's encoding of it.
// Firebase reads a `redirects` array in firebase.json and ignores `_redirects`
// entirely; Vercel reads vercel.json. A site on either used to get a file its
// host never reads, while the report said the redirects were written.
describe('the redirect formats', () => {
  const rules = [
    { from: '/team', to: '/about' },
    { from: '/old', to: '/courses/' },
  ]

  it('renders the host-neutral IR, sorted, with an explicit status', () => {
    expect(JSON.parse(renderRedirectsJson(rules))).toEqual({
      version: 1,
      rules: [
        { from: '/old', to: '/courses/', status: 301 },
        { from: '/team', to: '/about', status: 301 },
      ],
    })
    // Sorted here as well as in `collectAliases`: two identical builds must
    // write identical bytes or a committed file churns in git.
    expect(renderRedirectsJson(rules)).toBe(
      renderRedirectsJson([...rules].reverse()),
    )
    expect(renderRedirectsJson(rules).endsWith('\n')).toBe(true)
  })

  it('renders a Firebase fragment, not a firebase.json', () => {
    // The fragment is the `redirects` array alone. A site's firebase.json
    // holds hosting targets, headers and rewrites — one real site keeps 227
    // redirects in it by hand — and a build step that rewrote that file is a
    // build step that can lose a site's deploy config.
    const payload = JSON.parse(renderFirebaseRedirects(rules))
    expect(Object.keys(payload)).toEqual(['redirects'])
    expect(payload.redirects).toEqual([
      { source: '/old', destination: '/courses/', type: 301 },
      { source: '/team', destination: '/about', type: 301 },
    ])
  })

  it('renders an Apache fragment of Redirect directives, not a .htaccess', () => {
    expect(renderHtaccessRedirects(rules)).toBe(
      ['Redirect 301 /old /courses/', 'Redirect 301 /team /about'].join('\n') +
        '\n',
    )
  })

  it('uses Redirect, not RewriteRule, so a dot in an alias is literal', () => {
    // `RewriteRule`'s left-hand side is a regex: `/news/2024/a.b.html` would
    // match `/news/2024/axbxhtml` too. mod_alias `Redirect` takes a literal
    // path prefix, which is what an alias is.
    expect(renderHtaccessRedirects([{ from: '/a.b.html', to: '/c' }])).toBe(
      'Redirect 301 /a.b.html /c\n',
    )
    expect(renderHtaccessRedirects([])).toBe('')
  })

  it('renders a Vercel fragment, with its permanent flag', () => {
    const payload = JSON.parse(renderVercelRedirects(rules))
    expect(Object.keys(payload)).toEqual(['redirects'])
    expect(payload.redirects).toEqual([
      { source: '/old', destination: '/courses/', permanent: true },
      { source: '/team', destination: '/about', permanent: true },
    ])
  })

  it('escapes a colon in a Vercel source, which path-to-regexp reads as a parameter anywhere', () => {
    // `/wiki/Category:News` is a plain path to Netlify, Firebase and Apache, but
    // Vercel's matcher reads `:News` as a parameter, so the rule would also
    // catch `/wiki/Category:Sports`. `\:` is its literal colon.
    const payload = JSON.parse(
      renderVercelRedirects([{ from: '/wiki/Category:News', to: '/news/' }]),
    )
    expect(payload.redirects[0].source).toBe('/wiki/Category\\:News')
    expect(
      renderRedirects([{ from: '/wiki/Category:News', to: '/news/' }]),
    ).toContain('/wiki/Category:News /news/')
  })
})

describe('resolveRedirectFormats', () => {
  it('treats an unset format as no host encoding at all', () => {
    // The IR is the baseline. kiss does not guess where a site is deployed,
    // so the default emits `redirects.json` and nothing else.
    expect(resolveRedirectFormats(undefined)).toEqual([])
    expect(resolveRedirectFormats(null)).toEqual([])
  })

  it("treats 'none' as a readable spelling of the empty list", () => {
    expect(resolveRedirectFormats('none')).toEqual([])
    expect(resolveRedirectFormats(['netlify', 'none'])).toEqual(['netlify'])
  })

  it('takes a bare string or a list, the way aliases does', () => {
    expect(resolveRedirectFormats('netlify')).toEqual(['netlify'])
    expect(resolveRedirectFormats(['netlify', 'firebase'])).toEqual([
      'netlify',
      'firebase',
    ])
  })

  it('keeps the order given and collapses duplicates', () => {
    // Two entries naming one format would render the same file twice and the
    // second write would be the one on disk.
    expect(resolveRedirectFormats(['firebase', 'netlify', 'firebase'])).toEqual(
      ['firebase', 'netlify'],
    )
  })

  it('carries writer functions through, deduped by reference', () => {
    const a = () => []
    const b = () => []
    expect(resolveRedirectFormats([a, a, b])).toEqual([a, b])
    expect(resolveRedirectFormats(a)).toEqual([a])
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

  // The cross-module guard. `config.js` validates the format name and
  // `redirects.js` dispatches on it, and until these two were tied together a
  // name added to the validator alone would pass every other test in this
  // file: `HOST_FORMATS[format]` is `undefined`, the `if (host)` skips, only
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
          `format '${format}' validates but writes no host file — add its row to HOST_FORMATS`,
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
