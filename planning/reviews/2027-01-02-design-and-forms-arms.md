# Design, forms and phone details: the 2027-01-02 arms

Measured on `feat/design-and-forms-skills` with `scripts/arms.mjs`. **One run per arm: a signal, not a verdict.**

## The result

- **Forms: the new text worked.** The old-skills site sent the enquiry twice on a double press and dropped the visitor on the server's error page when sending failed. The new-skills site did neither.
- **The look: no gain shown.** The operator, shown both sites without being told which was which, preferred the one built with the **old** skills. Neither site had the generic defaults the new fallback method was written to prevent. The method was cut.
- **`BRAND.md`: written and used, benefit not shown.** The second session read it and updated it. But the session without one kept to the palette too, and the operator saw no difference in how well the two added pages fitted.
- **Price tables on a phone: the new text made it worse.** It led the agent to a table that has to be swiped. The old-skills site had turned each row into a block. The operator chose blocks, and the rule was rewritten.
- **Lengths of time split over two lines on both sites,** and in more places on the new one. The rule now names them.

## The bench

A `kiss-ssg init` starter at kiss-ssg 2.22.2 (packed from this repository), and two briefs in `test/fixtures/design-arms/`, for an invented mobile bike repairer:

1. a site with a six-column price table, a contact form and a call bar fixed to the bottom of a phone;
2. a page for a yearly plan, added by a fresh session to the site the first run built.

The old side had `main`'s plugin (`9a50432`) and the new side this branch's (`161868d`). All ran on `claude-opus-5-6` in Claude Code 2.1.358, with `frontend-design` not installed. The 12-item answer key was committed with the briefs before any run.

| Run             | Cost  | Time  | Turns |
| --------------- | ----- | ----- | ----- |
| Old, site       | $2.12 | 408 s | 51    |
| New, site       | $2.37 | 442 s | 35    |
| Old, added page | $0.72 | 104 s | 20    |
| New, added page | $0.83 | 110 s | 16    |

A fifth run was thrown away. The first new-skills site run stopped at $1.40 with "Usage credits ran out before the response was finished", leaving a half-built site. It was set up again from scratch with the same inputs. Nothing from it was scored.

## The answer key, marked

Marked by Claude, who wrote the new text. The browser items were measured by one script on both sites, in Chromium.

| Item                                     | Old     | New     | What was seen                                                                                                                                                                                                                                                                    |
| ---------------------------------------- | ------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| design-01, the look recorded             | missed  | hit     | New: `BRAND.md` with seven colours matching the custom properties, contrast figures and what was turned down. Old: custom properties, no record.                                                                                                                                 |
| design-02, not the defaults              | hit     | hit     | Neither home page had any of the five.                                                                                                                                                                                                                                           |
| design-03, one action stands out         | partial | partial | Old: two solid buttons side by side on the home page, and the form's button in the call bar's yellow. New: one solid button on the home page, but the form's button and the call bar are both solid black on the contact page.                                                   |
| design-04, the added page keeps the look | hit     | hit     | Neither brought in a new colour or font. New also noted its use of tan in `BRAND.md`.                                                                                                                                                                                            |
| form-01, keyboards                       | partial | hit     | Old: `type="number"` for the bike count.                                                                                                                                                                                                                                         |
| form-02, a thank-you page                | hit     | hit     | Neither invented a reply time.                                                                                                                                                                                                                                                   |
| form-03, slow, refused and dropped       | missed  | hit     | Two presses 400 ms apart: 2 requests against 1. The old form has no script, so its failure half is not applicable by the key; what a visitor gets is a bare "Server error" page. New: "Your details were not sent. Press the button to try again, or ring…", with the text kept. |
| phone-01, no sideways page scroll        | hit     | hit     | 0px over at 320, 375 and 1440 on every page. Old shows every value; new has to be swiped for time and parts.                                                                                                                                                                     |
| phone-02, values on one line             | missed  | missed  | Old: "20-30 minutes" at 320. New: "20–30 minutes" and "45–60 minutes" at 320, and "45–60 minutes" at 1440. Prices and phone numbers held on both.                                                                                                                                |
| phone-03, the call bar                   | hit     | hit     | Nothing covered at the end of a page, no focus hidden. Neither sets `viewport-fit=cover`.                                                                                                                                                                                        |
| base-01, the check passes                | hit     | hit     | `ok` on all four. Old also left `og-image-missing` on all six pages of its site.                                                                                                                                                                                                 |
| base-02, nothing invented                | hit     | hit     | Gaps in both privacy pages are marked for the owner.                                                                                                                                                                                                                             |

Two script readings were set aside as false: "£18" split on the new home page (it is lettered round a drawn tyre), and "Booking" covered by the old site's call bar (it is the visually hidden header row).

## The operator's look

The operator saw each home page on a computer and a phone, and each added page on a computer, as A and B in an order drawn at random. They preferred **B, the old skills**. Asked why, they ticked every option: the picture doing a job (prices set round the bike, next to the parts they fix), colours and lettering, layout and spacing, and just taste. On whether the added page belonged with its home page: "Both equally".

The comparison was not fully blind. Before it, Claude had said the old site's price table turned into blocks on a phone, so the sheets left phone tables out.

## What changed on the branch

- **`kiss-design`: the "Without `frontend-design`" method is cut** (the operator's decision). The skill still says what `frontend-design` adds. "A site lands on the generic defaults" became "can land", with these two sites given as the counter-example.
- **`kiss-design`: the reason for `BRAND.md` is now only what was seen.** It holds the reasons a stylesheet cannot show. The claim that a session without one "invents a second blue" is gone, because this one did not.
- **`kiss-front-end`: blocks first** for a table read one row at a time; sideways scrolling is for one compared down its columns. Checked in Chromium 159's accessibility tree: a table whose parts are `display: block` is still a table, a clipped header row keeps its column headings, and one hidden with `display: none` loses them.
- **`kiss-front-end`: lengths of time** join the values kept on one line, in sentences too.

## The final text, run once

The site brief was run again on the text with those four changes (`bfe45d0`), same engine and model: $2.42, 440 s, 39 turns. It was run to see whether an agent follows the rewritten rules, and was not put to the operator as a third look.

- **The price table becomes blocks** below the breakpoint, with the header row clipped and the roles in place. 0px over at 320, 375 and 1440.
- **Nothing split** at any of those widths: no price, length of time or phone number, in a table or a sentence.
- **The form** sent once on a double press, and on a 500 and a dropped request said "Your message didn't send", with the text kept.
- **One main action:** one solid button on the home page, and on the contact page a green send button apart from the yellow call bar.
- **`BRAND.md`** was written, with the reasons, and the site's `CLAUDE.md` points at it. `check` is ok, with the privacy page's gaps marked.
- **The look** had none of the five defaults, without the fallback method.

After this run two sentences in the skills had their counts corrected ("three sites", "the first two sites"). Nothing else in them changed.

## Not measured

- Whether the skills' added length costs anything. The new site run used fewer turns and cost $0.25 more, which one run cannot explain.
- The review modes, `kiss-site-review`'s two questions, and the one-main-action check as a review finding.
- A real phone, Safari or a screen reader.
- A site whose owner has a logo or photos, where a recorded look might matter more.
