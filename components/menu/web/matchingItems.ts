import type { MenuItem } from "./Menu";

const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The rows that hold what was typed, those that begin with it first. */
export const matchingItems = (
  groups: MenuItem[][],
  search: string,
): MenuItem[][] => {
  const text = plain(search.trim());
  if (!text) return groups.filter((group) => group.length > 0);
  const found = groups
    .flat()
    .filter(({ label }) => plain(label).includes(text));
  const begins = found.filter(({ label }) => plain(label).startsWith(text));
  const rest = found.filter((item) => !begins.includes(item));
  return found.length > 0 ? [[...begins, ...rest]] : [];
};
