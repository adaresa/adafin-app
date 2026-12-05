import { render, screen } from "@testing-library/react-native";
import { makeSharedValue } from "@/test-utils/reanimated";
import { PageDots, pageDotFill } from "./PageDots";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

describe("A pager's dots", () => {
  test("the settled page's dot holds the whole pill", () => {
    expect([0, 1, 2, 3].map((dot) => pageDotFill(2, dot, 4))).toEqual([
      0, 0, 1, 0,
    ]);
  });

  test("mid-swipe the two neighbours share the pill, so the row keeps its width", () => {
    for (const position of [0.25, 1.5, 2.9]) {
      const fills = [0, 1, 2, 3].map((dot) => pageDotFill(position, dot, 4));
      expect(fills.reduce((sum, fill) => sum + fill, 0)).toBeCloseTo(1);
    }
    expect(pageDotFill(1.25, 1, 4)).toBeCloseTo(0.75);
    expect(pageDotFill(1.25, 2, 4)).toBeCloseTo(0.25);
  });

  test("a pull past the first or last page leaves the pill on that page", () => {
    expect(pageDotFill(-0.3, 0, 4)).toBe(1);
    expect(pageDotFill(3.3, 3, 4)).toBe(1);
  });

  test("a pager that loops shares the pill between the last dot and the first as it goes round", () => {
    // Half way from the last page on to the first, and back from the first.
    for (const position of [3.5, -0.5]) {
      expect(pageDotFill(position, 3, 4, true)).toBeCloseTo(0.5);
      expect(pageDotFill(position, 0, 4, true)).toBeCloseTo(0.5);
      expect(pageDotFill(position, 1, 4, true)).toBe(0);
    }
    expect(pageDotFill(4, 0, 4, true)).toBe(1);
  });

  test("reads as the page out of the count", async () => {
    await render(
      <PageDots count={4} index={2} position={makeSharedValue(2) as never} />,
    );

    expect(screen.getByLabelText("3 / 4")).toBeTruthy();
  });
});
