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

## Stale positions after the jump (M10, 2026-12-02)

A second way the layouts mislead, measured ones included: after
`initialScrollIndex`, FlashList kept the `y` of the pages *after* the opening
one from before the jump, above it, and kept them while the user scrolled on
(their heights were right). Opened at page 8 of 17, page 9's layout said
y = 14,514 while page 8 sat at 46,923; `computeVisibleIndices()` said index 13
too. A binary search that took the strip as ordered counted "13 / 17", the
reader would have saved 13 on the first scroll, and a Continue card showing the
real page 8 looked like the lagging one. `pageTops` in `reader/pages.ts` now
walks the pages in order and, from the first position above its predecessor,
places each page right after the one before by its height.

## Symptom pattern

A position, progress or "end reached" check fires wrongly right after a list
opens at an index far from the top, then corrects itself after the first user
scroll; or a reader's page counter runs ahead of the page on screen after it
opened at a saved place, and stays ahead while scrolling.
