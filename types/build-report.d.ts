/**
 * One page the build queued.
 *
 * @typedef {Object} BuildPage
 * @property {string} view the `.hbs` filename — an inline template is elided to its first line
 * @property {string|null} buildTo the file it writes, against the real build folder
 * @property {boolean} ok `false` when a failure names this output path
 * @property {string|null} hash sha1 of the bytes written, or `null` when nothing was
 * @property {string|null} id the page's identity, what `{{link "<id>"}}` resolves — `null` for an inline template, a `generate: false` page, and a default id two pages arrived at (which no page claims)
 * @property {string|null} canonical the URL the page named as its canonical, when it named one elsewhere — such a page is absent from `sitemap.xml`, `llms.txt` and the feed; `null` when `{{canonical}}` is derived from the page's own URL
 * @property {string|null} markdown the Markdown copy the page wrote beside itself (`config.markdownCopies`), against the real build folder; `null` when it wrote none
 * @property {boolean} skipped `true` for a page registered with `generate: false`, which is `ok` and has no `hash` on purpose (2.17.1; absent from an older record)
 */
/**
 * One file `.copyAssets()` put in the build, as the asset manifest records it.
 *
 * @typedef {Object} BuildAsset
 * @property {string} source the build-relative path a template asks for (`css/site.css`)
 * @property {string} target the file that is actually there (`css/site.a1b2c3d4.css`)
 */
/**
 * One thing that failed to build. The same entry as {@link BuildFailure} with
 * the `Error` reduced to its message — the object itself stays on the
 * `AggregateError` `complete()` rejects with, so this stays serialisable.
 *
/**
 * What the build told crawlers. An object rather than a path, unlike `sitemap`,
 * `llms` and `feed`, for one reason: `disallowAll` is a fact that removes the
 * site from search and a path cannot say it. Carried here so a `kiss-ssg
 * check` diff shows a staging crawl policy reaching production.
 *
 * @typedef {Object} BuildRobots
 * @property {string} file the `robots.txt` written, against the real build folder
 * @property {number} agents how many `User-agent:` blocks it carries
 * @property {boolean} disallowAll whether every crawler (`*`), or a search engine's own crawler, is disallowed the whole site
 * @property {string[]} [blocked] every named agent disallowed the whole site, in file order (2.8.6; absent from an older record)
 * @property {string[]} sitemaps the absolute sitemap URLs it advertises
 */
/**
 * @typedef {Object} BuildReportFailure
 * @property {string} view
 * @property {string|null} buildTo `null` when the failure happened before the page had an output path
 * @property {string} message
 */
/**
 * One `config.assets.pipeline` step this build ran, as the report carries it:
 * the step's `Error` is left behind on the failure entry that names it.
 *
 * @typedef {Object} BuildPipelineStep
 * @property {string} name the step's `name`, or the first word of its `run`
 * @property {boolean} ok the command exited 0
 * @property {number} duration ms the command took
 */
/**
 * What this build did about the site's knowledge base, as the report carries
 * it: where that knowledge base lives, whether this build actually wrote it
 * (only a passing `KISS_AIKB` record does), the four note findings, and the
 * subjects those findings are about.
 *
 * @typedef {Object} BuildAikb
 * @property {string} folder the AIKB folder, as configured
 * @property {boolean} written `false` under check mode, and when a write failed
 * @property {{ missing: string[], dead: string[], stale: string[], dangling: string[] }} notes all four sorted; `missing`, `dead` and `stale` are note paths, `dangling` is `<note path>: <token>`
 * @property {import('./aikb.js').SiteMapSubject[]} subjects `{ kind, id, note, hash }` per subject of *this* build — the hash to stamp a note with, which `site-map.json` cannot yet carry because it still describes the last record
 */
/**
 * One internal reference in a written page that resolves to nothing: no file
 * under the build folder, no page the build queued, no asset the manifest
 * emitted.
 *
 * @typedef {Object} BuildBrokenLink
 * @property {string} page the page holding the reference, against the real build folder
 * @property {string} href the reference exactly as the page wrote it
 */
