# FlashList Layouts of Unmeasured Items Are Estimates

**Date**: 2026-12-01
**Category**: ui
**Key files**: `adafin/manhwa/reader/pages.ts` (`readingPosition`),
`node_modules/@shopify/flash-list/src/recyclerview/layout-managers/LayoutManager.ts`

## Detail

FlashList v2's `getLayout(index)` answers for every index, but an item it has
not rendered yet has an estimated height (`isHeightMeasured: false`), and the
items after it are placed from that estimate. With webtoon pages around 15,000
points tall, a few estimated pages of a couple of hundred points put the end
of the list inside the viewport.

The manhwa reader opened at page 8 of 13 (`initialScrollIndex`) and its first
scroll event computed the position from those layouts: "13 / 13". It showed
when the chapter opened from its downloaded copy, which mounts the list before
anything else has rendered. Nothing was written, because progress is only
recorded after the reader reaches the saved page or the user scrolls, but a
user scroll right then would have written the wrong page.

`readingPosition` now ignores a last page whose height is not measured for the
"end of strip" rule, and returns 0 (no position) when the page under the middle
of the screen is unmeasured; the reader skips 0.

## Symptom pattern

A position, progress or "end reached" check fires wrongly right after a list
opens at an index far from the top, then corrects itself after the first user
scroll.
