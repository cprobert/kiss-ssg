/** @typedef {import('./build-state.js').BuildState} BuildState */
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function finishBuild(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "assets" | "build">): Promise<import("./build-report.js").BuildReport>;
/**
 * Everything `buildReport` needs, in one place. It is read twice — once by
 * `finishBuild()` when a build settles, and once by `refreshReport()` when
 * something changes the failure list without settling a build — and two call
 * sites assembling this literal separately is exactly the shape that has
 * gone wrong repeatedly on this branch: they drift, and the one nobody looks
 * at is the one that lies.
 *
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @returns {Parameters<typeof buildReport>[0]}
 */
export function reportInputs(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): Parameters<typeof buildReport>[0];
/**
 * Re-assembles the settled report against the CURRENT failure list.
 *
 * `report()` is the machine verdict, and between settles it was a stale one:
 * a watch asset save that broke a stylesheet, or a helpers reload that
 * failed, put the failure on `failures.list` and logged it in red immediately
 * while `report().ok` went on saying `true` until the next whole-site
 * replay. Measured. A scoped re-render and an asset re-copy settle no build,
 * so neither calls `finishBuild()` — and re-running `finishBuild()` here
 * would be wrong in the other direction, because it carries the once-per-
 * build side effects: a `KISS_REPORT` line (one per BUILD, not per call), a
 * `last-build.json` record, a `dependency-graph.json` write. This re-derives
 * the report and nothing else.
 *
 * What it deliberately does NOT re-derive is what an asset copy or a helpers
 * reload cannot change: the aikb verdict (a map of pages and partials) and
 * the redirect findings (page aliases). Both are reused from the settle that
 * produced them, which is why they are held on the build state.
 *
 * A no-op before the first build settles — there is nothing to refresh, and
 * `report()` correctly answers `null`.
 *
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function refreshReport(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): void;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'build'>} state
 */
export function buildAikb(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "build">): Promise<import("./aikb.js").AikbResult>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 * @param {{ quiet?: boolean }} [options]
 */
export function runLinkCheck(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">, { quiet }?: {
    quiet?: boolean;
}): import("./build-report.js").BuildLinks;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'build'>} state
 * @param {{ quiet?: boolean }} [options]
 */
export function runAudit(state: Pick<BuildState, "site" | "staging" | "failures" | "build">, { quiet }?: {
    quiet?: boolean;
}): import("./audit.js").AuditResult;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function writeBannerRegistry(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeConsentClient(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'build'>} state
 */
export function checkPageIntegrity(state: Pick<BuildState, "site" | "staging" | "failures" | "build">): void;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function purgeAssets(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function encodeImages(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'render'|'assets'|'build'>} state
 */
export function writeHostCacheHeaders(state: Pick<BuildState, "site" | "staging" | "failures" | "render" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeAliasRedirects(state: Pick<BuildState, "site" | "staging" | "failures" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'lifecycle'|'staging'|'failures'|'assets'|'build'>} state
 */
export function writeLearningPackages(state: Pick<BuildState, "site" | "lifecycle" | "staging" | "failures" | "assets" | "build">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'>} state
 */
export function lastBuildRecord(state: Pick<BuildState, "site">): import("./build-report.js").BuildReport;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'build'>} state
 */
export function findRedirectChanges(state: Pick<BuildState, "site" | "staging" | "build">): {
    file: string;
    aliases: number;
    rules: import("./redirects.js").RedirectRule[];
    json: string;
    formats: string[];
    files: string[];
    removed: string[];
    collisions: string[];
    moved: {
        id: string;
        from: string;
        to: string;
    }[];
    dropped: {
        alias: string;
        page: string;
        reason: "whitespace" | "pattern" | "query-only";
    }[];
};
/**
 * One step of the settle sequence.
 *
 * @typedef {Object} SettleStep
 * @property {string} name
 * @property {'finalise'|'verify'} stage
 * @property {(state: BuildState) => Promise<unknown>|void} run its own latch and its own skip conditions are inside it
 */
/**
 * The settle sequence, in the order `complete()` walks it: after the drain,
 * above the three-way branch that discards or promotes the staging folder.
 * The steps share no skip rule; each keeps its own.
 *
 * @type {SettleStep[]}
 */
export const SETTLE_STEPS: SettleStep[];
export type BuildState = import("./build-state.js").BuildState;
/**
 * One step of the settle sequence.
 */
export type SettleStep = {
    name: string;
    stage: "finalise" | "verify";
    /**
     * its own latch and its own skip conditions are inside it
     */
    run: (state: BuildState) => Promise<unknown> | void;
};
import { buildReport } from './build-report.js';
