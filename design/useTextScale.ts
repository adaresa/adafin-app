import { Platform, useWindowDimensions } from "react-native";

/** Largest growth of the small facts on a detail page: ratings and credits. */
export const DETAIL_FACTS_MAX_FONT_SCALE = 1.5;

/** How much text drawn with this `maxFontSizeMultiplier` has grown, for what sits beside it. TV text doesn't. */
export function useTextScale(max: number) {
  const { fontScale } = useWindowDimensions();
  return Platform.isTV ? 1 : Math.min(Math.max(fontScale, 1), max);
}
