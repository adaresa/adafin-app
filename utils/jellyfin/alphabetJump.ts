/** Stands for every title that does not start with a letter. */
const NON_LETTER = "#";

/** The alphabet picker's entries, in the order jellyfin-web shows them. */
export const ALPHABET: readonly string[] = [
  NON_LETTER,
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
];

export type AlphabetJumpParams = {
  nameStartsWithOrGreater?: string;
  nameLessThan?: string;
};

/**
 * Name bounds that start a name-sorted list at a letter: cut, not filtered,
 * so paging carries on. They compare the sort name ("The Matrix" is an M);
 * `supportsNameBounds` gates the 10.11 releases that got them wrong.
 */
export const alphabetJumpParams = (
  letter: string | null,
  descending: boolean,
): AlphabetJumpParams => {
  const index = letter ? ALPHABET.indexOf(letter) : -1;
  if (index < 0) return {};

  if (descending) {
    // Nothing is cut for Z: a bound past "z" would assume the collation.
    const next = ALPHABET[index + 1];
    return next ? { nameLessThan: next } : {};
  }

  // Non-letters sort first, so they are the top of the list.
  return letter === NON_LETTER
    ? {}
    : { nameStartsWithOrGreater: ALPHABET[index] };
};

/** Clamped to the alphabet; a non-finite index counts as the first. */
export const letterAtIndex = (index: number): string =>
  ALPHABET[
    Math.min(
      Math.max(Number.isFinite(index) ? index : 0, 0),
      ALPHABET.length - 1,
    )
  ];

/** The entry under a touch on an evenly spread rail. */
export const letterAtOffset = (offset: number, railHeight: number): string =>
  letterAtIndex(Math.floor((offset / railHeight) * ALPHABET.length));

/**
 * The smallest top margin that keeps a centred rail, at most `maxRailHeight`
 * tall, below the first `clearTop` of its area.
 */
export const railMarginToClear = (
  areaHeight: number,
  clearTop: number,
  maxRailHeight: number,
): number =>
  Math.max(0, Math.min(clearTop, 2 * clearTop - areaHeight + maxRailHeight));
