import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { PosterCard } from "./PosterCard";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 402, height: 874, scale: 3, fontScale: 1.5 }),
}));

const card = (title: string): CardModel => ({
  id: "1",
  kind: "manhwa",
  mediaKind: "manhwa",
  mediaLabel: "Manhwa",
  title,
  poster: { uri: "poster.jpg", aspect: 2 / 3, fit: "fill" },
  wide: { aspect: 16 / 9, fit: "fill" },
  badges: { newCount: 0, downloaded: false, finished: false },
  accessibilityLabel: title,
});

test.each([
  ["The Long Tower", 2],
  ["Pepper&Carrot", 1],
  ["千と千尋の神隠し", 2],
])("at larger text %s takes at most %s line(s)", async (title, lines) => {
  await render(<PosterCard card={card(title)} onPress={jest.fn()} />);
  expect(screen.getByText(title).props.numberOfLines).toBe(lines);
});

test.each([
  ["Ashen Regressor", "Ashen Re", 1],
  ["Second Life Swordmaster", "Second ", 2],
  ["Second Life Swordmaster", "Second", 2],
  ["Spider-Man Returns", "Spider-", 2],
  ["千と千尋の神隠し", "千と千尋", 2],
])("%s, first line %s: %s line(s)", async (title, text, lines) => {
  await render(<PosterCard card={card(title)} onPress={jest.fn()} />);
  await fireEvent(screen.getByText(title), "textLayout", {
    nativeEvent: { lines: [{ text }, { text: title.slice(text.length) }] },
  });
  expect(screen.getByText(title).props.numberOfLines).toBe(lines);
});
