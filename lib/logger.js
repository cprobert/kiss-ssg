// The only module allowed to import `colors`. It extends String.prototype as
// a side effect; nothing else in lib/ may rely on that.
import colors from 'colors'

const paint = (color, args) =>
  args.map((a) => (typeof a === 'string' ? colors[color](a) : a))

export function createLogger({ verbose = false, silent = false } = {}) {
  const out =
    (fn, color) =>
    (...args) => {
      if (!silent) fn(...paint(color, args))
    }
  return {
    verbose,
    banner: out(console.log, 'zebra'),
    info: out(console.log, 'grey'),
    success: out(console.log, 'green'),
    highlight: out(console.log, 'blue'),
    notice: out(console.log, 'cyan'),
    warn: out(console.warn, 'yellow'),
    error: out(console.error, 'red'),
    debug: (...args) => {
      if (!silent && verbose) console.debug(...paint('grey', args))
    },
    plain: (...args) => {
      if (!silent) console.log(...args)
    },
  }
}

export const silentLogger = createLogger({ silent: true })
export default createLogger()

/**
 * Ends the process with `code` once everything already printed has been
 * handed to the OS. `process.exit()` drops what is still queued for a piped
 * stdout: on Linux, 300,001 bytes printed then `process.exit(0)` delivered
 * exactly 65,536 (measured 2026-12-06), so `kiss-ssg css --json | jq` was cut
 * short. A write's callback runs after every earlier write to its stream, so
 * an empty write on each stream is the point both have drained. It never
 * resolves: the process ends.
 *
 * @param {number} code
 * @returns {Promise<never>}
 */
export async function exitWhenWritten(code) {
  process.exitCode = code
  await Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write('', () => resolve())),
    ),
  )
  process.exit(code)
}
