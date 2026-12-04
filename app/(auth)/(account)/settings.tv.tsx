import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import {
  TVBelowTabBar,
  TVCustomHeadersSection,
  TVLogoutButton,
  TVSectionHeader,
  TVSettingsOptionButton,
  TVSettingsRow,
  TVSettingsToggle,
  useTVBelowTabBarContentTop,
} from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { TVAccountSwitchPrompts } from "@/features/settings/tv/TVAccountSwitchPrompts";
import { TVAppearanceSettings } from "@/features/settings/tv/TVAppearanceSettings";
import { TVAudioSettings } from "@/features/settings/tv/TVAudioSettings";
import { TVMpvSettings } from "@/features/settings/tv/TVMpvSettings";
import { TVOpenSubtitlesSettings } from "@/features/settings/tv/TVOpenSubtitlesSettings";
import { TVPlaybackSettings } from "@/features/settings/tv/TVPlaybackSettings";
import { TVSecuritySettings } from "@/features/settings/tv/TVSecuritySettings";
import { TVSegmentSkipSettings } from "@/features/settings/tv/TVSegmentSkipSettings";
import { TVSubtitleSettings } from "@/features/settings/tv/TVSubtitleSettings";
import { useTVAccountSwitch } from "@/features/settings/tv/useTVAccountSwitch";
import { useTVClearCache } from "@/features/settings/tv/useTVClearCache";
import { useMediaPreferences } from "@/hooks/useMediaPreferences";
import { apiAtom, useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import {
  getActiveVideoPlayerEngine,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { storage } from "@/utils/mmkv";

// Covered by components/tv/settings/settingsTabRoot.test.tsx: a spec under app/
// would become a route.
export default function SettingsTV() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The title rests where it did, whether or not the area starts below a tab bar.
  const contentTop = useTVBelowTabBarContentTop(120);
  const { settings, updateSettings } = useSettings();
  const { available: syncPlayAvailable } = useSyncPlay();
  const { logout } = useJellyfin();
  const [user] = useAtom(userAtom);
  const [api] = useAtom(apiAtom);
  // One owner: it seeds the local copy from the server on mount.
  const media = useMediaPreferences();
  const typography = useScaledTVTypography();
  const accountSwitch = useTVAccountSwitch();
  const handleClearCache = useTVClearCache();

  // MPV is the default; ExoPlayer is an opt-in on Android TV only. These read
  // the engine, not the effective renderer: the native toggle picks the
  // controls layer only, and the chrome decodes with the selected engine.
  const isAndroidTv = Platform.OS === "android" && Platform.isTV;
  const currentVideoPlayer = getActiveVideoPlayerEngine(settings);
  const isMpv = currentVideoPlayer !== VideoPlayer.ExoPlayer;

  return (
    <View style={{ flex: 1, backgroundColor: "#000000" }}>
      <TVBelowTabBar>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingTop: contentTop,
            paddingBottom: insets.bottom + 60,
            paddingHorizontal: insets.left + 80,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={{
              fontSize: typography.title,
              fontWeight: "bold",
              color: "#FFFFFF",
              marginBottom: 8,
            }}
          >
            {t("home.settings.settings_title")}
          </Text>

          <TVSectionHeader title={t("home.settings.switch_user.account")} />
          <TVSettingsOptionButton
            ref={accountSwitch.switchUserRowRef}
            label={t("home.settings.switch_user.switch_user")}
            value={user?.Name || "-"}
            onPress={accountSwitch.handleSwitchUser}
            disabled={
              !accountSwitch.hasOtherAccounts || accountSwitch.isAnyModalOpen
            }
          />

          {syncPlayAvailable && (
            <>
              <TVSectionHeader title={t("syncplay.title")} />
              <TVSettingsToggle
                label={t("syncplay.ignore_wait")}
                value={settings.syncPlayIgnoreWait}
                onToggle={(value) =>
                  updateSettings({ syncPlayIgnoreWait: value })
                }
              />
            </>
          )}

          <TVSecuritySettings />

          <TVPlaybackSettings
            isAndroidTv={isAndroidTv}
            currentVideoPlayer={currentVideoPlayer}
            isMpv={isMpv}
          />

          <TVAudioSettings media={media} />

          <TVSubtitleSettings media={media} isMpv={isMpv} />

          <TVOpenSubtitlesSettings />

          {/* The buffer knobs steer mpv's demuxer cache and the vo driver is a
              libmpv concept; ExoPlayer derives its LoadControl itself, so a
              stale value there could imply it still steers playback. */}
          {isMpv && <TVMpvSettings />}

          <TVSegmentSkipSettings />

          <TVAppearanceSettings />

          {/* Custom proxy auth headers for Jellyfin and each integration */}
          <TVCustomHeadersSection serverUrl={storage.getString("serverUrl")} />

          <TVSectionHeader title={t("home.settings.storage.storage_title")} />
          <TVSettingsOptionButton
            label={t("home.settings.storage.clear_all_cache")}
            value=''
            onPress={handleClearCache}
          />

          <TVSectionHeader
            title={t("home.settings.user_info.user_info_title")}
          />
          <TVSettingsRow
            label={t("home.settings.user_info.user")}
            value={user?.Name || "-"}
            showChevron={false}
          />
          <TVSettingsRow
            label={t("home.settings.user_info.server")}
            value={api?.basePath || "-"}
            showChevron={false}
          />

          <View style={{ marginTop: 48, alignItems: "center" }}>
            <TVLogoutButton onPress={logout} />
          </View>
        </ScrollView>
      </TVBelowTabBar>

      <TVAccountSwitchPrompts state={accountSwitch} />
    </View>
  );
}
