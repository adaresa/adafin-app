// iOS 26 draws its own Liquid Glass bar and ignores the background.
import { Platform } from "react-native";
import { tide } from "@/design/colors";

const TV_TAB_BAR = {
  backgroundColor: "#121212",
  tintColor: "#FFFFFF",
  indicatorColor: "#392c3b",
} as const;

const PHONE_TAB_BAR = {
  backgroundColor: Platform.OS === "android" ? tide.surface : undefined,
  blurEffect: "systemChromeMaterialDark",
  tintColor: tide.accentText,
  indicatorColor: tide.accentSoft,
  // Android drops the labels of unselected tabs once there are five.
  labelVisibilityMode: "labeled",
} as const;

export const tabBarStyle = Platform.isTV ? TV_TAB_BAR : PHONE_TAB_BAR;