/**
 * What the broken-internal-link scan found. `null` on the report when no scan
 * ran — a dev build, a watch rebuild (a scoped re-render has not rewritten
 * every page) or `config.links.check: false`.
 *
 * @typedef {Object} BuildLinks
 * @property {number} checked internal references resolved
 * @property {number} hostServed of those, the ones no build file answers but a `config.links.hostServed` pattern does
 * @property {BuildBrokenLink[]} broken sorted by page, then href
 * @property {string[]} orphans HTML pages no other page links to (never the home page, `404.html` or a page in a learning package), sorted
 */
/**
 * What the build did about page `aliases`: the redirects file it wrote, and the
 * two advisory findings about what a rename left behind. `null` on the report
 * when no page has an alias and neither finding fired.
 *
 * @typedef {Object} BuildRedirects
 * @property {string|null} file the **first** host redirects file written, in `formats` order, against the real build folder; `null` when no page has an alias and when no host format ran. With more than one format this names one of several — `files` is the complete list and the authoritative one
 * @property {{ from: string, to: string }[]} rules the resolved redirects, sorted — the host-neutral list every format is rendered from
 * @property {string|null} json the `redirects.json` IR written, against the real build folder, or `null` when none was
 * @property {string[]} formats the host formats that ran, in order — built-in names, and `'custom'` for each writer function; `[]` when only the IR was written
 * @property {string[]} files every redirects file this build wrote, against the real build folder
 * @property {number} aliases alias paths written into that file
 * @property {string[]} removed sorted; pages in the last record that this build does not build and no alias covers
 * @property {string[]} collisions sorted; aliases equal to a path this build actually writes
 * @property {{ id: string, from: string, to: string }[]} moved sorted by `from`; pages the last record and this build share an `id` with, whose path changed and whose old path no alias covers
 * @property {{ alias: string, page: string, reason: 'whitespace'|'pattern'|'query-only' }[]} dropped aliases refused, in the order the pages declare them: `page` is the view (else the output path) the build's warning names, `reason` one of `whitespace`, `pattern` (a character a host reads as pattern syntax) or `query-only` (nothing but a query or fragment); `[]` when none
 */
/**
 * One launch-readiness finding, as the report carries it.
 *
 * @typedef {Object} BuildAuditFinding
 * @property {import('./audit.js').CheckId} check which check fired — one of `CHECKS` in `lib/audit.js`
 * @property {string|null} page the page or walked file it is about, against the real build folder; `null` for a finding about the whole site
 * @property {string|null} detail the value that tripped the check, when one helps find it
 */
/**
 * What the launch-readiness audit found. Advisory: it never touches `ok`,
 * `failures` or the exit code. `null` on the report when no audit ran — a dev
 * build, `config.audit.check: false`, and a build with any failure, whose
 * missing pages would make every site-level finding a false one.
 *
 * @typedef {Object} BuildAudit
 * @property {number} checked HTML pages audited
 * @property {import('./audit.js').CheckId[]} ignored `config.audit.ignore`, sorted — checks turned off, so a clean audit is not read as a clean site
 * @property {import('./audit.js').CheckId[]} skipped checks not run because the build does not own its folder (`cleanBuild: false`), in `CHECKS` order
 * @property {BuildAuditFinding[]} findings sorted by check, then page, then detail
 */
