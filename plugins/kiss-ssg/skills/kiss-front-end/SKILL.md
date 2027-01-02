---
name: kiss-front-end
description: Build and review the markup, CSS and scripts a kiss-ssg site ships — platform elements before script, forms that send and say so, phones, tables, touch, empty lists, embeds, external links. Use for "front-end", "contact form", "accordion", "modal", "scrolls sideways on mobile", "add a video", "embed a map", or when writing a layout. Not for speed, accessibility, the look or the words.
allowed-tools: Read, Write, Edit, Bash, Glob, Grep
---

# Front end

What a page ships should be small, stable and readable by the person who opens it next: markup the platform already understands, CSS that says what it animates, and script only where the platform cannot do the job. Each check says how it is measured, and says so where it was not.

## In a kiss site

- Markup lives in views, partials and the layout (`src/pages/`, `src/partials/`, `src/layouts/`), the stylesheet and scripts under `src/assets/` (`node_modules/kiss-ssg/GUIDE.md` § Assets).
- A photo is written with `{{image}}`, which reads its `width` and `height` from the file. Any other image's `src`, `alt`, `width` and `height` come from the model beside it, so a page never guesses them.
- A link is written with `{{link}}`, never a typed path (`node_modules/kiss-ssg/llms.txt` § Building a site well).

## Build mode

