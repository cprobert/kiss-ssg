import { describe, it, expect, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createLogger, silentLogger } from '../../lib/logger.js'

const METHODS = [
  'banner',
  'info',
  'success',
  'highlight',
  'notice',
  'warn',
  'error',
  'debug',
  'plain',
]

describe('createLogger', () => {
  it('exposes the full interface', () => {
    const logger = createLogger()
    for (const m of METHODS) expect(typeof logger[m]).toBe('function')
  })

  it('writes errors to console.error and info to console.log', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const logger = createLogger()
    logger.info('hello')
    logger.error('bad')
    expect(log).toHaveBeenCalledTimes(1)
    expect(String(log.mock.calls[0][0])).toContain('hello')
    expect(String(error.mock.calls[0][0])).toContain('bad')
    log.mockRestore()
    error.mockRestore()
  })

  it('only emits debug when verbose', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    createLogger().debug('x')
    expect(debug).not.toHaveBeenCalled()
    createLogger({ verbose: true }).debug('x')
    expect(debug).toHaveBeenCalledTimes(1)
    debug.mockRestore()
  })

  it('silentLogger writes nothing', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    silentLogger.info('x')
    silentLogger.banner('x')
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })
})

// `process.exit()` drops whatever is still queued for a piped stdout: on
// Linux, 300,001 bytes printed then `process.exit(0)` delivered exactly
// 65,536 (measured 2026-12-06). So `kiss-ssg css --json | jq` was cut short,
// and the gates' failure output lost the assertion in CI.
describe('exitWhenWritten', () => {
  const child = (code) =>
    spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { exitWhenWritten } from ${JSON.stringify(pathToFileURL(path.resolve('lib/logger.js')).href)}
console.log('x'.repeat(300000))
console.error('e'.repeat(100000))
await exitWhenWritten(${code})
console.log('never printed')`,
      ],
      { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 },
    )

  it('exits only once everything printed has been written to a pipe', () => {
    const run = child(0)
    expect(run.stdout.length).toBe(300001)
    expect(run.stderr.length).toBe(100001)
    expect(run.status).toBe(0)
  })

  // The class, not the case: the published command line and the scripts
  // whose output is read through a pipe (CI's gates log, the bench child's
  // samples, the pre-commit hook's list) end only through `exitWhenWritten`.
  it.each([
    'bin/kiss-ssg.js',
    'scripts/gates.mjs',
    'scripts/bench.mjs',
    'scripts/check-staged-format.mjs',
  ])('%s calls process.exit() nowhere but in a comment', (file) => {
    const code = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => !/^\s*(\/\/|\*)/.test(line))
    expect(code.filter((line) => line.includes('process.exit('))).toEqual([])
  })

  it('exits with the code it was given, and runs nothing after it', () => {
    const run = child(3)
    expect(run.status).toBe(3)
    expect(run.stdout).not.toContain('never printed')
  })
})
