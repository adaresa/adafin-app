/**
 * The header of a tab root (Home, Watch, Read, Downloads) in Tide's type
 * (design brief §5.2): the title in New York, as a large title on iOS. Android
 * has no large title in its toolbar, so the title there is set larger in
 * Noto Serif instead. Spread into a root's Stack.Screen options.
 */
import { Platform } from "react-native";
import { tide } from "@/adafin/design/colors";
import { fontFamily, type } from "@/adafin/design/type";

const ANDROID_TITLE_SIZE = 26;

export const tabRootHeaderOptions = {
  headerLargeTitle: Platform.OS === "ios",
  headerLargeTitleShadowVisible: false,
  headerLargeTitleStyle: {
    fontFamily: fontFamily.serif,
    fontSize: type.largeTitle.fontSize,
    fontWeight: "600" as const,
    color: tide.text,
  },
  headerTitleStyle: {
    fontFamily: fontFamily.serif,
    fontWeight: "600" as const,
    color: tide.text,
    ...(Platform.OS === "android" ? { fontSize: ANDROID_TITLE_SIZE } : {}),
  },
};
