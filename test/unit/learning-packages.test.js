import { describe, it, expect, vi } from 'vitest'
import Handlebars from 'handlebars'
import { learningPackages } from '../../lib/learning-packages.js'
import { DEFAULT_PACKAGES } from '../../lib/config.js'

// The slots of the learning packages extension, each on its own. A build
// drives them together in test/integration/packages.test.js.
describe('learningPackages', () => {
  const tools = {
    defaults: DEFAULT_PACKAGES,
    withoutUndefined: (o) =>
      Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)),
  }
  const resolve = (value) => learningPackages.config?.resolve(value, tools)

  it('resolves config.packages over the defaults core hands it', () => {
    expect(resolve(undefined)).toEqual(DEFAULT_PACKAGES)
    expect(resolve(true)).toEqual(DEFAULT_PACKAGES)
    expect(resolve(false)).toBe(false)
    expect(resolve({ format: ['imscp', 'scorm12'], dir: undefined })).toEqual({
      ...DEFAULT_PACKAGES,
      format: ['imscp', 'scorm12'],
    })
  })

  it('refuses a string rather than spreading it', () => {
    expect(() => resolve('scorm12')).toThrow(
      /config\.packages must be an object of settings, true or false \(received "scorm12"\)/,
    )
    expect(() => resolve({ format: 'zip' })).toThrow(
      /config\.packages\.format must be 'imscp' or 'scorm12'/,
    )
  })

  it('checks the package option, leaving the view to core', () => {
    const check = learningPackages.pageOptions?.package
    expect(check?.(undefined)).toBeNull()
    expect(check?.(null)).toBeNull()
    expect(check?.('espresso-basics')).toBeNull()
    expect(check?.('Espresso')).toBe(
      "package must be a slug (lower-case letters, digits and hyphens), got 'Espresso'",
    )
    expect(check?.(5)).toBe(
      "package must be a slug (lower-case letters, digits and hyphens), got '5'",
    )
  })

  it('wants a member page’s references outside dev, whatever config.packages says', () => {
    const [fact] = learningPackages.pageFacts ?? []
    expect(fact.name).toBe('references')
    expect(fact.wants({ dev: false, options: { package: 'a' } })).toBe(true)
    expect(fact.wants({ dev: true, options: { package: 'a' } })).toBe(false)
    expect(fact.wants({ dev: false, options: { package: 5 } })).toBe(false)
    expect(fact.wants({ dev: false, options: undefined })).toBe(false)
    expect(fact.extract('<img src="i.png"><a href="n.html">n</a>')).toEqual({
      needs: ['i.png'],
      anchors: ['n.html'],
      base: null,
    })
  })

  it('returns scormBridge, which refuses an unknown complete', () => {
    const hbs = Handlebars.create()
    const error = vi.fn()
    const helpers = learningPackages.helpers?.(
      hbs,
      /** @type {any} */ ({ config: {}, logger: { error } }),
    )
    expect(Object.keys(helpers ?? {})).toEqual(['scormBridge'])
    hbs.registerHelper(helpers ?? {})
    expect(hbs.compile('{{scormBridge}}')({})).toMatch(/^<script>/)
    expect(hbs.compile('{{scormBridge complete="never"}}')({})).toBe('')
    expect(error).toHaveBeenCalledWith(
      `scormBridge's complete must be "seen" or "manual" (received "never")`,
      '{{scormBridge}}',
    )
  })

  it('starts each build and each instance with fresh state', () => {
    expect(learningPackages.state?.build?.()).toEqual({
      run: null,
      result: null,
    })
    expect(learningPackages.state?.instance?.()).toEqual({ devNoticed: false })
  })
})
