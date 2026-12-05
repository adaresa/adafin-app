/** Poster grid columns on a phone or tablet, from the window's width. TV lays out its own. */
export const posterGridColumns = (windowWidth: number): number => {
  if (windowWidth < 300) return 2;
  if (windowWidth < 500) return 3;
  if (windowWidth < 800) return 5;
  if (windowWidth < 1000) return 6;
  if (windowWidth < 1500) return 7;
  return 6;
};
