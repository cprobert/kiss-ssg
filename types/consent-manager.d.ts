/** @type {import('./extensions.js').Extension} */
export const consent: import("./extensions.js").Extension;
export type BuildState = import("./build-state.js").BuildState;
/**
 * One build's consent state, reset with the build: the two steps' latches,
 * and the consent client's file name, which `immutableFiles` declares.
 */
export type ConsentBuildState = {
    /**
     * the one run of the banner-registry step in this build
     */
    registry: Promise<void> | null;
    /**
     * the one run of the consent-client step in this build
     */
    client: Promise<void> | null;
    /**
     * `kiss-consent.<hash>.js`, set by the client step when `config.consent` is, before it writes; declared by `immutableFiles`
     */
    clientName: string | null;
};
/**
 * The instance's consent state, kept across builds.
 */
export type ConsentInstanceState = {
    /**
     * each consent banner's text, by its hash, for `consent-banners.json`. It only grows: the registry takes the hashes the written pages carry, so a text from an earlier render is never written
     */
    bannerTexts: Map<string, string>;
};
