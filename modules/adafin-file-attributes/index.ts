import { Platform, requireOptionalNativeModule } from "expo-modules-core";

type AdaFinFileAttributesNativeModule = {
  excludeFromBackup(uri: string): boolean;
  isExcludedFromBackup(uri: string): boolean;
};

// iOS only, and optional: a build without the module excludes nothing.
const native: AdaFinFileAttributesNativeModule | null =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<AdaFinFileAttributesNativeModule>(
        "AdaFinFileAttributes",
      )
    : null;

export const canExcludeFromBackup = (): boolean => native !== null;

/** Covers a folder's contents too. False where the module is missing or iOS refused. */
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
