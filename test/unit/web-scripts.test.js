import { describe, it, expect } from 'vitest'
import * as webScripts from '../../lib/web-scripts.js'
import * as consent from '../../lib/consent.js'

// The four moved out of lib/consent.js (move 2) are the same objects through
// the re-export, so no consent caller sees a change. Their behaviour is
// tested where it always was, in test/unit/consent.test.js.
describe('lib/web-scripts.js', () => {
  it('is what lib/consent.js re-exports, the same objects', () => {
    for (const name of [
      'scriptKind',
      'matchesHost',
      'TRACKER_ORIGINS',
      'ADS_CMP_SIGNATURES',
    ])
      expect(consent[name]).toBe(webScripts[name])
  })

  it('answers as it did in lib/consent.js', () => {
    expect(webScripts.scriptKind(undefined, undefined)).toBe('classic')
    expect(webScripts.scriptKind('module')).toBe('module')
    expect(webScripts.scriptKind('text/plain')).toBeNull()
    expect(
      webScripts.matchesHost(
        'https://www.googletagmanager.com/gtm.js',
        webScripts.TRACKER_ORIGINS,
      ),
    ).toBe(true)
    expect(
      webScripts.matchesHost(
        'https://www.google.com/maps/embed',
        webScripts.TRACKER_ORIGINS,
      ),
    ).toBe(true)
    expect(
      webScripts.matchesHost(
        'https://www.google.com/search',
        webScripts.TRACKER_ORIGINS,
      ),
    ).toBe(false)
  })
})