/**
 * What `.report()` returns and `KISS_REPORT` writes: one settled build, in a
 * shape a script can act on without parsing log output.
 *
 * @typedef {Object} BuildReport
 * @property {boolean} ok nothing failed
 * @property {'build'|'check'} mode `'check'` when the build was staged and discarded rather than published
 * @property {string} buildDir the folder the site was built for — never the staging sibling
 * @property {number} duration ms from `new Kiss()` to the settled build
 * @property {BuildPage[]} pages every queued page, in registration order
 * @property {BuildReportFailure[]} failures
 * @property {BuildAsset[]} assets
 * @property {string|null} sitemap the `sitemap.xml` written, or `null` if none was
 * @property {BuildPipelineStep[]} pipeline every `config.assets.pipeline` step, in order; empty when there are none
 * @property {string|null} llms the `llms.txt` written, or `null` if none was
 * @property {BuildAikb|null} aikb the site's knowledge base, or `null` when there is none to report on
 * @property {BuildLinks|null} links the broken-internal-link scan, or `null` when this build ran none
 * @property {BuildRedirects|null} redirects the redirects file and the two rename findings, or `null` when there is nothing to say
 * @property {string|null} feed the feed file written, or `null` if none was
 * @property {BuildRobots|null} robots what `.robots()` wrote, or `null` when it was never called
 * @property {{collisions: import('./output-registry.js').OutputCollision[]}} outputs advisory output collisions between active producers
 * @property {BuildAudit|null} audit the launch-readiness audit, or `null` when this build ran none
 * @property {BuildPackage[]|null} packages the learning packages written, one per package and format, sorted by id then format; `null` when no page is in a package, packaging is off, the build failed, and in a dev build
 * @property {BuildThirdParty|null} thirdParty the origins other than the site's own that the written pages fetch from; `null` when the build failed or wrote no HTML page
 * @property {import('./consent.js').BuildConsent|null} consent the consent manager's record: the version, the banner hash each page carries, the categories and the services; `null` without `config.consent` and when the build failed
 * @property {BuildCacheHeaders|null} cacheHeaders the cache-header files written for the hashed files; `null` when nothing was written: no hashed file, a dev build, or a failed build
 * @property {BuildImages|null} images what `{{image}}` asked for and how it was served; `null` when no page rendered one, in a dev build, and when the build failed
 * @property {'view'|'path'} ids `config.ids`: what the pages' default ids were derived from
 */
/**
 * The image variants of one build (`lib/image-encode.js`).
 *
 * @typedef {Object} BuildImages
 * @property {number} requested variants the pages asked for
 * @property {number} encoded misses: variants not in the encode cache, encoded by this build (and written to the cache)
 * @property {number} cached hits, copied from the cache
 * @property {string|null} cache `assets.images.cache` as configured, or `null` when there is none
 */
/**
 * What the build wrote so a host caches its hashed files for a year.
 *
 * @typedef {Object} BuildCacheHeaders
 * @property {import('./cache-headers.js').CacheHeaderRule[]} rules one per hashed file, by exact path: the list `cache-headers.json` carries
 * @property {string[]} files every path written, `cache-headers.json` first
 * @property {string[]} formats the formats that ran, `'custom'` for a function
 * @property {boolean} unset hashed files exist and neither `host` nor `cacheHeaders.format` chose a host file
 * @property {boolean} merged kiss's block was appended to a `_headers` the site keeps in its assets
 */
/**
 * What the written pages fetch from other origins: the privacy review's
 * inventory, read from static markup only — an iframe a script injects, and a
 * font a stylesheet `@import`s, are not in it, so an empty list proves nothing.
 *
 * @typedef {Object} BuildThirdParty
 * @property {string|null} siteUrl the `siteUrl` first-party was decided against; `null` when it is unset or local, and then every absolute origin is listed
 * @property {{ page: string, origins: { origin: string, kinds: string[] }[] }[]} pages the pages that fetch from one, against the real build folder, sorted; a page that fetches from none is not listed
 * @property {string[]} origins every third-party origin, distinct and sorted
 */
/**
 * One learning package written in one format (`lib/packages.js`).
 *
 * @typedef {Object} BuildPackage
 * @property {string} id the package's id
 * @property {'imscp'|'scorm12'} format
 * @property {string} file the zip, against the real build folder
 * @property {string} title its title in the table of contents
 * @property {string} hash sha1 of the zip, which depends only on the files in it: two builds give one hash exactly when the package is the same
 * @property {string[]} pages the member pages, in table-of-contents order, against the real build folder
 * @property {number} files the entries in the zip, `imsmanifest.xml` included
 * @property {number} bytes the zip's size, for an LMS's upload limit
 * @property {{page: string, href: string, reason: string}[]} outside the references the package cannot carry, sorted by page then href; `page` against the real build folder
 */
