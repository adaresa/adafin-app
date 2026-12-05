import { Platform } from "react-native";
import { TV_PANEL_BACKING } from "@/constants/Colors";

/**
 * Android TV only tints what is behind a BlurView, so without a backing the
 * page shows through the sheet. Apple TV really blurs: no backing there.
 */
export const tvSheetBacking = () =>
  Platform.OS === "android" ? { backgroundColor: TV_PANEL_BACKING } : undefined;
