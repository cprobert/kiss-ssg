import path from 'node:path'
import fs from 'fs-extra'
import { globFiles, hashId, isUrlModel, posixPath, redactUrl } from './utils.js'
import { fetchModel } from './fetch-policy.js'

// A model string as kiss prints it when it is not one it fetches. A file or a
// folder name is shown as written. Anything written as `scheme://…` is a URL
// with a scheme kiss does not fetch (`ftp://user:pass@host/data.json`), and is
// shown the way `redactUrl` shows any URL: no credentials, no query value.
const shownModel = (model) =>
  /^\s*[a-z][a-z0-9+.-]*:\/\//i.test(model) ? redactUrl(model) : model

// Whether `target` is a file or a folder, for the hint a failed name carries
// when its sibling form exists.
// A folder model's folder, by the one test its read uses: `lstat`, so a
// symlink is not followed into a folder, as it never was.
const isFolder = (target) =>
  fs.existsSync(target) && fs.lstatSync(target).isDirectory()

const kindOf = (target) => {
  try {
    const stat = fs.statSync(target)
    return stat.isDirectory() ? 'folder' : stat.isFile() ? 'file' : null
  } catch {
    return null
  }
}

// The failed lookup returns `null` and says nothing: the caller throws, and
// `lib/page-registry.js` logs that message once.
export function readModelFile(modelsDir, file) {
  const modelPath = `${modelsDir}/${file}`
  if (fs.existsSync(modelPath))
    return JSON.parse(fs.readFileSync(modelPath, 'utf8'))
  return null
}

/**
 * Each record of a folder model with the file it came from, relative to the
 * models folder (`blog/post-1.json`), in the order the folder model's array
 * has them: what a model schema names a failing record by. A file holding a
 * falsy value (`null`, `false`, `0`) is dropped with its name, so the two
 * stay aligned.
 *
 * @param {string} modelsDir
 * @param {string} folder
 * @returns {{ file: string, data: any }[]}
 */
export function readRecordsFromFolder(modelsDir, folder) {
  const folderPath = `${modelsDir}/${folder}`
  if (!isFolder(folderPath)) return []
  const root = posixPath(modelsDir)
  return globFiles(folderPath, '*.json')
    .map((found) => {
      const file = path.posix.relative(root, found)
      return { file, data: readModelFile(modelsDir, file) }
    })
    .filter((record) => Boolean(record.data))
}

export async function resolveModel(
  model,
  { modelsDir, logger, fetchImpl = globalThis.fetch, fetchConfig },
) {
  switch (typeof model) {
    case 'string': {
      if (isUrlModel(model)) {
        try {
          const data = await fetchModel(model, {
            ...fetchConfig,
            fetchImpl,
            logger,
          })
          return { id: model, data }
        } catch (error) {
          // Redacted, like every message `fetchModel` builds. Not logged here:
          // the catch in `lib/page-registry.js` owns the line, so the context
          // is in the message. `.error` stays for the code that reads it.
          // The fetch's own messages already name the (redacted) URL; context
          // is added only where the cause lacks it.
          const shown = redactUrl(model)
          const message = String(error?.message ?? error)
          throw Object.assign(
            new Error(
              message.includes(shown)
                ? message
                : `Error getting model from ${shown}: ${message}`,
              { cause: error },
            ),
            { error },
          )
        }
      }
      const dir = String(modelsDir).replace(/\/+$/, '')
      if (model.endsWith('.json')) {
        const data = readModelFile(modelsDir, model)
        if (data) return { id: model, data }
        const bare = model.slice(0, -'.json'.length)
        const hint =
          kindOf(`${dir}/${bare}`) === 'folder'
            ? ` — ${dir}/${shownModel(bare)}/ is a folder: write model: '${shownModel(bare)}' to read the .json files in it`
            : ''
        throw new Error(`Model not found: ${shownModel(model)}${hint}`)
      }
      // Each record's file comes back beside it, from this one read: a model
      // schema names a failing record by it, and a second read could find
      // the folder changed (Codex, at the phase exit).
      // A folder that is there with no record in it is a site with nothing
      // to list yet (a blog before its first post), so it resolves to no
      // records; only a folder that is not there fails (#110).
      if (isFolder(`${modelsDir}/${model}`)) {
        const records = readRecordsFromFolder(modelsDir, model)
        return {
          id: model,
          data: records.map((record) => record.data),
          files: records.map((record) => record.file),
        }
      }
      const hint =
        kindOf(`${dir}/${model}.json`) === 'file'
          ? ` — ${dir}/${shownModel(model)}.json exists: write model: '${shownModel(model)}.json' to read that file`
          : ''
      throw new Error(`Model folder not found: ${shownModel(model)}${hint}`)
    }
    case 'object':
      return { id: hashId(model), data: model }
    case 'undefined':
      return { data: {} }
    default:
      throw new Error(`Unexpected model type: ${typeof model}`)
  }
}