/**
 * @param {string|null|undefined} target
 * @param {string} buildDir
 * @param {string|null} [stagingDir]
 * @returns {string|null}
 */
export function reportedPath(target: string | null | undefined, buildDir: string, stagingDir?: string | null): string | null;
/**
 * @param {string} view
 * @returns {string}
 */
export function reportedView(view: string): string;
/**
 * Assembles the report for one settled build. Key order is fixed: the report is
 * read as text as often as it is read as data.
 *
 * @param {Object} input
 * @param {{ view: string, buildTo: string|null, id?: string|null, page?: { hash?: string|null, markdown?: string|null, options?: any } }[]} [input.stack] the prepared pages
 * @param {import('./kiss.js').BuildFailure[]} [input.failures]
 * @param {{ toObject: () => Record<string, string> }|null} [input.manifest] the instance's asset manifest
 * @param {string} input.buildDir the real build folder
 * @param {string|null} [input.stagingDir] the staging sibling every path is reported against, if there is one
 * @param {'build'|'check'} [input.mode]
 * @param {number} [input.startedAt] `Date.now()` at construction
 * @param {number} [input.finishedAt] when the build settled. Defaults to now,
 * which is right for the settle itself and wrong for anything that re-derives
 * the report afterwards: `refreshReport(state)` re-runs this when a watch
 * asset copy or a helpers reload changes the verdict, and without a fixed end
 * the duration would grow with the idle time of the session. Measured: a
 * seven-millisecond build reported as 1226ms after a 1.2s pause.
 * @param {string|null} [input.sitemap] the sitemap written by this build
 * @param {import('./pipeline.js').PipelineResult[]} [input.pipeline] what the asset pipeline's steps did
 * @param {string|null} [input.llms] the llms.txt written by this build
 * @param {BuildAikb|null} [input.aikb] the site's knowledge base, `null` when there is none to report on
 * @param {BuildLinks|null} [input.links] what the broken-internal-link scan found, `null` when none ran
 * @param {BuildRedirects|null} [input.redirects] what the build did about page `aliases`, `null` when there is nothing to say
 * @param {BuildRobots|null} [input.robots] what `.robots()` wrote, `null` when it was never called
 * @param {string|null} [input.feed] the feed file written by this build
 * @param {{collisions: import('./output-registry.js').OutputCollision[]}} [input.outputs]
 * @param {BuildAudit|null} [input.audit] what the launch-readiness audit found, `null` when none ran
 * @param {import('./packages.js').PackageResult[]|null} [input.packages] the learning packages written, as written
 * @param {import('./audit.js').ThirdPartyOrigins|null} [input.thirdParty] the third-party origins, with each page where it was written
 * @param {import('./consent.js').BuildConsent|null} [input.consent] the consent record, with each page where it was written
 * @param {BuildCacheHeaders|null} [input.cacheHeaders] the cache-header files, as written
 * @param {BuildImages|null} [input.images] what the image encode did
 * @param {'view'|'path'} [input.ids] `config.ids`
 * @returns {BuildReport}
 */
