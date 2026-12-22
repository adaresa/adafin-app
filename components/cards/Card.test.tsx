import { fireEvent, render, screen } from "@testing-library/react-native";
import { Card } from "./Card";
import { posterTextHeight } from "./CardData";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
/** The artwork's own props: what is drawn on the picture. */
const mockArtwork = jest.fn();
jest.mock("./CardArtwork", () => ({
  CardArtwork: (props: object) => {
    mockArtwork(props);
    return null;
  },
}));

const card = {
  id: "show-1",
  title: "The Expanse",
  subtitle: "2015",
  unwatched: true,
  unplayedCount: 12,
};

// Favorites and Similar items printed the title over the artwork and a count
// in its corner, next to Home's plain posters.
test("a poster has its text under it, and no unwatched count", async () => {
  const onPress = jest.fn();
  await render(<Card card={card} kind='portrait' onPress={onPress} />);

  expect(screen.getByText("The Expanse")).toBeTruthy();
  expect(screen.getByText("2015")).toBeTruthy();
  expect(mockArtwork.mock.calls.at(-1)?.[0].card).toMatchObject({
    unwatched: false,
    unplayedCount: 0,
  });

  await fireEvent.press(screen.getByRole("button"));
  expect(onPress).toHaveBeenCalledWith("show-1");
});

test("a landscape card keeps its count", async () => {
  await render(<Card card={card} kind='wide' onPress={() => {}} />);

  expect(mockArtwork.mock.calls.at(-1)?.[0].card.unplayedCount).toBe(12);
});

test("rows leave room for two title lines with larger text", () => {
  expect(posterTextHeight(1)).toBe(44);
  expect(posterTextHeight(1.2)).toBe(72);
});
