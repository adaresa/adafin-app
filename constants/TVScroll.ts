import { scaleSize } from "@/utils/scaleSize";

/**
 * How a page scrolls under the remote. On its own Android moves it by the least
 * that shows the focused card, which leaves the row's name off screen on the
 * way up. With `TV_SNAPS` on the ScrollView, what holds the focus says where it
 * wants to stand; the outermost mark around it counts, and an unmarked one
 * keeps Android's way. Spread them onto a View.
 */
export const TV_SNAPS = { snapToAlignment: "item" } as const;

/** What belongs to the top of its page: buttons, a toolbar, the hero. */
export const TV_SNAP_TOP = { scrollSnapOffset: scaleSize(10_000) };

/** A row and its name: under the top edge, the row before it just out of sight. */
export const TV_SNAP_ROW = { scrollSnapOffset: scaleSize(36) };

/** The same under a search field that stays, where the page has less room above. */
export const TV_SNAP_ROW_UNDER_FIELD = { scrollSnapOffset: scaleSize(20) };

/** A grid's later rows: the end of the row before stays in sight. */
export const TV_SNAP_GRID_ROW = { scrollSnapOffset: scaleSize(216) };

/** A line of a list: in the middle, with what comes before and after it. */
export const TV_SNAP_LINE = { scrollSnapAlign: "center" } as const;
