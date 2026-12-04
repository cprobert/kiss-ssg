import { describe, it, expect } from 'vitest'
import { CHECKS } from '../../lib/audit.js'
import { consentAuditChecks } from '../../lib/consent-audit.js'
import { auditContributions } from '../../lib/extensions.js'

// The consent manager's checks are a contribution to the audit (move 2).
// What each check finds is tested in test/unit/audit-consent.test.js, which
// hands this contribution to auditBuild; this file holds its ids to the
// public CHECKS list and the registry to one owner per id.
describe('consentAuditChecks', () => {
  it('runs the eight consent ids, each in CHECKS, in their CHECKS order', () => {
    expect([...consentAuditChecks.ids]).toEqual(
      CHECKS.filter((id) => id.startsWith('consent-')),
    )
  })
})

describe('auditContributions', () => {
  it("is the consent extension's contribution, and no id has two owners", () => {
    const contributions = auditContributions()
    expect(contributions).toEqual([consentAuditChecks])
    const ids = contributions.flatMap((c) => [...c.ids])
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(CHECKS).toContain(id)
  })
})
