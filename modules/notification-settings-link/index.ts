import type { EventSubscription } from "expo-modules-core";
import { Platform, requireNativeModule } from "expo-modules-core";

type NotificationSettingsLinkNativeModule = {
  takePendingSettingsOpen(): boolean;
  addListener(event: "onOpenSettings", listener: () => void): EventSubscription;
};

const SettingsLink: NotificationSettingsLinkNativeModule | null = (() => {
  if (Platform.OS !== "ios") return null;
  try {
    return requireNativeModule<NotificationSettingsLinkNativeModule>(
      "NotificationSettingsLink",
    );
  } catch {
    return null;
  }
})();

/** Whether the iOS Settings link opened the app; forgotten once read. */
export const takePendingSettingsOpen = (): boolean =>
  SettingsLink?.takePendingSettingsOpen() ?? false;

export const addSettingsOpenListener = (
  listener: () => void,
): EventSubscription | null =>
  SettingsLink?.addListener("onOpenSettings", listener) ?? null;
