import { describe, it, expect } from 'vitest'
import {
  isSchema,
  schemaOf,
  throwFirst,
  pathOf,
  validate,
  validateSync,
  issueLine,
} from '../../lib/validation.js'

/** A hand-written Standard Schema v1 that answers with `result`. */
const schemaAnswering = (result) => ({
  '~standard': { version: 1, vendor: 'test', validate: () => result },
})

describe('isSchema', () => {
  it('knows a Standard Schema v1 by its ~standard property', () => {
    expect(isSchema(schemaAnswering({ value: 1 }))).toBe(true)
    const fn = Object.assign(() => {}, {
      '~standard': { version: 1, vendor: 'f', validate: () => ({}) },
    })
    expect(isSchema(fn)).toBe(true)
  })

  it('refuses anything else', () => {
    for (const value of [
      null,
      undefined,
      'schema',
      {},
      { '~standard': { version: 2, validate: () => ({}) } },
      { '~standard': { version: 1, validate: 'no' } },
    ])
      expect(isSchema(value)).toBe(false)
  })
})

describe('pathOf', () => {
  it('writes keys with dots and indexes in brackets, reading { key } segments', () => {
    expect(pathOf(['tags', 0, { key: 'name' }])).toBe('tags[0].name')
    expect(pathOf([{ key: 2 }, 'title'])).toBe('[2].title')
    expect(pathOf([Symbol('meta')])).toBe('meta')
  })

  it('is empty for the value as a whole', () => {
    expect(pathOf(undefined)).toBe('')
    expect(pathOf([])).toBe('')
  })
})

describe('validate', () => {
  it('is empty for a value that passes, whatever the schema hands back', async () => {
    expect(await validate(schemaAnswering({ value: 'changed' }), 'x')).toEqual(
      [],
    )
  })

  it('lists each issue with its path, printed and as raw keys', async () => {
    const schema = schemaAnswering({
      issues: [
        { message: 'is required', path: ['title'] },
        { message: 'must be a string', path: ['tags', { key: 1 }] },
        { message: 'is not an object' },
        // A key that only prints like an index: the raw keys tell them apart.
        { message: 'odd', path: ['[4]'] },
      ],
    })
    expect(await validate(schema, {})).toEqual([
      { message: 'is required', path: 'title', segments: ['title'] },
      { message: 'must be a string', path: 'tags[1]', segments: ['tags', 1] },
      { message: 'is not an object', path: '', segments: [] },
      { message: 'odd', path: '[4]', segments: ['[4]'] },
    ])
  })

  it('waits for a schema that validates asynchronously', async () => {
    const schema = schemaAnswering(
      Promise.resolve({ issues: [{ message: 'no', path: ['a'] }] }),
    )
    expect(await validate(schema, {})).toEqual([
      { message: 'no', path: 'a', segments: ['a'] },
    ])
  })
})

describe('validateSync', () => {
  it('answers without waiting', () => {
    expect(
      validateSync(schemaAnswering({ issues: [{ message: 'bad' }] }), 1, 'x'),
    ).toEqual([{ message: 'bad', path: '', segments: [] }])
  })

  it('throws, naming what was checked, when the schema answers with a Promise', () => {
    expect(() =>
      validateSync(
        schemaAnswering(Promise.resolve({ value: 1 })),
        1,
        'config.packages',
      ),
    ).toThrow(
      'config.packages: its schema validates asynchronously, and it is checked while new Kiss() runs',
    )
  })
})

describe('schemaOf and throwFirst', () => {
  const positive = schemaOf((v) =>
    typeof v === 'number' && v > 0
      ? null
      : `x must be positive (received ${v})`,
  )

  it('makes a Standard Schema that passes a value its check finds nothing in', () => {
    expect(isSchema(positive)).toBe(true)
    expect(positive['~standard'].vendor).toBe('kiss')
    expect(validateSync(positive, 3, 'x')).toEqual([])
  })

  it('carries the whole sentence as the one issue, with no path', () => {
    expect(validateSync(positive, -1, 'x')).toEqual([
      { message: 'x must be positive (received -1)', path: '', segments: [] },
    ])
  })

  it('throws the first message unchanged, and nothing when there is none', () => {
    expect(() => throwFirst(validateSync(positive, -1, 'x'))).toThrow(
      new Error('x must be positive (received -1)'),
    )
    expect(() => throwFirst([])).not.toThrow()
  })
})

describe('issueLine', () => {
  it('names the source, the path and the message', () => {
    expect(
      issueLine('blog/post-1.json', { message: 'is required', path: 'title' }),
    ).toBe('blog/post-1.json: title: is required')
    expect(issueLine('blog.json', { message: 'is not a list', path: '' })).toBe(
      'blog.json: is not a list',
    )
  })
})
