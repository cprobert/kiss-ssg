/** @typedef {import('./build-state.js').BuildState} BuildState */
/** @typedef {import('./build-state.js').StackEntry} StackEntry */
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'registry'|'render'|'assets'|'build'|'watch'>} state
 * @returns {Promise<void>}
 */
export function replaySession(state: Pick<BuildState, "site" | "staging" | "failures" | "registry" | "render" | "assets" | "build" | "watch">): Promise<void>;
/**
 * @param {BuildState} state
 * @returns {Promise<void>}
 */
export function requestReplay(state: BuildState): Promise<void>;
/**
 * @param {BuildState} state
 * @param {StackEntry[]} entries
 * @returns {Promise<void>}
 */
export function requestRebuild(state: BuildState, entries: StackEntry[]): Promise<void>;
/**
 * @param {BuildState} state
 * @returns {Promise<void>}
 */
export function runRebuildQueue(state: BuildState): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 * @param {StackEntry[]} entries
 * @returns {Promise<void>}
 */
export function rebuildEntries(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "assets" | "build">, entries: StackEntry[]): Promise<void>;
/**
 * @param {BuildState} state
 * @param {string} event
 * @param {string} changedPath
 * @returns {Promise<void>}
 */
export function handleChange(state: BuildState, event: string, changedPath: string): Promise<void>;
/**
 * @param {BuildState} state
 * @param {string|null} entry
 */
export function startWatching(state: BuildState, entry: string | null): void;
/**
 * @param {Pick<BuildState, 'render'|'assets'|'build'>} state
 * @param {[string, string][]} assets each edited asset with its watcher event
 * @returns {StackEntry[]}
 */
export function imagePagesFor(state: Pick<BuildState, "render" | "assets" | "build">, assets: [string, string][]): StackEntry[];
/**
 * @param {Pick<BuildState, 'assets'>} state
 * @param {string} changed
 * @returns {string}
 */
export function builtAssetPath(state: Pick<BuildState, "assets">, changed: string): string;
/**
 * @param {Pick<BuildState, 'site'|'watch'>} state
 * @param {string} [changed]
 */
export function reload(state: Pick<BuildState, "site" | "watch">, changed?: string): void;
export type BuildState = import("./build-state.js").BuildState;
export type StackEntry = import("./build-state.js").StackEntry;
