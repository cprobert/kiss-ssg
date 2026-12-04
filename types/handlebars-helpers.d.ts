/**
 * Registers kiss's built-in helpers on one Handlebars environment: `markdown`,
 * `sass`, `offset`, `stringify`, `lookup`, `canonical`, `absUrl`, `asset`,
 * `link`, `isActive` and `env`, then the built-in extensions' (`lib/extensions.js`):
 * `scormBridge`, the consent manager's `consentHead`, `consentBanner`,
 * `consentScript`, `consentSettings`, `consentTable`, `consentRecord` and
 * `embed`, and `image`. Each is Handlebars runtime — see `AIKB` and llms.txt
 * for what each one renders.
 *
 * @param {typeof import('handlebars')} hbs the environment to register on
 * @param {import('./config.js').KissConfig} config read by `sass`, `env`,
 * `canonical`/`absUrl`/`link` (`siteUrl`) and `asset` (`assets`)
 * @param {Object} deps
 * @param {any} deps.markdown the markdown-it instance behind the `markdown` helper
 * @param {ReturnType<typeof import('./logger.js').createLogger>} deps.logger
 * @param {ReturnType<typeof createAssetManifest>} [deps.assets] what each asset
 * copy emitted, which is what `asset` looks a path up in
 * @param {(id: string) => ({ entry: any }|{ withdrawn: true, views: string[] }|null)} [deps.lookupPage]
 * the page registry behind `link`, resolved against the orchestrator's live
 * stack on every call: `{ entry }` for a page that claims the id, `{ withdrawn,
 * views }` for a default id two pages arrived at, `null` for an id no page
 * claims. A function, never a snapshot — helpers are registered once per
 * instance and a watch replay builds a new stack. The default resolves nothing,
 * so a caller that registers helpers without a registry still gets every other
 * helper.
 * @param {() => Iterable<string>} [deps.pageIds] the ids the registry holds, read
 * at the call as `lookupPage` is, for the nearest ids an unknown one names
 * @param {import('./extensions.js').ImageDeps} [deps.images] what `image`
 * needs: where a copied source is, the recipe, and the index it records each
 * request on. Absent, the images extension locates nothing, so a caller
 * without an asset copy still gets every other helper
 * @param {Record<string, object>} [deps.extensions] the instance's extension
 * state (`state.extensions`), where the consent manager records each banner's
 * text for `consent-banners.json`. Absent, a fresh one
 * @returns {typeof import('handlebars')} the same environment
 */
export function registerHandlebarsHelpers(hbs: typeof import("handlebars"), config: import("./config.js").KissConfig, { markdown, logger, assets, lookupPage, pageIds, images, extensions, }: {
    markdown: any;
    logger: ReturnType<typeof import("./logger.js").createLogger>;
    assets?: ReturnType<typeof createAssetManifest>;
    lookupPage?: (id: string) => ({
        entry: any;
    } | {
        withdrawn: true;
        views: string[];
    } | null);
    pageIds?: () => Iterable<string>;
    images?: import("./extensions.js").ImageDeps;
    extensions?: Record<string, object>;
}): typeof import("handlebars");
import { createAssetManifest } from './asset-manifest.js';
