/** @type {import('./extensions.js').Extension} */
export const purge: import("./extensions.js").Extension;
export type BuildState = import("./build-state.js").BuildState;
/**
 * One build's purge state, reset with the build: the step's latch and what
 * it purged.
 */
export type PurgeBuildState = {
    /**
     * the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot purge twice
     */
    run: Promise<void> | null;
    /**
     * each stylesheet purged, `null` when the step did not run
     */
    result: import("./css-purge.js").PurgeResult[] | null;
};
