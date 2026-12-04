import { useQueryClient } from "@tanstack/react-query";
import { Directory, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { PERMISSION_ASKED_KEY } from "@/constants/Notifications";
import { SUBTITLE_PREFETCH_CACHE_DIR } from "@/constants/Playback";
import { clearCache as clearAudioCache } from "@/providers/AudioStorage";
import { cacheVersionAtom } from "@/providers/JellyfinProvider";
import { INTEGRATION_CONFIG_KEY_PREFIX } from "@/utils/customHeaders";
import { storage } from "@/utils/mmkv";
import { clearTopShelfCacheSafely } from "@/utils/topshelf/cache";

/** Storage keys that hold settings or sign-in state, not cache. */
const KEYS_TO_KEEP = [
  "settings",
  "serverUrl",
  "token",
  "user",
  "deviceId",
  "previousServers",
  PERMISSION_ASKED_KEY,
  "hasShownIntro",
  "multiAccountMigrated",
  "selectedTVServer",
  "downloads.v2.json",
];

/** Clears every cache in the app, after a confirmation. */
export function useTVClearCache() {
  const { t } = useTranslation();
  const [, setCacheVersion] = useAtom(cacheVersionAtom);
  const queryClient = useQueryClient();

  return async () => {
    Alert.alert(
      t("home.settings.storage.clear_all_cache_confirm"),
      t("home.settings.storage.clear_all_cache_confirm_desc"),
      [
        {
          text: t("common.cancel"),
          style: "cancel",
        },
        {
          text: t("common.ok"),
          onPress: async () => {
            try {
              storage.remove("REACT_QUERY_OFFLINE_CACHE");
              await queryClient.resetQueries();

              await Image.clearDiskCache();
              Image.clearMemoryCache();

              await clearAudioCache();

              clearTopShelfCacheSafely();

              storage.remove("downloadedSubtitles.json");
              // The downloaded remote subtitles, and the sidecars the player
              // prefetches before an ExoPlayer session.
              for (const name of [
                "streamyfin-subtitles",
                SUBTITLE_PREFETCH_CACHE_DIR,
              ]) {
                const subtitlesDir = new Directory(Paths.cache, name);
                if (subtitlesDir.exists) {
                  await subtitlesDir.delete();
                }
              }

              for (const key of storage.getAllKeys()) {
                // The per-integration header configs are settings, not cache:
                // clearing them would silently drop the user's proxy auth.
                if (
                  !KEYS_TO_KEEP.includes(key) &&
                  !key.startsWith(INTEGRATION_CONFIG_KEY_PREFIX)
                ) {
                  storage.remove(key);
                }
              }

              // Remounts the components that key on it.
              setCacheVersion((v) => v + 1);
            } catch (error) {
              console.error("Failed to clear cache:", error);
              Alert.alert(
                t("home.settings.toasts.error_deleting_files"),
                t("home.settings.storage.clear_all_cache_error_desc"),
              );
            }
          },
        },
      ],
    );
  };
}
