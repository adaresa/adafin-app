import { Platform, type TextStyle, useWindowDimensions } from "react-native";

/** The serif's own line height, as its font file has it. */
const FONT_LINE: TextStyle = { lineHeight: undefined };

/**
 * Put last on serif text. Android 14 and later grow small sizes more than
 * large ones, so with larger text a line height grows less than the letters
 * on it and cuts the tails off "g" and "y". The font's own line always fits.
 */
export function useSerifLine(): TextStyle | undefined {
  const { fontScale } = useWindowDimensions();
  return Platform.OS === "android" && !Platform.isTV && fontScale > 1
    ? FONT_LINE
    : undefined;
}
