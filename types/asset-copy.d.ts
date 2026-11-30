/**
 * Queues one copy of `sourceDir` into `targetDir` (`copyAssets()`, the start, a watch re-copy), and
 * records what it owns once it has run. Returns the queued run.
 *
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @param {string} sourceDir
 * @param {string} targetDir
 * @param {boolean} [watch] tracked by the rebuild queue instead of registration results
 * @param {string} [directory] what relative paths resolve against
 */
export function copyAssetFolder(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">, sourceDir: string, targetDir: string, watch?: boolean, directory?: string): Promise<{
    id: string;
    data: any;
    missing?: undefined;
    sass?: undefined;
    refused?: undefined;
    error?: undefined;
} | {
    id: string;
    data: any;
    missing: boolean;
    sass: import("./assets.js").SassResult[];
    refused?: undefined;
    error?: undefined;
} | {
    id: string;
    data: string;
    sass: import("./assets.js").SassResult[];
    refused: string[];
    missing?: undefined;
    error?: undefined;
} | {
    id: string;
    data: any;
    error: any;
    sass: import("./assets.js").SassResult[];
    missing?: undefined;
    refused?: undefined;
}>;
/** @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state */
export function queuePipeline(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): void;
export function canonical(p: any): string;
export function assetCopyKey(sourceDir: any, targetDir: any): string;
export type BuildState = import("./build-state.js").BuildState;
