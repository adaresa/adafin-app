import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { DetailHero } from "./DetailHero";

const mockWindow = { width: 402, height: 874, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const heights = () => {
  const found: number[] = [];
  const walk = (node: ReturnType<typeof screen.toJSON>) => {
    if (!node || Array.isArray(node)) return;
    const { height } = StyleSheet.flatten(node.props.style) ?? {};
    if (typeof height === "number") found.push(height);
    for (const child of node.children ?? []) {
      if (typeof child !== "string") walk(child as typeof node);
    }
  };
  walk(screen.toJSON());
  return found;
};

const page = (
  <DetailHero
    backdrop={{ uri: "backdrop.jpg", aspect: 16 / 9, fit: "fill" }}
    poster={{ uri: "poster.jpg", aspect: 2 / 3, fit: "fill" }}
    kind='movie'
    eyebrow='Movie'
    title='Big Buck Bunny'
    meta={["2008"]}
  />
);

// The page under a sideways video that closes still has the sideways window for a moment.
test("keeps the picture's height when the window is still sideways", async () => {
  await render(page);
  const upright = heights();
  await screen.unmount();

  Object.assign(mockWindow, { width: 874, height: 402 });
  await render(page);

  expect(heights()).toEqual(upright);
});
