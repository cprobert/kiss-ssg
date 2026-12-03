/** @type {import('./extensions.js').Extension} */
export const images: import("./extensions.js").Extension;
export type BuildState = import("./build-state.js").BuildState;
/**
 * One build's image state, reset with the build: the step's latch and the
 * report's counts.
 */
export type ImagesBuildState = {
    /**
     * the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot encode twice
     */
    run: Promise<void> | null;
    /**
     * the counts the report's `images` carries, `null` when no `{{image}}` was rendered or the encode did not run
     */
    result: import("./build-report.js").BuildImages | null;
};
/**
 * The instance's image state, kept across builds.
 */
export type ImagesInstanceState = {
    /**
     * every variant the last encode wrote, absolute: the next one removes those no page asks for any more
     */
    outputs: Set<string>;
};
