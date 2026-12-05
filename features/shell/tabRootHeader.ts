// Android has no large title in its toolbar, so the title is set larger there.
import { Platform } from "react-native";
import { tide } from "@/design/colors";
import { fontFamily, type } from "@/design/type";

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
