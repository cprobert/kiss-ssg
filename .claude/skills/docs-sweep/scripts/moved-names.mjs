// Moved names, for the docs-sweep scanner.
//
// When a function leaves a `lib/` file, every doc that names it beside its
// old home goes stale, and nothing fails: the lesson "grep each moved name"
// was retired into CLAUDE.md and still came back (the purge and images,
// consent and phase-4-exit logs, 2026-12-03 to 2026-12-06). This finds them
// mechanically. It is pure, so scope.mjs gathers the git diff and the files
// and this decides; the docs-sweep skill still judges each line it lists,
// because a line can name the old home on purpose (history, "moved from").

// A declaration of a name: `function x`, `async function x`, `const x =`,
// each optionally exported. The name is group 1.
const DECLARATION =
  /^(?:export\s+)?(?:(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)|const\s+([A-Za-z_$][\w$]*)\s*=)/

const declared = (line) => {
  const match = DECLARATION.exec(line)
  return match ? (match[1] ?? match[2]) : null
}

const basename = (file) => file.slice(file.lastIndexOf('/') + 1)

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The names each `lib/*.js` file of a unified diff no longer declares: a
 * declaration on a removed line that no added line of the same file brings
 * back.
 *
 * @param {string} diff `git diff <base>...HEAD -- lib`
 * @returns {{ file: string, name: string }[]} in diff order, each pair once
 */
export function removedDeclarations(diff) {
  /** @type {Map<string, { removed: string[], added: Set<string> }>} */
  const files = new Map()
  let current = null
  for (const line of diff.split('\n')) {
    const header = /^diff --git a\/(\S+) b\//.exec(line)
    if (header) {
      current = /^lib\/[^/]+\.js$/.test(header[1]) ? header[1] : null
      if (current && !files.has(current))
        files.set(current, { removed: [], added: new Set() })
      continue
    }
    if (!current || line.startsWith('---') || line.startsWith('+++')) continue
    const sign = line[0]
    if (sign !== '-' && sign !== '+') continue
    const name = declared(line.slice(1))
    if (!name) continue
    const entry = files.get(current)
    if (sign === '-') entry.removed.push(name)
    else entry.added.add(name)
  }
  const out = []
  for (const [file, { removed, added }] of files)
    for (const name of new Set(removed))
      if (!added.has(name)) out.push({ file, name })
  return out
}

/**
 * Where each removed name lives now, and every doc line that names it beside
 * the file it left without naming a file it lives in now.
 *
 * @param {Object} input
 * @param {{ file: string, name: string }[]} input.removed from `removedDeclarations`
 * @param {Record<string, string>} input.lib each `lib/*.js` as it is now, by path
 * @param {Record<string, string>} input.docs each doc to search, by path
 * @returns {{ name: string, from: string, now: string[], lines: string[] }[]}
 * `now` is empty for a name no `lib/` file declares any more; `lines` are
 * `path:line` followed by the line, trimmed
 */
export function movedNames({ removed, lib, docs }) {
  return removed
    .map(({ file, name }) => {
      const now = Object.keys(lib)
        .filter((path) =>
          lib[path].split('\n').some((line) => declared(line) === name),
        )
        .sort()
      return { name, from: file, now }
    })
    .filter(({ from, now }) => !now.includes(from))
    .map(({ name, from, now }) => {
      const named = new RegExp(`\\b${escape(name)}\\b`)
      // The old home is its file, or its AIKB doc (`AIKB/build-finish.md`).
      // A file name ends where no word character, nor a dot and one, follows:
      // `cache-headers.js` is not found in `cache-headers.json` or
      // `.js.map`, and is found at the end of a sentence (Copilot, PR #120).
      const home = (file) => {
        const module = basename(file).replace(/\.js$/, '')
        return new RegExp(
          `\\b${escape(module)}\\.js(?!\\w|\\.\\w)|AIKB/${escape(module)}\\.md`,
        )
      }
      const old = home(from)
      const homes = now.map(home)
      const lines = []
      for (const [path, text] of Object.entries(docs)) {
        if (path === from) continue
        text.split('\n').forEach((line, index) => {
          if (!named.test(line) || !old.test(line)) return
          if (homes.some((pattern) => pattern.test(line))) return
          lines.push(`${path}:${index + 1}: ${line.trim().slice(0, 160)}`)
        })
      }
      return { name, from, now, lines }
    })
}
