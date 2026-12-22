/**
 * Opens a list of equal rows at one of them. `initialScrollIndex` leaves the
 * rows before it blank until something scrolls, which never happens in a list
 * that fits: one no taller than the window draws all its rows instead, and is
 * scrolled as far as it goes.
 */
export const listStart = ({
  index,
  count,
  rowHeight,
  windowHeight,
}: {
  index: number;
  count: number;
  rowHeight: number;
  windowHeight: number;
}) =>
  count * rowHeight <= windowHeight
    ? {
        initialNumToRender: count,
        contentOffset: { x: 0, y: Math.max(0, index) * rowHeight },
      }
    : { initialScrollIndex: Math.max(0, index) };
