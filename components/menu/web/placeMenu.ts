interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Size {
  width: number;
  height: number;
}

/** Free space kept to the window's edges. */
const EDGE = 8;
/** From the button to its menu. */
const GAP = 6;

/**
 * Below what it belongs to and in line with its left side (its right with
 * `alignRight`), or whichever way it fits.
 */
export const placeMenu = (
  at: Box,
  menu: Size,
  window: Size,
  alignRight = false,
) => {
  // A point has no size: the menu's corner goes right there.
  const gap = at.bottom > at.top ? GAP : 0;
  const below = window.height - at.bottom - gap - EDGE;
  const above = at.top - gap - EDGE;
  const up = menu.height > below && above > below;
  const maxHeight = Math.max(up ? above : below, 0);
  const height = Math.min(menu.height, maxHeight);
  const fromLeft = !alignRight && at.left + menu.width <= window.width - EDGE;
  const left = fromLeft ? at.left : at.right - menu.width;
  return {
    top: up ? at.top - gap - height : at.bottom + gap,
    left: Math.max(EDGE, Math.min(left, window.width - EDGE - menu.width)),
    maxHeight,
  };
};
