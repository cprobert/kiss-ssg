/** @type {import('./extensions.js').Extension} */
export const consent: import("./extensions.js").Extension;
/**
 * The instance's consent state, kept across builds.
 */
export type ConsentInstanceState = {
    /**
     * each consent banner's text, by its hash, for `consent-banners.json`. It only grows: the registry takes the hashes the written pages carry, so a text from an earlier render is never written
     */
    bannerTexts: Map<string, string>;
};
