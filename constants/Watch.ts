/**
 * Watch: Up next, a shelf per Movies and Shows library, the chips, and the
 * Movies / Shows grids.
 */
/** Posters on a library's shelf. */
export const WATCH_SHELF_LIMIT = 16;
/** Up next cards. */
export const WATCH_UP_NEXT_LIMIT = 12;
/** Titles asked per page of a Movies or Shows grid. */
export const WATCH_GRID_PAGE_SIZE = 60;
/** The grids' sort and filters, remembered on this device per kind. */
export const WATCH_GRID_STORAGE_KEY = "adafin.watch.grid.v1";

/**
 * A grid's narrowest cell: a phone gets three columns. From the larger
 * Dynamic Type sizes up the cells widen, so titles keep room to wrap.
 */
export const GRID_MIN_CELL = 104;
export const GRID_MIN_CELL_LARGE_TEXT = 150;
/** The font scale from which a grid uses its wide cells. */
export const GRID_LARGE_TEXT_SCALE = 1.35;
