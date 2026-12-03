/**
 * Reading a rendered screen the way its user does: rows by their heading,
 * cards by what they announce.
 */
import { screen, within } from "@testing-library/react-native";

type ReactTestInstance = ReturnType<typeof screen.getByText>;
type TextMatch = Parameters<typeof screen.getByText>[0];

const label = (node: ReactTestInstance): string =>
  String(node.props.accessibilityLabel ?? "");

const contains = (outer: ReactTestInstance, inner: ReactTestInstance) => {
  for (let node: ReactTestInstance | null = inner; node; node = node.parent) {
    if (node === outer) return true;
  }
  return false;
};

/** The cards of the row under the heading `title`, its heading left out. */
const rowCards = (title: TextMatch): ReactTestInstance[] => {
  const heading = screen.getByText(title);
  for (let node: ReactTestInstance | null = heading; node; node = node.parent) {
    const cards = within(node)
      .queryAllByRole("button")
      .filter((button) => !contains(button, heading));
    if (cards.length > 0) return cards;
  }
  throw new Error(`No row of cards under "${String(title)}"`);
};

/** The titles of a row's cards, in order: what each card announces first. */
export const cardTitles = (title: TextMatch): string[] =>
  rowCards(title).map((card) => label(card).split(", ")[0]);
