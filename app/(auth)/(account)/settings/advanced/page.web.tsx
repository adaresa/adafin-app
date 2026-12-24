import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { SettingValue } from "@/features/settings/SettingValue";
import { SwitchRow } from "@/features/settings/web/SwitchRow";
import { SESSIONS_HREF } from "@/features/shell/routes";
import useRouter from "@/hooks/useAppRouter";
import { userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";

/**
 * What few people change, on one page. The phone's other advanced pages set
 * gestures, buffers and downloads, which a browser has none of.
 */
export default function AdvancedSettingsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const isAdmin = useAtomValue(userAtom)?.Policy?.IsAdministrator;
  const speed = t("home.settings.other.default_playback_speed");
  const speedLocked = pluginSettings?.defaultPlaybackSpeed?.locked;

  return (
    <SettingsPage title={t("home.settings.advanced.title")}>
      <ListGroup title={t("home.settings.playback_controls.title")}>
        <SwitchRow
          setting='rememberAudioSelections'
          title={t("home.settings.audio.set_audio_track")}
        />
        <SwitchRow
          setting='rememberSubtitleSelections'
          title={t("home.settings.subtitles.set_subtitle_track")}
        />
        <ListItem title={speed} disabled={speedLocked}>
          <PlatformDropdown
            title={speed}
            disabled={speedLocked}
            groups={[
              {
                options: PLAYBACK_SPEEDS.map(({ label, value }) => ({
                  type: "radio" as const,
                  label,
                  value,
                  selected: value === settings.defaultPlaybackSpeed,
                  onPress: () =>
                    updateSettings({ defaultPlaybackSpeed: value }),
                })),
              },
            ]}
            trigger={
              <SettingValue
                label={
                  PLAYBACK_SPEEDS.find(
                    ({ value }) => value === settings.defaultPlaybackSpeed,
                  )?.label ?? "1x"
                }
              />
            }
          />
        </ListItem>
        <SwitchRow
          setting='showTechnicalDetails'
          title={t("home.settings.advanced.technical_details")}
          subtitle={t("home.settings.advanced.technical_details_hint")}
        />
      </ListGroup>

      <ListGroup title={t("home.settings.appearance.title")}>
        <SwitchRow
          setting='useEpisodeImagesForNextUp'
          title={t("home.settings.appearance.use_episode_images_next_up")}
          subtitle={t(
            "home.settings.appearance.use_episode_images_next_up_hint",
          )}
        />
        <SwitchRow
          setting='showCustomMenuLinks'
          title={t("home.settings.other.show_custom_menu_links")}
          subtitle={t("home.settings.other.show_custom_menu_links_hint")}
        />
        <ListItem
          title={t("home.settings.other.hide_libraries")}
          onPress={() => router.push("/settings/hide-libraries/page")}
          showArrow
        />
      </ListGroup>

      {isAdmin ? (
        <ListGroup title={t("home.settings.user_info.server")}>
          <ListItem
            title={t("home.sessions.title")}
            onPress={() => router.push(SESSIONS_HREF)}
            showArrow
          />
        </ListGroup>
      ) : null}
    </SettingsPage>
  );
}
