import { render } from "@testing-library/react-native";
import { SymbolView } from "expo-symbols";
import { Platform, StyleSheet } from "react-native";
import { HeaderIcon } from "./HeaderIcon";

jest.mock("expo-symbols", () => ({ SymbolView: jest.fn(() => null) }));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 402, height: 874, scale: 3, fontScale: 2 }),
}));

afterEach(() => jest.restoreAllMocks());

// The glyph is text on Android: at its full size it outgrew its box and lost its right and bottom.
test("an icon in a header keeps its size at the largest text on Android", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await render(<HeaderIcon name='account' size={24} />);
  const { size, style } = jest.mocked(SymbolView).mock.lastCall?.[0] ?? {};
  expect(size).toBe(12);
  expect(StyleSheet.flatten(style)).toMatchObject({ width: 24, height: 24 });
});
