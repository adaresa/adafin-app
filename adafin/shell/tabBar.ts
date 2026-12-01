/**
 * The tab bar's colours (design brief §5, mockup A's `.tabbar`). iOS 26 draws
 * its own Liquid Glass bar and ignores the background; earlier iOS gets the
 * dark chrome material, Android Tide's surface with an accent-tinted pill
 * behind the selected tab. The selected tab is the accent text colour, never
 * decoration. TV keeps the colours it had: its bar is not redesigned yet.
 */
import { Platform } from "react-native";
import { tide } from "@/adafin/design/colors";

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
  // Android drops the labels of unselected tabs once there are five; the
  // mockup labels every tab.
  labelVisibilityMode: "labeled",
} as const;

export const tabBarStyle = Platform.isTV ? TV_TAB_BAR : PHONE_TAB_BAR;
