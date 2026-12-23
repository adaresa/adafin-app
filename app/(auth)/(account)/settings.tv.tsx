import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, TVFocusGuideView } from "react-native";
import {
  TVBelowTabBar,
  TVCustomHeadersSection,
  TVSectionHeader,
  TVSettingsNote,
  TVSettingsOptionButton,
  TVSettingsRow,
  TVSettingsToggle,
} from "@/components/tv";
import { tide } from "@/design/colors";
import { TVAppearanceSettings } from "@/features/settings/tv/TVAppearanceSettings";
import { TVAudioSettings } from "@/features/settings/tv/TVAudioSettings";
import { TVMpvSettings } from "@/features/settings/tv/TVMpvSettings";
import { TVOpenSubtitlesSettings } from "@/features/settings/tv/TVOpenSubtitlesSettings";
import { TVPlaybackSettings } from "@/features/settings/tv/TVPlaybackSettings";
import { TVPlayerSettings } from "@/features/settings/tv/TVPlayerSettings";
import { TVSecuritySettings } from "@/features/settings/tv/TVSecuritySettings";
import { TVSegmentSkipSettings } from "@/features/settings/tv/TVSegmentSkipSettings";
import {
  type TVSettingsSection,
  TVSettingsSections,
} from "@/features/settings/tv/TVSettingsSections";
import { TVSubtitleDetailSettings } from "@/features/settings/tv/TVSubtitleDetailSettings";
import { TVSubtitleSettings } from "@/features/settings/tv/TVSubtitleSettings";
import { useTVAccountSwitch } from "@/features/settings/tv/useTVAccountSwitch";
import { useTVClearCache } from "@/features/settings/tv/useTVClearCache";
import { useTVConfirmLogOut } from "@/features/settings/tv/useTVConfirmLogOut";
import { useMediaPreferences } from "@/hooks/useMediaPreferences";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import {
  getActiveVideoPlayerEngine,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { storage } from "@/utils/mmkv";

// Spec: components/tv/settings/settingsTabRoot.test.tsx (one under app/ would be a route).
export default function SettingsTV() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const { available: syncPlayAvailable } = useSyncPlay();
  const user = useAtomValue(userAtom);
  const api = useAtomValue(apiAtom);
  // One owner: it seeds the local copy from the server on mount.
  const media = useMediaPreferences();
  const accountSwitch = useTVAccountSwitch();
  const confirmLogOut = useTVConfirmLogOut();
  const handleClearCache = useTVClearCache();

  // ExoPlayer is opt-in on Android TV only. This reads the engine, not the renderer.
  const isAndroidTv = Platform.OS === "android" && Platform.isTV;
  const currentVideoPlayer = getActiveVideoPlayerEngine(settings);
  const isMpv = currentVideoPlayer !== VideoPlayer.ExoPlayer;

  const sections: TVSettingsSection[] = [
    {
      key: "account",
      icon: "person",
      title: t("home.settings.switch_user.account"),
      render: () => (
        <>
          <TVSectionHeader title={user?.Name ?? ""} />
          <TVSettingsRow
            label={t("home.settings.user_info.server")}
            value={api?.basePath}
          />
          {accountSwitch.hasOtherAccounts ? (
            <TVSettingsOptionButton
              ref={accountSwitch.switchUserRowRef}
              label={t("home.settings.switch_user.switch_user")}
              onPress={accountSwitch.handleSwitchUser}
              disabled={accountSwitch.switchOpen}
            />
          ) : null}
          <TVSettingsOptionButton
            label={t("home.settings.log_out_button")}
            onPress={confirmLogOut}
          />
          <TVSecuritySettings />
        </>
      ),
    },
    {
      key: "playback",
      icon: "playback",
      title: t("home.settings.playback_controls.title"),
      render: () => (
        <>
          <TVPlaybackSettings />
          <TVSegmentSkipSettings />
        </>
      ),
    },
    {
      key: "languages",
      icon: "subtitles",
      title: t("home.settings.audio_subtitles.title"),
      render: () => (
        <>
          <TVAudioSettings media={media} />
          <TVSubtitleSettings media={media} />
        </>
      ),
    },
    {
      key: "appearance",
      icon: "show",
      title: t("home.settings.appearance.title"),
      render: () => <TVAppearanceSettings />,
    },
    {
      key: "advanced",
      icon: "advanced",
      title: t("home.settings.advanced.title"),
      render: () => (
        <>
          <TVPlayerSettings
            isAndroidTv={isAndroidTv}
            currentVideoPlayer={currentVideoPlayer}
            isMpv={isMpv}
          />
          {/* mpv-only knobs; ExoPlayer derives its LoadControl itself. */}
          {isMpv ? <TVMpvSettings /> : null}
          <TVSubtitleDetailSettings isMpv={isMpv} />
          <TVOpenSubtitlesSettings />
          {syncPlayAvailable ? (
            <>
              <TVSectionHeader title={t("syncplay.title")} />
              <TVSettingsToggle
                label={t("syncplay.ignore_wait")}
                value={settings.syncPlayIgnoreWait}
                onToggle={(value) =>
                  updateSettings({ syncPlayIgnoreWait: value })
                }
              />
              <TVSettingsNote>
                {t("syncplay.ignore_wait_setting_hint")}
              </TVSettingsNote>
            </>
          ) : null}
          <TVCustomHeadersSection serverUrl={storage.getString("serverUrl")} />
          <TVSectionHeader title={t("home.settings.storage.storage_title")} />
          <TVSettingsOptionButton
            label={t("home.settings.storage.clear_all_cache")}
            onPress={handleClearCache}
          />
        </>
      ),
    },
  ];

  return (
    <TVFocusGuideView
      // Under the switch-user sheet the page takes no focus.
      focusable={!accountSwitch.switchOpen}
      pointerEvents={accountSwitch.switchOpen ? "none" : "auto"}
      style={styles.page}
    >
      <TVBelowTabBar>
        <TVSettingsSections
          title={t("home.settings.settings_title")}
          sections={sections}
        />
      </TVBelowTabBar>
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
});
