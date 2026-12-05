# validation.js

## Responsibility

Run a [Standard Schema](https://standardschema.dev) (v1) and say what failed: the schema's own messages, with each path written as kiss writes one. It is the one validation interface config and model schemas share (`planning/plans/2026-12-02-extension-contract.md`, the 2026-12-04 section): the four extension config keys whose resolver only checks (`packages`, `assets.purge`, `assets.images`, `audit`) run through it now, and model schemas are designed to. It only checks: a schema's output, with its defaults, coercions and dropped keys, is never handed on, so adding a schema changes nothing a passing value does (the operator's decision, 2026-12-04).

## Public interface

- `schemaOf(problem)` → a kiss-written Standard Schema (`vendor: 'kiss'`) from a check that returns the problem as one whole sentence, or `null`. The sentence is the one issue, with no path.
- `throwFirst(issues)`: throws the first issue's message unchanged, as an `Error`; returns when there is none.
- `isSchema(value)` → `boolean`: an object or function carrying `~standard` with `version: 1` and a `validate` function.
- `validate(schema, value)` → `Promise<ValidationIssue[]>`: what the schema finds wrong, empty when the value passes. It waits for a schema that validates asynchronously.
- `validateSync(schema, value, where)` → `ValidationIssue[]`: the same for a caller that cannot wait. A schema that answers with a native Promise throws `<where>: its schema validates asynchronously, and it is checked while new Kiss() runs` (the spec's own `instanceof Promise` test; a thenable that is not a Promise is read as a result).
- `pathOf(path)` → `string`: an issue path as kiss writes one, `tags[0].name`. A segment is a key or `{ key }`; an index is `[n]`, any later key `.key`; empty for the value as a whole.
- `issueLine(where, issue)` → `<where>: <path>: <message>`, or `<where>: <message>` with no path.
- Typedef `ValidationIssue`: `{ message, path, segments }`, `path` already written by `pathOf` and `segments` the raw keys (`['tags', 1]`, a `{ key }` segment unwrapped), so a reader can tell an index from a key that only prints like one (`'[4]'`). A model schema names a folder's record by its first segment (`lib/page-registry.js`).
- Typedefs `StandardSchema`, `StandardResult` and `PathSegment`: as much of the Standard Schema v1 shape as kiss reads (`~standard.version`, `vendor`, `validate`; a result's `value` and `issues`; a path segment as a key or `{ key }`). `StandardSchema` is `lib/kiss.js`' public `KissSchema`, read through a type-only import: written once, and this module's declaration stays out of the public type closure, which the reference runs from here to `kiss.d.ts`, never back.

## Depends on

Nothing at runtime; one JSDoc type, `KissSchema`, from `lib/kiss.js`. It is a leaf, so an extension file, `lib/extensions.js`, `lib/config.js` and `lib/page-registry.js` can each import it first without a cycle.

## Depended on by

The four config resolvers that only check, each running its own schema through `validateSync` and `throwFirst`: `lib/css-purge.js` (`PURGE_SCHEMA`, `assets.purge`), `lib/images.js` (`IMAGES_SCHEMA`, `assets.images`) and `lib/learning-packages.js` (`packagesSchema`, `packages`); and, since move 2, `lib/launch-audit.js` (`audit`); since move 3, `lib/hosting.js` (the four hosting keys). And a page's model schema: `lib/page-registry.js` (`isSchema` at registration, `validate` per record, `pathOf` for a folder's record path), since move 4. `test/unit/validation.test.js`; `test/unit/extension-config-messages.test.js` pins their 22 sentences word for word.

## Non-obvious behavior

- **Config never uses `issueLine`.** A config sentence names its key with no colon (`config.packages.dir must be a build-relative folder (received 3)`), so a config schema's issue carries the whole sentence, and its resolver throws it unchanged with `throwFirst`. `issueLine` is the shape for a value with a source, such as a model record.
- **The resolver runs its schema, not the registry.** Tests and `lib/responsive-images.js` call `resolvePurge` and `resolveImages` directly, so a check that only `resolveExtensionConfig` ran would be skipped for them (the plan's pulse 1 note).
- **`validateSync`'s throw guards against kiss's own mistake.** Only kiss's own schemas reach config, and no site registers an extension, so a Promise there means a kiss schema was written asynchronously.
- **A success's `value` is ignored.** The spec leaves it to each library whether the value is transformed, so reading it would make a site's output depend on which library it chose.
