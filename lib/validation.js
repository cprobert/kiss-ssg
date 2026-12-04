/**
 * Run a Standard Schema (https://standardschema.dev, v1) and say what failed.
 * The one validation interface config and model schemas share (the contract
 * plan's 2026-12-04 section). It only checks: a schema's output, with its
 * defaults, coercions and dropped keys, is never handed on, so adding a
 * schema changes nothing a passing value does.
 *
 * A leaf: it imports nothing, so an extension file, `lib/extensions.js`,
 * `lib/config.js` and `lib/page-registry.js` can all import it first.
 */

/**
 * One thing a schema found wrong: its message, and where in the value, as
 * kiss writes a path (`blog.tags[0]`), empty for the value as a whole.
 *
 * @typedef {{ message: string, path: string }} ValidationIssue
 */

/**
 * A Standard Schema issue path segment: a key, or an object holding one.
 *
 * @typedef {PropertyKey | { key: PropertyKey }} PathSegment
 */

/**
 * What a Standard Schema's `validate` answers: issues on a failure.
 *
 * @typedef {{ issues?: ReadonlyArray<{ message: string, path?: ReadonlyArray<PathSegment> }> | undefined }} StandardResult
 */

/**
 * A Standard Schema v1, as much of it as kiss reads.
 *
 * @typedef {{ '~standard': { version: 1, validate: (value: unknown) => StandardResult | Promise<StandardResult> } }} StandardSchema
 */

/**
 * Whether `value` is a Standard Schema v1: an object (or function) carrying
 * `~standard` with `version: 1` and a `validate` function.
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSchema(value) {
  if ((typeof value !== 'object' && typeof value !== 'function') || !value)
    return false
  const props =
    /** @type {{ '~standard'?: { version?: unknown, validate?: unknown } }} */ (
      value
    )['~standard']
  return (
    Boolean(props) &&
    props?.version === 1 &&
    typeof props?.validate === 'function'
  )
}

/**
 * A Standard Schema issue path as kiss writes one: a key after the first as
 * `.key`, an index as `[0]`. A segment is a key or `{ key }`.
 *
 * @param {ReadonlyArray<PathSegment> | undefined} path
 * @returns {string}
 */
export function pathOf(path) {
  let out = ''
  for (const segment of path ?? []) {
    const key =
      typeof segment === 'object' && segment !== null ? segment.key : segment
    if (typeof key === 'number') out += `[${key}]`
    else {
      const name = typeof key === 'symbol' ? (key.description ?? '') : key
      out += out === '' ? name : `.${name}`
    }
  }
  return out
}

/**
 * @param {StandardResult} result
 * @returns {ValidationIssue[]}
 */
const issuesOf = (result) =>
  result && result.issues
    ? [...result.issues].map((issue) => ({
        message: String(issue?.message ?? 'is not valid'),
        path: pathOf(issue?.path),
      }))
    : []

/**
 * What `schema` finds wrong with `value`: empty when it passes. Waits for a
 * schema that validates asynchronously.
 *
 * @param {StandardSchema} schema
 * @param {unknown} value
 * @returns {Promise<ValidationIssue[]>}
 */
export async function validate(schema, value) {
  return issuesOf(await schema['~standard'].validate(value))
}

/**
 * The same, for a caller that cannot wait (config, inside `new Kiss()`). A
 * schema that answers with a Promise throws: the spec's own advice for a
 * synchronous consumer. Only kiss's own schemas reach this, so it guards
 * against kiss's mistake, not a site's.
 *
 * @param {StandardSchema} schema
 * @param {unknown} value
 * @param {string} where what is being checked, for the throw (`config.packages`)
 * @returns {ValidationIssue[]}
 */
export function validateSync(schema, value, where) {
  const result = schema['~standard'].validate(value)
  if (result instanceof Promise)
    throw new TypeError(
      `${where}: its schema validates asynchronously, and it is checked while new Kiss() runs`,
    )
  return issuesOf(result)
}

/**
 * One issue as a line: `<where>: <path>: <message>`, or `<where>: <message>`
 * for the value as a whole.
 *
 * @param {string} where the value's source (`blog/post-1.json`)
 * @param {ValidationIssue} issue
 * @returns {string}
 */
export function issueLine(where, issue) {
  return issue.path === ''
    ? `${where}: ${issue.message}`
    : `${where}: ${issue.path}: ${issue.message}`
}
