/** The page at `x` points along a track `span` points long, 1…count. */
export const sliderPage = (x: number, span: number, count: number): number => {
  if (count <= 1 || span <= 0) return 1;
  const share = Math.min(1, Math.max(0, x / span));
  return Math.round(share * (count - 1)) + 1;
};

export const railThumbTop = (
  position: number,
  count: number,
  height: number,
  thumb: number,
): number => {
  const room = Math.max(0, height - thumb);
  if (count <= 1) return 0;
  const share = Math.min(1, Math.max(0, (position - 1) / (count - 1)));
  return Math.round(share * room);
};
