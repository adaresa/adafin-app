import type { TFunction } from "i18next";
import { Platform } from "react-native";

/** What the person calls the thing in their hand. */
export const thisDeviceName = (t: TFunction): string => {
  if (Platform.OS !== "ios") return t("play_on.phone");
  return Platform.isPad ? "iPad" : "iPhone";
};
