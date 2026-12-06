import fs from 'fs-extra'
import os from 'node:os'
import path from 'node:path'

// Creates an isolated site under the OS temp dir. Paths are returned with
// forward slashes because the engine compares and slices paths as posix.
export async function makeSite(files = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kiss-'))
  const root = dir.replace(/\\/g, '/')
  for (const [rel, content] of Object.entries(files)) {
    // A Buffer is written as its bytes (an image a browser test serves);
    // any other non-string is JSON, as a model file is.
    const body =
      typeof content === 'string' || Buffer.isBuffer(content)
        ? content
        : JSON.stringify(content)
    await fs.outputFile(path.join(dir, rel), body)
  }
  return {
    root,
    src: `${root}/src`,
    build: `${root}/public`,
    folders: { src: `${root}/src`, build: `${root}/public` },
    read: (rel) => fs.readFile(path.join(dir, rel), 'utf8'),
    exists: (rel) => fs.pathExists(path.join(dir, rel)),
    touch: (rel, content) => fs.outputFile(path.join(dir, rel), content),
    cleanup: () => fs.remove(dir),
  }
}

export async function waitFor(
  predicate,
  { timeout = 10000, interval = 25 } = {},
) {
  const start = Date.now()
  for (;;) {
    if (await predicate()) return
    if (Date.now() - start > timeout) throw new Error('waitFor: timed out')
    await new Promise((r) => setTimeout(r, interval))
  }
}
