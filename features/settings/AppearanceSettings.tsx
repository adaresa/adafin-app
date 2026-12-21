import type React from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { useSettings } from "@/utils/atoms/settings";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

export const AppearanceSettings: React.FC = () => {
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { t } = useTranslation();

  if (!settings) return null;

  return (
    <ListGroup title={t("home.settings.appearance.title")} className=''>
      <ListItem
        title={t("home.settings.other.show_custom_menu_links")}
        subtitle={t("home.settings.other.show_custom_menu_links_hint")}
        disabled={pluginSettings?.showCustomMenuLinks?.locked}
        onPress={() =>
          Linking.openURL(
            "https://jellyfin.org/docs/general/clients/web-config/#custom-menu-links",
          )
        }
      >
        <SettingSwitch
          value={settings.showCustomMenuLinks}
          disabled={pluginSettings?.showCustomMenuLinks?.locked}
          onValueChange={(value) =>
            updateSettings({ showCustomMenuLinks: value })
          }
        />
      </ListItem>
      {/* Only what the phone's Home draws: no carousel, no merged Continue and
          Next up, no Upcoming. Those are the TV's (TVAppearanceSettings). */}
      <ListItem
        title={t("home.settings.appearance.use_episode_images_next_up")}
        subtitle={t("home.settings.appearance.use_episode_images_next_up_hint")}
      >
        <SettingSwitch
          value={settings.useEpisodeImagesForNextUp}
          onValueChange={(value) =>
            updateSettings({ useEpisodeImagesForNextUp: value })
          }
        />
      </ListItem>
      <ListItem
        title={t("home.settings.appearance.hide_remote_session_button")}
        subtitle={t("home.settings.appearance.hide_remote_session_button_hint")}
      >
        <SettingSwitch
          value={settings.hideRemoteSessionButton}
          onValueChange={(value) =>
            updateSettings({ hideRemoteSessionButton: value })
          }
        />
      </ListItem>
      {Platform.OS === "ios" && !Platform.isTV && (
        <ListItem
          title={t("home.settings.appearance.download_live_activity")}
          subtitle={t("home.settings.appearance.download_live_activity_hint")}
        >
          <SettingSwitch
            value={settings.showDownloadLiveActivity}
            onValueChange={(value) =>
              updateSettings({ showDownloadLiveActivity: value })
            }
          />
        </ListItem>
      )}
    </ListGroup>
  );
};