- **An image's size, format and loading are [`kiss-performance`](../kiss-performance/SKILL.md)'s.** Open it when a page gains an image, a font or a script.
- **A full-screen hero is `100svh`**, not `100dvh`, with a `100vh` line first as the fallback (review check 1).
- **Transitions name their properties**, and never `transition: all` (review check 2). A hover that moves or lifts something goes behind `@media (hover: hover) and (pointer: fine)` (review check 3).
- **A video, a map, an Instagram post or a SoundCloud track loads only when the visitor asks for it**, never as an iframe in the page. On every kiss site that is `{{embed "youtube" id="…" title="…"}}` (or `vimeo`, `instagram`, `soundcloud`, or `google-maps` with `src=`; GUIDE.md § Cookie consent, Embeds). kiss writes the notice, its Load button, a link to the provider, and the frame held in a `<template>` until it is pressed, sized for the provider. A video gets a still so it reads as a video: `poster="img/…"`, an image saved into `src/` once (never the provider's URL, which would be fetched before the click), drawn by the `{{image}}` pipeline with a readable strip and a play mark. A video's button says "Play video" and plays on that one click (`autoplay=false` turns it off), and its name carries the `title=`, so give each embed a title that says what it is. Change the words with `load=`, `notice=` and `open=` on one embed, or with `embeds: { text }` in the config for all of them on a site with no `config.consent` (`ui.text` under it). A restyle that redraws the button's words in CSS reads them with `content: attr(data-kiss-embed-label)`, never by repeating them, or the next wording change leaves the page saying the old words. With no `config.consent` it needs nothing in `<head>` and no banner. Under `config.consent`, declare the service there (`youtube: {}`), and the notice also offers Always allow. Never hand-build a facade or write a bare `<iframe>` from another site: kiss's is tested, the audit can see it, and on a consent site a hand-built one bypasses the stored choice and the cookie table. An embed that loads with the page stores data on the visitor's device before they have agreed to anything. `youtube-nocookie.com` is not storage-free: measured on a real site in a browser (2026-11-02), it wrote `yt-icons-last-purged` and `ytidb::LAST_RESULT_ENTRY_KEY` to `localStorage` as soon as it loaded. Measure a site's own embeds in a browser before calling one clean. Whether the site needs consent, and what its privacy page says about the embed, is [`kiss-legal-and-privacy`](../kiss-legal-and-privacy/SKILL.md)'s: open it when a page gains an embed.
- **On a site with `config.consent`, a third party loads through it.** A script that stores anything is `{{consentScript "<service>"}}`, or a `{{#consentScript}}` block around the `<script>` tags. A gated script runs after the page has parsed, so code in it that waits for `DOMContentLoaded` never runs: it runs straight away. The site's own script that injects a third party (a player API, a chat widget) waits with `kissConsent.when("<service>", fn)`.
- **A list fed by a model has an empty state**, and where it shows a count, a correct singular ("1 post") (review check 5). The marked slots in `kiss-writing-for-the-web` are for a menu, price list or team on the page whose items the owner has not given. The empty state is for a list with nothing in it when the site builds, including a news section that has no posts yet.

### A form, from first field to "sent"

Labels, error placement, 16px inputs and `autocomplete` are [`kiss-accessibility`](../kiss-accessibility/SKILL.md)'s, the words are [`kiss-writing-for-the-web`](../kiss-writing-for-the-web/SKILL.md)'s, and the line about personal details is [`kiss-legal-and-privacy`](../kiss-legal-and-privacy/SKILL.md)'s: open them for a page that gains a form. What is left is how the form behaves.

- **Ask for the keyboard that fits the answer.** `type="email"` and `type="tel"` bring up their own. Whole numbers (a house number, a reference, a head count) are `type="text"` with `inputmode="numeric"`, and never `type="number"`: GOV.UK dropped it because a scroll can change the value unnoticed, letters vanish without a word, and some assistive software cannot name or fill the field. Money with pence is `inputmode="decimal"`.
- **It works with no script:** a real `method="post"` and an `action` the host handles, landing on a real thank-you page. That page says the message arrived, what happens next, how to get in touch sooner, and where to go from here. What happens next is a fact about the business, so "we reply within a day" is the owner's to give. Keep the page out of search (`kiss-seo`) and out of the nav.
- **A script, if there is one, covers the time between the press and the answer.** Four parts, one module:
  - **One press, one message.** Ignore a second `submit` while the first is on its way. Measured with a server that took 1.5 seconds: two presses 400ms apart sent the enquiry twice, and a flag that blocks the second sent it once.
  - **Say it is sending,** by changing the button's words ("Sending…").
  - **Only a good answer is success.** `fetch` does not fail on a 404 or a 500, so check `response.ok` before going on to the thank-you page.
  - **Say when it failed.** Put the words beside the button in an element with `role="alert"`, keep everything the visitor typed, let them press again, and give another way through, such as the phone number.

  Then undo the sending state on the window's `pageshow` event. The Back button can bring the page back exactly as it was left, with the button still saying "Sending…".

### Tables, prices and fixed bars on a phone

- **A table whose rows are read one at a time becomes blocks on a phone:** a price list, plans, opening hours. Each row turns into a short block with its name on top and a label beside every value, so nothing is off the screen. Keep the one `<table>`, with a `data-label` on each `<td>`, and under a breakpoint give the table, `tbody`, rows and cells `display: block`, and print the label with `td::before { content: attr(data-label) }`. Hide the header row by clipping it, not with `display: none`: measured in Chromium, the clipped one still gives a screen reader its column headings and the removed one does not. Chromium also kept calling it a table. Other browsers were not measured, so put the matching `role` on the table, row groups, rows and cells as well.
- **A table that is compared down its columns scrolls in its own box,** so the page does not: wrap it in `<div class="table-scroll" role="region" aria-label="Prices" tabindex="0">` with `overflow-x: auto`. The `tabindex` lets a keyboard scroll it, and the label says what it is. In a `.md` partial, write the `<div>` with a blank line after it, then the Markdown table, a blank line and `</div>`. For a table made by a transform, put the wrapper in the transform. When the box sits inside an item of a grid or flex layout, that item also needs `min-width: 0` (review check 8).
- **A price, a date, a time, a length of time or a phone number stays on one line, in a sentence as well as in a table:** `white-space: nowrap` on the value, never on the sentence round it. "20–30 minutes" in a paragraph is the one that gets missed: it split on the first two sites built to test this. Figures in a column also take `font-variant-numeric: tabular-nums`, which gives every digit the same width so they line up.
- **A bar fixed to the bottom of the screen needs room for the phone's home indicator only when the viewport meta has `viewport-fit=cover`.** Without it, WebKit keeps the page inside the safe area. With it, the bar takes `padding-bottom: max(0.75rem, env(safe-area-inset-bottom))`. kiss's viewport meta does not set it, and a site with no full-bleed design has no reason to. This is from WebKit's own guidance, not measured here: Chromium on a desktop has no indicator. Focus hidden behind the bar is `kiss-accessibility`'s.

### Interactivity

When a page needs a little interactivity, reach for it in this order, and keep the content in the rendered HTML either way — that is what keeps it crawlable:

1. **The platform first, with no script at all.** An accordion is `<details>`/`<summary>` (a shared `name` makes a group exclusive); a dropdown or a mobile menu is the `popover` attribute with a `popovertarget` button, which brings light-dismiss and Escape with it; a modal is `<dialog>`.
2. **Alpine.js's CSP build (`@alpinejs/csp`) when a component holds state the platform cannot** — tabs with their ARIA pattern, filtering a list, a form section that depends on an earlier answer. Self-host its `dist/cdn.min.js` as an asset loaded with `defer`, and keep the logic in `Alpine.data()` components in one script file that the markup names, which is the shape the CSP build is made for.
3. **Never scattered hand-written scripts**, one toggle per page in a different shape each time: a person reading the template has to be able to see what it does.

Most sites never reach step 2, and should not install Alpine until they do. kiss knows nothing about either; this is a recommendation, not a dependency.

## Review mode

Report to the [review protocol](../kiss-site-review/review-protocol.md): every finding before anything is edited, with its priority and its measurement, one row per cause. A choice the site records is not a finding, and a record whose own reason a measurement now contradicts is marked **ask**; the protocol has the rule. Look at the site in a browser as the [browser pass](../kiss-site-review/browser-pass.md) says; without a browser, the browser checks did not run, and the report says so.

In the browser, on every distinct page template:

- **Long text and unbroken strings** — a long title, a long URL or email, a big number. Does anything overflow its box or push the page sideways? A site whose content has none yet will get one from a model later, so put one into the page in the browser (not into the source) and look, including in a label or badge, a nav link and the site name, not only a paragraph. Use a string with no spaces and no hyphens: either one is a break opportunity, and a string with one passes where a URL would not. The usual fix is `overflow-wrap: anywhere` on headings and text. Not `break-word`: only `anywhere` lowers the width an inline-block, a flex item or a grid item shrinks to. Measured on example 11, `break-word` left a 320px page 724px wide.

1. **`100vh` on a phone includes the space behind the browser's address bar.** A full-screen hero uses `100svh`, the screen with the address bar showing, which does not change as the visitor scrolls. `100dvh` follows the bar as it collapses, which is right for an app shell or a bar pinned to the bottom, and shifts the layout under the reader on a marketing page. Keep the `vh` line first as the fallback. This follows from the units' definitions (CSS Values 4); headless Chromium has no address bar to collapse, so it was not measured here.
2. **Transitions name what they animate.** Grep the stylesheet. `transition: all` animates every property that changes, including ones nobody meant to move, so name them (`transition: color 150ms, background-color 150ms`). A transition on `width`, `height`, `margin` or `padding` makes the browser lay the page out again on every frame, so animate `transform` and `opacity` instead.
3. **A hover that changes the box is kept off touch screens.** On a phone, `:hover` sticks after a tap. Measured: in a touch context, a card with an ungated `:hover { transform: translateY(-4px) }` was still lifted after the tap, while the same rule behind `@media (hover: hover) and (pointer: fine)` left it at rest. Gate a hover that transforms, lifts, or adds a shadow or a fill that changes the control's shape. A change of colour, background colour or underline can stay ungated. `kiss-design`'s hover-and-press check keeps its `:active` rule, because a press is what a tap should show.
4. **Nothing is `width: 100vw`.** `100vw` includes the vertical scrollbar, so on a desktop with classic scrollbars the page scrolls sideways by the bar's width. Measured: 15px of overflow at 1280px. Headless Chromium hides scrollbars by default (Playwright launches it with `--hide-scrollbars`), so this one only shows with that flag removed (`ignoreDefaultArgs: ['--hide-scrollbars']`). Use `width: 100%`. Overflow from a long string has its own fix, `overflow-wrap: anywhere` (above): measured, it fixed a flex child and a `1fr` grid track on its own, where `min-width: 0` alone did not.
5. **A list fed by a model works at 0 and at 1.** A tag, post, news or menu list renders a line saying it is empty when it has nothing, and where it shows a count, a correct singular at one ("1 post", not "1 posts"). Check by building a scratch copy of the site with that model cut down, never by editing the site's own models. At 0 there is one thing to expect. A fan-out over an empty model folder builds, though it logs `Invalid model`. But any page that `{{link}}`s to one of the removed items fails to render with `link: no page with id`, which is the build working as it should. Cut those links in the scratch copy too, or test the empty state on a list nothing else links into. This is not the same as `kiss-writing-for-the-web`'s marked placeholder slots: those are for an owner who has not given the items yet. This check is for a list that is genuinely empty when the site builds, such as a new tag with no posts.
6. **Each field brings up the right keyboard.** Read every `<input>` in the built HTML. An email or phone field of `type="text"`, and any `type="number"`, is the finding. A numeric answer with no `inputmode` is P3.
7. **A form says what happened, whatever happened.** **Never send a test through the owner's real form:** it reaches their inbox. Serve the build locally and answer the request yourself (`page.route` in Playwright), then press Send three ways and look at the screen each time:
   - **answered after two seconds, pressed twice:** count the requests. More than one is the finding;
   - **answered with a 500:** the visitor is told it failed, and what they typed is still there. A page that says thank you is P0, because the enquiry is lost and nobody knows;
   - **not answered at all** (`route.abort()`): the same.

   A form with no script hands the last two to the browser and the host. Say so in the report instead of scoring them. Then read the thank-you page: does it say what happens next, and give another way to get in touch?

8. **A table or a value does not break the phone layout.** At 320px, compare `scrollWidth` with `clientWidth` on the document, on each page with a table. Measured with a six-column price table: on its own it pushed the page 222px too wide, and in a wrapper with `overflow-x: auto` not at all, including when the wrapper was itself the grid or flex item. With the wrapper one level down inside that item, the page was 395px too wide until the item had `min-width: 0`. WCAG 1.4.10 lets a data table scroll sideways, but not the page around it. A price list that has to be swiped to read one row is a finding too: it should be blocks. Then look for a price, date, time, length of time or phone number split over two lines. Measured: "£45–£60", "10:30–12:00", "3 March 2027", "01685 123 456" and "-£45.00" all break when space is short, and "£1,250.00" does not.
9. **A bottom bar clears the home indicator.** Grep the layout for `viewport-fit=cover`. Without it there is nothing to check. With it, a `position: fixed` or `sticky` bar at the bottom with no `env(safe-area-inset-bottom)` in its padding is the finding.

What each check can be read from:

- **The stylesheet:** checks 1, 2, 3 and 4.
- **The templates and built HTML:** checks 5 and 6, and 9 with the stylesheet.
- **The browser:** long strings, the touch half of check 3, and checks 7 and 8.

### External links open in a new tab

A link to another site opens in a new tab, so a visitor keeps their place on this one. The audit does not check this, so check the built HTML. Build the site for real first ([the browser pass](../kiss-site-review/browser-pass.md)), then list every link whose address is absolute:

```bash
grep -rhoE "<a [^>]*href=[\"']https?://[^>]*>" public
```

Replace `public` with the build folder. It prints each such opening tag; read them, and report the ones without `target="_blank"` whose address is not the site's own `siteUrl`. No output is a site with no external links. An absolute URL on the site's own address is internal: `{{link … absolute=true}}`, `{{absUrl}}` and `{{canonical}}` all produce one, and none of them opens a new tab. Neither do `mailto:` and `tel:` links, or a `#` anchor.

The fix is in the template or the partial that writes the link, never per page:

```handlebars
<a
  href='https://github.com/acme/site'
  target='_blank'
  rel='noopener noreferrer'
>
  GitHub<span class='visually-hidden'> (opens in a new tab)</span>
</a>
```

- **`rel="noopener noreferrer"`** stops the new page reaching back into this one through `window.opener`. `noopener` is the part that does it. `noreferrer` also withholds the address the visitor came from, so a site that keeps `noopener` alone has made a choice and is not an offender.
- **Say that it opens a new tab.** A screen-reader user gets no other signal that the context changed. Hidden text, as above, or a visible icon with the same words as its accessible name.
- **A link in Markdown** cannot carry `target`. Write that one link as an `<a>` in the `.md` file (Markdown allows raw HTML by default, `config.markdown.html: true`), or render the external links from a model through a partial that adds it.

List every offender in the report, grouped by the template that writes it.