export function buildReport({ stack, failures, manifest, buildDir, stagingDir, mode, startedAt, finishedAt, sitemap, pipeline, llms, aikb, links, redirects, robots, feed, outputs, audit, packages, thirdParty, consent, cacheHeaders, images, ids, }: {
    stack?: {
        view: string;
        buildTo: string | null;
        id?: string | null;
        page?: {
            hash?: string | null;
            markdown?: string | null;
            options?: any;
        };
    }[];
    failures?: import("./kiss.js").BuildFailure[];
    manifest?: {
        toObject: () => Record<string, string>;
    } | null;
    buildDir: string;
    stagingDir?: string | null;
    mode?: "build" | "check";
    startedAt?: number;
    finishedAt?: number;
    sitemap?: string | null;
    pipeline?: import("./pipeline.js").PipelineResult[];
    llms?: string | null;
    aikb?: BuildAikb | null;
    links?: BuildLinks | null;
    redirects?: BuildRedirects | null;
    robots?: BuildRobots | null;
    feed?: string | null;
    outputs?: {
        collisions: import("./output-registry.js").OutputCollision[];
    };
    audit?: BuildAudit | null;
    packages?: import("./packages.js").PackageResult[] | null;
    thirdParty?: import("./audit.js").ThirdPartyOrigins | null;
    consent?: import("./consent.js").BuildConsent | null;
    cacheHeaders?: BuildCacheHeaders | null;
    images?: BuildImages | null;
    ids?: "view" | "path";
}): BuildReport;
/**
 * The audit's summary lines, unindented: one per check that fired, naming up
 * to three of the paths it fired on, plus one for any checks the build did not
 * own its folder to run. Shared by `formatReport` and the build log
 * (`launch-audit.js`'s step), so the two cannot word a finding differently.
 *
 * @param {BuildAudit|null|undefined} audit with its paths already as they are to be shown
 * @returns {string[]} empty when no audit ran and when it found nothing
 */
export function auditLines(audit: BuildAudit | null | undefined): string[];
/**
 * What `kiss-ssg build` prints per build after the script has run: the
 * summary line of `formatReport`, then one line per failure naming the page
 * and nothing else. The engine logged each message when it happened, and the
 * broken links and audit findings with them, so the verdict is the list of
 * what failed, not a second copy of why.
 *
 * @param {BuildReport} report
 * @returns {string}
 */
export function formatVerdict(report: BuildReport): string;
/**
 * The one-line human rendering of a report, plus one line per failure — what
 * `kiss-ssg check --summary` prints in place of the JSON.
 *
 * @param {BuildReport} report
 * @returns {string}
 */
export function formatReport(report: BuildReport): string;
/**
 * A package's size as a person reads it, for the summary and the build log:
 * `812 B`, `3.2 KB`, `14.7 MB` (1 KB is 1,024 bytes). A report from before
 * sizes were recorded has none, and shows `size unknown`.
 *
 * @param {number} [bytes]
 * @returns {string}
 */
export function packageSize(bytes?: number): string;
/**
 * One page the build queued.
 */
export type BuildPage = {
    /**
     * the `.hbs` filename — an inline template is elided to its first line
     */
    view: string;
    /**
     * the file it writes, against the real build folder
     */
    buildTo: string | null;
    /**
     * `false` when a failure names this output path
     */
    ok: boolean;
    /**
     * sha1 of the bytes written, or `null` when nothing was
     */
    hash: string | null;
    /**
     * the page's identity, what `{{link "<id>"}}` resolves — `null` for an inline template, a `generate: false` page, and a default id two pages arrived at (which no page claims)
     */
    id: string | null;
    /**
     * the URL the page named as its canonical, when it named one elsewhere — such a page is absent from `sitemap.xml`, `llms.txt` and the feed; `null` when `{{canonical}}` is derived from the page's own URL
     */
    canonical: string | null;
    /**
     * the Markdown copy the page wrote beside itself (`config.markdownCopies`), against the real build folder; `null` when it wrote none
     */
    markdown: string | null;
    /**
     * `true` for a page registered with `generate: false`, which is `ok` and has no `hash` on purpose (2.17.1; absent from an older record)
     */
    skipped: boolean;
};
/**
 * One file `.copyAssets()` put in the build, as the asset manifest records it.
 */
