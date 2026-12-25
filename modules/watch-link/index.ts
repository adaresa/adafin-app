import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

interface WatchLinkNativeModule {
  /** Hands the account to the watch app as JSON; null once signed out. Kept until a watch can take it. */
  share(account: string | null): void;
}

/** iPhone only, from the first build with the watch app. */
export const WatchLinkNative: WatchLinkNativeModule | null = (() => {
  if (Platform.OS !== "ios" || Platform.isTV) return null;
  try {
    return requireNativeModule<WatchLinkNativeModule>("WatchLink");
  } catch {
    return null;
  }
})();
