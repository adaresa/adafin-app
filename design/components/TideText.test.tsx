import { render, screen } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import { type TypeStyle, type } from "../type";
import { TideText } from "./TideText";

const mockWindow = { width: 402, height: 874, scale: 3, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const lineHeight = async (
  os: typeof Platform.OS,
  fontScale: number,
  variant: TypeStyle,
) => {
  jest.replaceProperty(Platform, "OS", os);
  mockWindow.fontScale = fontScale;
  await render(<TideText variant={variant}>Continue reading</TideText>);
  return StyleSheet.flatten(screen.getByText("Continue reading").props.style)
    .lineHeight;
};

afterEach(() => jest.restoreAllMocks());

// Android 14 grows a line height less than the letters on it, which cut the "g" in a heading.
test("larger text on Android leaves a serif heading's line to the font", async () => {
  expect(await lineHeight("android", 1.3, "sectionTitle")).toBeUndefined();
});

test.each([
  ["android", 1, "sectionTitle"],
  ["android", 1.3, "body"],
  ["ios", 1.3, "sectionTitle"],
] as const)(
  "%s at %s keeps the line height of %s",
  async (os, scale, variant) => {
    expect(await lineHeight(os, scale, variant)).toBe(type[variant].lineHeight);
  },
);