export type BuildAsset = {
    /**
     * the build-relative path a template asks for (`css/site.css`)
     */
    source: string;
    /**
     * the file that is actually there (`css/site.a1b2c3d4.css`)
     */
    target: string;
};
/**
 * One thing that failed to build. The same entry as {@link BuildFailure} with
 * the `Error` reduced to its message — the object itself stays on the
 * `AggregateError` `complete()` rejects with, so this stays serialisable.
 *
 * /**
 * What the build told crawlers. An object rather than a path, unlike `sitemap`,
 * `llms` and `feed`, for one reason: `disallowAll` is a fact that removes the
 * site from search and a path cannot say it. Carried here so a `kiss-ssg
 * check` diff shows a staging crawl policy reaching production.
 */
export type BuildRobots = {
    /**
     * the `robots.txt` written, against the real build folder
     */
    file: string;
    /**
     * how many `User-agent:` blocks it carries
     */
    agents: number;
    /**
     * whether every crawler (`*`), or a search engine's own crawler, is disallowed the whole site
     */
    disallowAll: boolean;
    /**
     * every named agent disallowed the whole site, in file order (2.8.6; absent from an older record)
     */
    blocked?: string[];
    /**
     * the absolute sitemap URLs it advertises
     */
    sitemaps: string[];
};
export type BuildReportFailure = {
    view: string;
    /**
     * `null` when the failure happened before the page had an output path
     */
    buildTo: string | null;
    message: string;
};
/**
 * One `config.assets.pipeline` step this build ran, as the report carries it:
 * the step's `Error` is left behind on the failure entry that names it.
 */
export type BuildPipelineStep = {
    /**
     * the step's `name`, or the first word of its `run`
     */
    name: string;
    /**
     * the command exited 0
     */
    ok: boolean;
    /**
     * ms the command took
     */
    duration: number;
};
/**
 * What this build did about the site's knowledge base, as the report carries
 * it: where that knowledge base lives, whether this build actually wrote it
 * (only a passing `KISS_AIKB` record does), the four note findings, and the
 * subjects those findings are about.
 */
export type BuildAikb = {
    /**
     * the AIKB folder, as configured
     */
    folder: string;
    /**
     * `false` under check mode, and when a write failed
     */
    written: boolean;
    /**
     * all four sorted; `missing`, `dead` and `stale` are note paths, `dangling` is `<note path>: <token>`
     */
    notes: {
        missing: string[];
        dead: string[];
        stale: string[];
        dangling: string[];
    };
    /**
     * `{ kind, id, note, hash }` per subject of *this* build — the hash to stamp a note with, which `site-map.json` cannot yet carry because it still describes the last record
     */
    subjects: import("./aikb.js").SiteMapSubject[];
};
/**
 * One internal reference in a written page that resolves to nothing: no file
 * under the build folder, no page the build queued, no asset the manifest
 * emitted.
 */
export type BuildBrokenLink = {
    /**
     * the page holding the reference, against the real build folder
     */
    page: string;
    /**
     * the reference exactly as the page wrote it
     */
    href: string;
};
/**
 * What the broken-internal-link scan found. `null` on the report when no scan
 * ran — a dev build, a watch rebuild (a scoped re-render has not rewritten
 * every page) or `config.links.check: false`.
 */
export type BuildLinks = {
    /**
     * internal references resolved
     */
    checked: number;
    /**
     * of those, the ones no build file answers but a `config.links.hostServed` pattern does
     */
    hostServed: number;
    /**
     * sorted by page, then href
     */
    broken: BuildBrokenLink[];
    /**
     * HTML pages no other page links to (never the home page, `404.html` or a page in a learning package), sorted
     */
    orphans: string[];
};
/**
 * What the build did about page `aliases`: the redirects file it wrote, and the
 * two advisory findings about what a rename left behind. `null` on the report
 * when no page has an alias and neither finding fired.
 */
