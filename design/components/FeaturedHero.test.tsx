import { fireEvent, render, screen } from "@testing-library/react-native";
import { FeaturedHero } from "./FeaturedHero";
import { TAB_HEADER_DISC } from "./TabHeader";

const mockGradient = jest.fn();
jest.mock("expo-linear-gradient", () => ({
  LinearGradient: (props: { colors: string[]; locations: number[] }) => {
    mockGradient(props);
    return null;
  },
}));
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));

const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** White text against a white picture under one colour of the fade. */
const whiteContrast = (scrim: string) => {
  const [r, g, b, a = 1] = (scrim.match(/[\d.]+/g) ?? []).map(Number);
  const [red, green, blue] = [r, g, b].map((c) =>
    channel(255 * (1 - a) + c * a),
  );
  return 1.05 / (0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05);
};

// Read's title was white on a white cover.
test("the tab's header stays readable over a white picture", async () => {
  await render(
    <FeaturedHero
      image={{ aspect: 2 / 3, fit: "fill" }}
      eyebrow='Continue reading'
      title='Pepper&Carrot'
      kind='manhwa'
      meta='Chapter 12'
      action={{ label: "Resume" }}
      height={520}
    />,
  );
  const { colors, locations } = mockGradient.mock.lastCall[0];
  // The scrim holds to the bottom of the header's row.
  expect(locations[1] * (520 + 59)).toBeCloseTo(59 + TAB_HEADER_DISC);
  expect(whiteContrast(colors[0])).toBeGreaterThan(3);
  expect(whiteContrast(colors[1])).toBeGreaterThan(3);
});

// A quick flick on Android reached the picture as a press and opened the title.
test("a swipe opens nothing, a tap does", async () => {
  const open = jest.fn();
  const resume = jest.fn();
  await render(
    <FeaturedHero
      image={{ aspect: 2 / 3, fit: "fill" }}
      eyebrow='New episodes'
      title='One Step Beyond'
      kind='show'
      meta='S2'
      action={{ label: "Resume", onPress: resume }}
      onPress={open}
    />,
  );
  const picture = screen.getByLabelText("New episodes, One Step Beyond, S2");
  const button = screen.getByLabelText("Resume");
  const at = (pageX: number) => ({ nativeEvent: { pageX, pageY: 200 } });

  for (const [target, onPress] of [
    [picture, open],
    [button, resume],
  ] as const) {
    await fireEvent(target, "touchStart", at(300));
    await fireEvent.press(target, at(120));
    expect(onPress).not.toHaveBeenCalled();

    await fireEvent(target, "touchStart", at(300));
    await fireEvent.press(target, at(304));
    expect(onPress).toHaveBeenCalledTimes(1);
  }
});
