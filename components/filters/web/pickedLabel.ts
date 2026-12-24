/** What a filter's button says: nothing picked, "Drama", or "Genres · 2". */
export const pickedLabel = (
  name: string,
  picked: readonly string[],
): string | undefined =>
  picked.length > 1 ? `${name} · ${picked.length}` : picked[0];