export type BuildRedirects = {
    /**
     * the **first** host redirects file written, in `formats` order, against the real build folder; `null` when no page has an alias and when no host format ran. With more than one format this names one of several — `files` is the complete list and the authoritative one
     */
    file: string | null;
    /**
     * the resolved redirects, sorted — the host-neutral list every format is rendered from
     */
    rules: {
        from: string;
        to: string;
    }[];
    /**
     * the `redirects.json` IR written, against the real build folder, or `null` when none was
     */
    json: string | null;
    /**
     * the host formats that ran, in order — built-in names, and `'custom'` for each writer function; `[]` when only the IR was written
     */
    formats: string[];
    /**
     * every redirects file this build wrote, against the real build folder
     */
    files: string[];
    /**
     * alias paths written into that file
     */
    aliases: number;
    /**
     * sorted; pages in the last record that this build does not build and no alias covers
     */
    removed: string[];
    /**
     * sorted; aliases equal to a path this build actually writes
     */
    collisions: string[];
    /**
     * sorted by `from`; pages the last record and this build share an `id` with, whose path changed and whose old path no alias covers
     */
    moved: {
        id: string;
        from: string;
        to: string;
    }[];
    /**
     * aliases refused, in the order the pages declare them: `page` is the view (else the output path) the build's warning names, `reason` one of `whitespace`, `pattern` (a character a host reads as pattern syntax) or `query-only` (nothing but a query or fragment); `[]` when none
     */
    dropped: {
        alias: string;
        page: string;
        reason: "whitespace" | "pattern" | "query-only";
    }[];
};
/**
 * One launch-readiness finding, as the report carries it.
 */
export type BuildAuditFinding = {
    /**
     * which check fired — one of `CHECKS` in `lib/audit.js`
     */
    check: import("./audit.js").CheckId;
    /**
     * the page or walked file it is about, against the real build folder; `null` for a finding about the whole site
     */
    page: string | null;
    /**
     * the value that tripped the check, when one helps find it
     */
    detail: string | null;
};
/**
 * What the launch-readiness audit found. Advisory: it never touches `ok`,
 * `failures` or the exit code. `null` on the report when no audit ran — a dev
 * build, `config.audit.check: false`, and a build with any failure, whose
 * missing pages would make every site-level finding a false one.
 */
export type BuildAudit = {
    /**
     * HTML pages audited
     */
    checked: number;
    /**
     * `config.audit.ignore`, sorted — checks turned off, so a clean audit is not read as a clean site
     */
    ignored: import("./audit.js").CheckId[];
    /**
     * checks not run because the build does not own its folder (`cleanBuild: false`), in `CHECKS` order
     */
    skipped: import("./audit.js").CheckId[];
    /**
     * sorted by check, then page, then detail
     */
    findings: BuildAuditFinding[];
};
/**
 * What `.report()` returns and `KISS_REPORT` writes: one settled build, in a
 * shape a script can act on without parsing log output.
 */
export type BuildReport = {
    /**
     * nothing failed
     */
    ok: boolean;
    /**
     * `'check'` when the build was staged and discarded rather than published
     */
    mode: "build" | "check";
    /**
     * the folder the site was built for — never the staging sibling
     */
    buildDir: string;
    /**
     * ms from `new Kiss()` to the settled build
     */
    duration: number;
    /**
     * every queued page, in registration order
     */
    pages: BuildPage[];
    failures: BuildReportFailure[];
    assets: BuildAsset[];
    /**
     * the `sitemap.xml` written, or `null` if none was
     */
    sitemap: string | null;
    /**
     * every `config.assets.pipeline` step, in order; empty when there are none
     */
    pipeline: BuildPipelineStep[];
    /**
     * the `llms.txt` written, or `null` if none was
     */
    llms: string | null;
    /**
     * the site's knowledge base, or `null` when there is none to report on
     */
    aikb: BuildAikb | null;
    /**
     * the broken-internal-link scan, or `null` when this build ran none
     */
    links: BuildLinks | null;
    /**
     * the redirects file and the two rename findings, or `null` when there is nothing to say
     */
    redirects: BuildRedirects | null;
    /**
     * the feed file written, or `null` if none was
     */
    feed: string | null;
    /**
     * what `.robots()` wrote, or `null` when it was never called
     */
    robots: BuildRobots | null;
    /**
     * advisory output collisions between active producers
     */
    outputs: {
        collisions: import("./output-registry.js").OutputCollision[];
    };
    /**
     * the launch-readiness audit, or `null` when this build ran none
     */
    audit: BuildAudit | null;
    /**
     * the learning packages written, one per package and format, sorted by id then format; `null` when no page is in a package, packaging is off, the build failed, and in a dev build
     */
    packages: BuildPackage[] | null;
    /**
     * the origins other than the site's own that the written pages fetch from; `null` when the build failed or wrote no HTML page
     */
    thirdParty: BuildThirdParty | null;
    /**
     * the consent manager's record: the version, the banner hash each page carries, the categories and the services; `null` without `config.consent` and when the build failed
     */
    consent: import("./consent.js").BuildConsent | null;
    /**
     * the cache-header files written for the hashed files; `null` when nothing was written: no hashed file, a dev build, or a failed build
     */
    cacheHeaders: BuildCacheHeaders | null;
    /**
     * what `{{image}}` asked for and how it was served; `null` when no page rendered one, in a dev build, and when the build failed
     */
    images: BuildImages | null;
    /**
     * `config.ids`: what the pages' default ids were derived from
     */
    ids: "view" | "path";
};
/**
 * The image variants of one build (`lib/image-encode.js`).
 */
