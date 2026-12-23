import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet, TVFocusGuideView } from "react-native";
import {
  TVBelowTabBar,
  TVSectionHeader,
  TVSettingsOptionButton,
  TVSettingsRow,
} from "@/components/tv";
import { tide } from "@/design/colors";
import { TVAdvancedList } from "@/features/settings/tv/TVAdvancedPage";
import { TVAppearanceSettings } from "@/features/settings/tv/TVAppearanceSettings";
import { TVAudioLanguage } from "@/features/settings/tv/TVAudioLanguage";
import { TVPlaybackSettings } from "@/features/settings/tv/TVPlaybackSettings";
import { TVSegmentSkipSetting } from "@/features/settings/tv/TVSegmentSkipSettings";
import {
  type TVSettingsSection,
  TVSettingsSections,
} from "@/features/settings/tv/TVSettingsSections";
import { TVSubtitleSettings } from "@/features/settings/tv/TVSubtitleSettings";
import { useTVAccountSwitch } from "@/features/settings/tv/useTVAccountSwitch";
import { useTVConfirmLogOut } from "@/features/settings/tv/useTVConfirmLogOut";
import { useMediaPreferences } from "@/hooks/useMediaPreferences";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

// Spec: components/tv/settings/settingsTabRoot.test.tsx (one under app/ would be a route).
export default function SettingsTV() {
  const { t } = useTranslation();
  const user = useAtomValue(userAtom);
  const api = useAtomValue(apiAtom);
  // One owner: it seeds the local copy from the server on mount.
  const media = useMediaPreferences();
  const accountSwitch = useTVAccountSwitch();
  const confirmLogOut = useTVConfirmLogOut();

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
          <TVSegmentSkipSetting />
        </>
      ),
    },
    {
      key: "languages",
      icon: "subtitles",
      title: t("home.settings.audio_subtitles.title"),
      render: () => (
        <>
          <TVAudioLanguage media={media} />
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
      render: () => <TVAdvancedList />,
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
