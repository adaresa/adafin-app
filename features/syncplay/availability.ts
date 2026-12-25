import { isNativePlayerSyncPlayAvailable } from "@/modules/mpv-player";
import {
  isNativePlayerForGroupsOnly,
  isNativePlayerSupported,
  isNativePlayerSupportedAndroidTV,
  isNativePlayerSupportedTV,
} from "@/utils/atoms/settings";

// SyncPlay plays in the presented native player only (its scheduler owns the deadlines), which
// needs tvOS 26: an older Apple TV gets no SyncPlay rather than a group it can never play in.
export const isSyncPlayAvailable = (): boolean =>
  (isNativePlayerSupported ||
    isNativePlayerForGroupsOnly ||
    isNativePlayerSupportedTV ||
    isNativePlayerSupportedAndroidTV) &&
  isNativePlayerSyncPlayAvailable();