export type BuildImages = {
    /**
     * variants the pages asked for
     */
    requested: number;
    /**
     * misses: variants not in the encode cache, encoded by this build (and written to the cache)
     */
    encoded: number;
    /**
     * hits, copied from the cache
     */
    cached: number;
    /**
     * `assets.images.cache` as configured, or `null` when there is none
     */
    cache: string | null;
};
/**
 * What the build wrote so a host caches its hashed files for a year.
 */
export type BuildCacheHeaders = {
    /**
     * one per hashed file, by exact path: the list `cache-headers.json` carries
     */
    rules: import("./cache-headers.js").CacheHeaderRule[];
    /**
     * every path written, `cache-headers.json` first
     */
    files: string[];
    /**
     * the formats that ran, `'custom'` for a function
     */
    formats: string[];
    /**
     * hashed files exist and neither `host` nor `cacheHeaders.format` chose a host file
     */
    unset: boolean;
    /**
     * kiss's block was appended to a `_headers` the site keeps in its assets
     */
    merged: boolean;
};
/**
 * What the written pages fetch from other origins: the privacy review's
 * inventory, read from static markup only — an iframe a script injects, and a
 * font a stylesheet `@import`s, are not in it, so an empty list proves nothing.
 */
export type BuildThirdParty = {
    /**
     * the `siteUrl` first-party was decided against; `null` when it is unset or local, and then every absolute origin is listed
     */
    siteUrl: string | null;
    /**
     * the pages that fetch from one, against the real build folder, sorted; a page that fetches from none is not listed
     */
    pages: {
        page: string;
        origins: {
            origin: string;
            kinds: string[];
        }[];
    }[];
    /**
     * every third-party origin, distinct and sorted
     */
    origins: string[];
};
/**
 * One learning package written in one format (`lib/packages.js`).
 */
export type BuildPackage = {
    /**
     * the package's id
     */
    id: string;
    format: "imscp" | "scorm12";
    /**
     * the zip, against the real build folder
     */
    file: string;
    /**
     * its title in the table of contents
     */
    title: string;
    /**
     * sha1 of the zip, which depends only on the files in it: two builds give one hash exactly when the package is the same
     */
    hash: string;
    /**
     * the member pages, in table-of-contents order, against the real build folder
     */
    pages: string[];
    /**
     * the entries in the zip, `imsmanifest.xml` included
     */
    files: number;
    /**
     * the zip's size, for an LMS's upload limit
     */
    bytes: number;
    /**
     * the references the package cannot carry, sorted by page then href; `page` against the real build folder
     */
    outside: {
        page: string;
        href: string;
        reason: string;
    }[];
};
