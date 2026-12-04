# validation.js

## Responsibility

Run a [Standard Schema](https://standardschema.dev) (v1) and say what failed: the schema's own messages, with each path written as kiss writes one. It is designed as the one validation interface config and model schemas share (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-04 section); nothing calls it yet. It only checks: a schema's output, with its defaults, coercions and dropped keys, is never handed on, so adding a schema changes nothing a passing value does (the operator's decision, 2026-12-04).

## Public interface

- `isSchema(value)` → `boolean`: an object or function carrying `~standard` with `version: 1` and a `validate` function.
- `validate(schema, value)` → `Promise<ValidationIssue[]>`: what the schema finds wrong, empty when the value passes. It waits for a schema that validates asynchronously.
- `validateSync(schema, value, where)` → `ValidationIssue[]`: the same for a caller that cannot wait. A schema that answers with a Promise throws `<where>: its schema validates asynchronously, and it is checked while new Kiss() runs`.
- `pathOf(path)` → `string`: an issue path as kiss writes one, `tags[0].name`. A segment is a key or `{ key }`; an index is `[n]`, any later key `.key`; empty for the value as a whole.
- `issueLine(where, issue)` → `<where>: <path>: <message>`, or `<where>: <message>` with no path.
- Typedef `ValidationIssue`: `{ message, path }`, `path` already written by `pathOf`.

## Depends on

Nothing. It is a leaf, so an extension file, `lib/extensions.js`, `lib/config.js` and `lib/page-registry.js` can each import it first without a cycle.

## Depended on by

None yet; `test/unit/validation.test.js`.

## Non-obvious behavior

- **Config is not to use `issueLine` (designed; no caller yet).** A config sentence names its key with no colon (`config.packages.dir must be a build-relative folder (received 3)`), so a kiss-written config schema's issue is to carry the whole sentence, thrown unchanged. `issueLine` is the shape for a value with a source, such as a model record.
- **`validateSync`'s throw guards against kiss's own mistake.** Only kiss's own schemas reach config, and no site registers an extension, so a Promise there means a kiss schema was written asynchronously.
- **A success's `value` is ignored.** The spec leaves it to each library whether the value is transformed, so reading it would make a site's output depend on which library it chose.
