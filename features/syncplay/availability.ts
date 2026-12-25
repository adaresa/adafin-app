import { Platform } from "react-native";
import { isNativePlayerSyncPlayAvailable } from "@/modules/mpv-player";
import {
  isNativePlayerSupported,
  isNativePlayerSupportedAndroidTV,
  isNativePlayerSupportedTV,
} from "@/utils/atoms/settings";

/** Android phones have one player, in JS, and a group plays in it too. */
export const followsGroupsInJsPlayer =
  Platform.OS === "android" && Platform.isTV !== true;

// Elsewhere SyncPlay plays in the presented native player only (its scheduler owns the deadlines),
// which needs tvOS 26: an older Apple TV gets no SyncPlay rather than a group it can never play in.
export const isSyncPlayAvailable = (): boolean =>
  followsGroupsInJsPlayer ||
  ((isNativePlayerSupported ||
    isNativePlayerSupportedTV ||
    isNativePlayerSupportedAndroidTV) &&
    isNativePlayerSyncPlayAvailable());
