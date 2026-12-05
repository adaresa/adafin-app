import { I18nManager } from "react-native";

/** Insets are physical but RN swaps left and right styles in RTL, so swap them back. */
export const sideInsetPadding = (
  insets: { left: number; right: number },
  minimum = 0,
) => {
  const [left, right] = I18nManager.isRTL
    ? [insets.right, insets.left]
    : [insets.left, insets.right];
  return {
    paddingLeft: Math.max(minimum, left),
    paddingRight: Math.max(minimum, right),
  };
};
