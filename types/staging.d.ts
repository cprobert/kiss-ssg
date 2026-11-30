/**
 * The staging and renamed-aside siblings of one build. One suffix for both,
 * so a leftover pair is recognisably one crashed run rather than two unrelated
 * ones; the pid in it is what `sweepStaleSiblings` tells a live build by.
 *
 * @param {string} target the build folder the author named
 * @returns {{ stagingDir: string, oldDir: string }}
 */
export function stagingSiblings(target: string): {
    stagingDir: string;
    oldDir: string;
};
/**
 * The folder this build WRITES into: the staging sibling while one is active,
 * the author's folder otherwise. Config is never repointed at staging: what
 * reads it (a `complete()` callback under check, a template rendering
 * `{{config.folders.build}}`) saw the staging path when it was.
 *
 * @param {Pick<BuildState, 'site'|'staging'>} state
 * @returns {string}
 */
export function writeRoot(state: Pick<BuildState, "site" | "staging">): string;
/**
 * `config` as a writer module (sitemap, llms, feed, redirects, robots) should
 * see it: `folders.build` is the write root. The same object as `config` when
 * nothing is staged, so the ordinary build allocates nothing.
 *
 * @param {Pick<BuildState, 'site'|'staging'>} state
 * @returns {import('./config.js').KissConfig}
 */
export function writeConfig(state: Pick<BuildState, "site" | "staging">): import("./config.js").KissConfig;
/**
 * @param {Pick<BuildState, 'site'|'staging'>} state
 */
export function sweepStaleSiblings(state: Pick<BuildState, "site" | "staging">): void;
/**
 * @param {Pick<BuildState, 'staging'>} state
 * @param {string} target
 * @param {string} [directory] what every path resolves against; then absolute
 * @returns {string}
 */
export function stagedPath(state: Pick<BuildState, "staging">, target: string, directory?: string): string;
/**
 * @param {Pick<BuildState, 'staging'>} state
 * @param {string} target
 * @returns {string}
 */
export function toReportedPath(state: Pick<BuildState, "staging">, target: string): string;
/**
 * A log message with every file under the staging folder written as the
 * report writes it: each path is found in any spelling a writer can produce
 * (as `stagingSiblings` made it, `./docs.kiss-staging-…`; as `path.join`
 * writes it, `docs.kiss-staging-…`; absolute) and handed to `reportedPath`,
 * the one rule for a staged path, so the log and the report name a file the
 * same way (`./docs/x/y.html`). `\` is a separator only where it is one:
 * elsewhere it is a legal character in a file name, as `reportedPath` holds.
 * The folder named on its own is left alone, with or without a trailing
 * separator: a message about the staging folder itself ("could not remove …,
 * delete it by hand") has to name it. A match starts only where a path can
 * start, never partway through a longer one (`/elsewhere/docs.kiss-staging-…`),
 * and on Windows a path in another case is the same path.
 *
 * @param {string} text
 * @param {string} stagingDir
 * @param {string} buildDir
 * @returns {string}
 */
export function unstageText(text: string, stagingDir: string, buildDir: string): string;
/**
 * The logger a build writes through: the site's own, with the strings its
 * `success` and `info` lines are handed passed through `unstageText` while a
 * staging folder is active. Those are the "wrote this file" channels: each
 * writer logs the file it wrote (`sitemap.xml`, `_redirects`, the consent
 * files…), and under staging that is a folder with a random suffix that is
 * about to be renamed or deleted. Mapped here once, so a writer added later
 * cannot reintroduce it. `warn`, `error` and `debug` are left as they are:
 * they carry diagnostics (an `err.stack`, a file the staging folder could not
 * remove) whose real path is the one to act on.
 *
 * @template {object} L
 * @param {L} logger
 * @param {Pick<BuildState, 'staging'>} state
 * @returns {L}
 */
export function stagingLogger<L extends unknown>(logger: L, state: Pick<BuildState, "staging">): L;
/**
 * @param {string} from
 * @param {string} to
 * @param {string} folder the build folder the operator named, for the message
 */
export function renameForPromote(from: string, to: string, folder: string): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'>} state
 * @param {string} old
 * @param {string} target
 */
export function restorePrevious(state: Pick<BuildState, "site" | "staging">, old: string, target: string): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'assets'>} state
 * @param {{ page: { buildDir: string, buildTo: string }, buildTo: string }[]} stack
 */
export function promote(state: Pick<BuildState, "site" | "staging" | "assets">, stack: {
    page: {
        buildDir: string;
        buildTo: string;
    };
    buildTo: string;
}[]): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'>} state
 * @param {string} staging
 * @param {string} target
 */
export function swapIn(state: Pick<BuildState, "site" | "staging">, staging: string, target: string): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'staging'|'assets'>} state
 */
export function discardStaging(state: Pick<BuildState, "site" | "staging" | "assets">): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'|'assets'>} state
 * @param {string} staging
 */
export function abandonStaging(state: Pick<BuildState, "site" | "assets">, staging: string): Promise<void>;
/**
 * @param {Pick<BuildState, 'site'>} state
 * @param {string} staging
 * @param {string} which the adjective the warning uses for the folder
 */
export function removeStaging(state: Pick<BuildState, "site">, staging: string, which: string): Promise<void>;
export type BuildState = import("./build-state.js").BuildState;
