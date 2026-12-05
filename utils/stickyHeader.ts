/** How far a section's header slides down to stay under the bar, up to its last row. */
export const stickyHeaderOffset = ({
  viewTop,
  sectionOffset,
  sectionHeight,
  headerHeight,
  scroll,
  top,
}: {
  viewTop: number;
  sectionOffset: number;
  sectionHeight: number;
  headerHeight: number;
  scroll: number;
  /** The bottom edge of the bar the header stays under. */
  top: number;
}): number => {
  "worklet";
  const sectionTop = viewTop + sectionOffset - scroll;
  return Math.min(
    Math.max(top - sectionTop, 0),
    Math.max(sectionHeight - headerHeight, 0),
  );
};
