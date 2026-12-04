/**
 * Follows the window's short side, so a landscape phone's square still fits.
 * `inset` takes off what the page puts beside the artwork on that side.
 */
export const squareArtworkSide = (
  window: { width: number; height: number },
  { ratio = 1, inset = 0 }: { ratio?: number; inset?: number },
): number => Math.max(0, Math.min(window.width, window.height) * ratio - inset);
