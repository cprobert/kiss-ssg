/** @type {import('./extensions.js').Extension} */
export const learningPackages: import("./extensions.js").Extension;
export type BuildState = import("./build-state.js").BuildState;
/**
 * One build's packages state, reset with the build: the step's latch and
 * what it wrote.
 */
export type PackagesBuildState = {
    /**
     * the one run of the step in this build, held as its promise so the two complete() calls of the nested pattern cannot write a zip twice
     */
    run: Promise<void> | null;
    /**
     * what the step wrote, `null` when no page is in a package, packaging is off, or the build failed
     */
    result: import("./packages.js").PackageResult[] | null;
};
/**
 * The instance's packages state, kept across builds.
 */
export type PackagesInstanceState = {
    /**
     * said once per instance: a dev build writes no packages
     */
    devNoticed: boolean;
};
