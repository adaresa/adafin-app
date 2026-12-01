import { Platform, requireOptionalNativeModule } from "expo-modules-core";

type AdaFinFileAttributesNativeModule = {
  excludeFromBackup(uri: string): boolean;
  isExcludedFromBackup(uri: string): boolean;
};

// iOS only. Optional, so a development build made before this module existed
// still runs: it simply cannot exclude anything until the next build.
const native: AdaFinFileAttributesNativeModule | null =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<AdaFinFileAttributesNativeModule>(
        "AdaFinFileAttributes",
      )
    : null;

/** Whether this build can set backup exclusion at all. */
export const canExcludeFromBackup = (): boolean => native !== null;

/**
 * Keeps a file or folder (and everything in it) out of iCloud and device
 * backups. False where the module is missing or iOS refused.
 */
export const excludeFromBackup = (uri: string): boolean => {
  try {
    return native?.excludeFromBackup(uri) ?? false;
  } catch {
    return false;
  }
};

export const isExcludedFromBackup = (uri: string): boolean => {
  try {
    return native?.isExcludedFromBackup(uri) ?? false;
  } catch {
    return false;
  }
};
