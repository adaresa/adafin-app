import { render, renderHook, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { TV_SNAP_GRID_ROW, TV_SNAP_TOP } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { TVGrid, useTVGridCards } from "./TVPage";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 960, height: 540, scale: 2, fontScale: 1 }),
}));

test("cards fill the page from side to side", async () => {
  const { result } = await renderHook(() => ({
    cards: useTVGridCards(108),
    sizes: useScaledTVSizes(),
  }));
  const { cards, sizes } = result.current;
  const page = 960 - 2 * sizes.padding.horizontal;
  const row =
    cards.columns * cards.width + (cards.columns - 1) * sizes.gaps.item;
  expect(row).toBeLessThanOrEqual(page);
  expect(page - row).toBeLessThan(cards.columns);
  expect(Math.abs(cards.width - 108)).toBeLessThan(10);
});

const marks = () =>
  ["a", "b", "c"].map(
    (name) => screen.getByText(name).parent?.props.scrollSnapOffset,
  );
const names = ["a", "b", "c"].map((name) => <Text key={name}>{name}</Text>);

test("the first row brings the top of the page, the others stand lower", async () => {
  const top = TV_SNAP_TOP.scrollSnapOffset;
  const later = TV_SNAP_GRID_ROW.scrollSnapOffset;
  await render(<TVGrid columns={2}>{names}</TVGrid>);
  expect(marks()).toEqual([top, top, later]);
  await screen.rerender(
    <TVGrid columns={2} underRows>
      {names}
    </TVGrid>,
  );
  expect(marks()).toEqual([later, later, later]);
});
