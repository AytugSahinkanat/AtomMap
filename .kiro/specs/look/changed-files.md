# Files of the look round that hold user-visible text

The text-reviewer agent cannot run `git diff`, so it reads this list. Review the whole current text of each file. The owner can name more files in the message.

| File | User-visible text |
|---|---|
| `web/src/scenes/announcement.ts` | the NEW chip, the long and the short announcement, "Open the maps →" |
| `web/src/scenes/footer.ts` | the brand text, the column titles, the Explore, Learn and Project labels, the bottom line, the credit line |
| `web/src/scenes/links.ts` | the labels of the outside links ("Read the README ↗", "The method: qReduMIS, Schuetz et al. (Phys. Rev. Research, 2026) ↗" and the others), "Source ↗" |
| `web/src/scenes/card-count.ts` | the card count label "{points} {noun} · {pairs} pairs" and the nouns |
| `web/src/scenes/path-strip.ts` | the eyebrow "Your path" |
| `web/src/scenes/choose.ts` | the count label on each card preview |
| `web/src/scenes/side-panel.ts`, `web/src/scenes/page-model.ts` | "On this page" (the panel's name and heading) |
| `web/src/scenes/hero.ts` | the hero title is unchanged; "real map." is wrapped in a span for the gradient |

Not user-visible and not to be reviewed: CSS, tests, comments, `.kiro/` files.
