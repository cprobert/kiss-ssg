// The build state of an instance, for a test that reads it or hands it to a
// module function (planning/plans/2026-11-29-phase-3-build-state.md § 6).
import { stateOf } from '../../lib/build-state.js'

export { stateOf }

/**
 * Resolves once the instance's file watcher has finished its first scan.
 * Read when called, so a watcher started after the call is not seen.
 *
 * @param {object} kiss
 * @returns {Promise<unknown>}
 */
export const watcherReady = (kiss) => stateOf(kiss).watch.watcher.ready

/**
 * Waits until the rebuild queue has nothing in flight, including the
 * follow-up run each one starts from its pending slot.
 *
 * @param {object} kiss
 */
export async function rebuildSettled(kiss) {
  while (stateOf(kiss).watch.inFlight) await stateOf(kiss).watch.inFlight
}
