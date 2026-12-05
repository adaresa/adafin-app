/**
 * The Android tab bar's geometry, after iOS 26's floating bar on an iPhone
 * (measured from a screenshot of this app): a 56 pt capsule of tabs 20 pt from
 * the screen's edges, and the search button, a 56 pt disc, 8 pt beside it.
 * On a wide window (landscape, tablets) the tabs put their label beside the
 * icon and the bar centres at its own width, as iOS does in regular width.
 */

export const FLOATING_BAR_HEIGHT = 56;
export const FLOATING_BAR_MARGIN = 20;
export const FLOATING_BAR_GAP = 8;
/** Above the system navigation bar (gesture handle or buttons). */
export const FLOATING_BAR_BOTTOM_GAP = 6;
/** The selection capsule's inset from the bar's edge. */
export const FLOATING_BAR_INSET = 4;
/** From this window width the bar is laid out wide. */
export const WIDE_WINDOW = 600;
/** A wide tab's width: icon and label side by side. */
export const WIDE_TAB_WIDTH = 132;

export interface FloatingBarLayout {
  wide: boolean;
  /** The capsule of tabs, from the window's left edge. */
  barLeft: number;
  barWidth: number;
  /** Each tab's share of the capsule, inset excluded. */
  tabWidth: number;
  searchLeft: number;
  /** The bar's bottom, from the window's bottom edge. */
  bottom: number;
}

export function floatingBarLayout({
  windowWidth,
  insetLeft,
  insetRight,
  insetBottom,
  tabCount,
}: {
  windowWidth: number;
  insetLeft: number;
  insetRight: number;
  insetBottom: number;
  tabCount: number;
}): FloatingBarLayout {
  const count = Math.max(1, tabCount);
  const wide = windowWidth >= WIDE_WINDOW;
  const left = insetLeft + FLOATING_BAR_MARGIN;
  const available =
    windowWidth -
    left -
    insetRight -
    FLOATING_BAR_MARGIN -
    FLOATING_BAR_GAP -
    FLOATING_BAR_HEIGHT;
  const barWidth = wide
    ? Math.min(available, count * WIDE_TAB_WIDTH + 2 * FLOATING_BAR_INSET)
    : available;
  // Wide, the capsule and the search disc centre together in the window.
  const group = barWidth + FLOATING_BAR_GAP + FLOATING_BAR_HEIGHT;
  const barLeft = wide ? Math.max(left, (windowWidth - group) / 2) : left;
  return {
    wide,
    barLeft,
    barWidth,
    tabWidth: (barWidth - 2 * FLOATING_BAR_INSET) / count,
    searchLeft: barLeft + barWidth + FLOATING_BAR_GAP,
    bottom: insetBottom + FLOATING_BAR_BOTTOM_GAP,
  };
}

/**
 * How far a tab root's content runs past the window's bottom inset so its
 * last row clears the floating bar.
 */
export const FLOATING_BAR_CLEARANCE =
  FLOATING_BAR_BOTTOM_GAP + FLOATING_BAR_HEIGHT + 24;

/** What tapping the selected tab again does, as iOS's bar does it. */
export type Reselect = "popToRoot" | "scrollToTop";

export const reselectAction = (stackDepth: number): Reselect =>
  stackDepth > 1 ? "popToRoot" : "scrollToTop";

/**
 * The pages a tab opens as a sheet. iOS's sheet covers its tab bar; Android
 * shows them as pushed pages, so the floating bar steps aside for them.
 */
export const TAB_SHEET_ROUTES: readonly string[] = [
  "watchlists/create",
  "watchlists/edit/[watchlistId]",
];

interface StackState {
  index?: number;
  routes?: readonly { name: string }[];
}

/** Whether a tab's stack is showing one of its sheets. */
export function showsSheet(stack: StackState | undefined): boolean {
  const routes = stack?.routes;
  if (!routes?.length) return false;
  // A stack restored from a link may leave out its index: the last page shows.
  const focused = routes[stack?.index ?? routes.length - 1];
  return focused !== undefined && TAB_SHEET_ROUTES.includes(focused.name);
}
