export interface OverviewLine {
  text: string;
  width: number;
}

/** Widths come from a line's average letter, so the word after the cut gets a little spare room. */
const SPARE = 1.25;

/** The first lines of a text, its last one shortened so `suffix` still fits on it. */
export function cutOverview(
  lines: OverviewLine[],
  limit: number,
  suffix: string,
): string {
  const last = lines[limit - 1];
  const before = lines
    .slice(0, limit - 1)
    .map((line) => line.text)
    .join("");
  const text = last.text.trimEnd();
  if (!text) return before.trimEnd();
  const room = Math.max(...lines.map((line) => line.width));
  const letter = last.width / text.length;
  const fits = Math.floor(room / letter - suffix.length * SPARE);
  if (text.length <= fits) return before + text;
  const cut = text.slice(0, Math.max(0, fits));
  // Back to the end of a word, unless the line has no spaces to go back to.
  const words = /\s/.test(text[cut.length]) ? cut : cut.replace(/\s\S*$/, "");
  return before + words.replace(/[\s,;:.–—-]+$/, "");
}
