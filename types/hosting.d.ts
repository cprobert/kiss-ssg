/** @type {import('./extensions.js').Extension} */
export const hosting: import("./extensions.js").Extension;
export type BuildState = import("./build-state.js").BuildState;
export type KissHost = import("./config.js").KissHost;
export type ConfigTools = import("./extensions.js").ConfigTools;
export type StepContext = import("./extensions.js").StepContext;
/**
 * One build's hosting state, reset with the build.
 */
export type HostingBuildState = {
    /**
     * the one run of each writer in this build, held as its promise so the two complete() calls of the nested pattern cannot write a file twice — the second of them would be writing into a staging folder the first has already discarded, recreating it
     */
    runs: {
        redirects: Promise<void> | null;
        cacheHeaders: Promise<void> | null;
    };
    /**
     * the report's `cacheHeaders` section, `null` when the writer wrote nothing or did not run
     */
    cacheHeaders: import("./build-report.js").BuildCacheHeaders | null;
    /**
     * whether this build's redirects writer had aliases and no format chosen: `host-unset` reads it
     */
    redirectsUnset: boolean;
};
