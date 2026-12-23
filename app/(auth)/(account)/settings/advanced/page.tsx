import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { SESSIONS_HREF } from "@/features/shell/routes";
import useRouter from "@/hooks/useAppRouter";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";

/** Everything Settings keeps out of its everyday list. */
export default function AdvancedSettingsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { available: syncPlayAvailable } = useSyncPlay();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const isAdmin = useAtomValue(userAtom)?.Policy?.IsAdministrator;

  return (
    <SettingsPage title={t("home.settings.advanced.title")}>
      <ListGroup title={t("home.settings.playback_controls.title")}>
        <ListItem
          onPress={() => router.push("/settings/advanced/player/page")}
          showArrow
          title={t("home.settings.advanced.player")}
        />
        <ListItem
          onPress={() => router.push("/settings/advanced/streaming/page")}
          showArrow
          title={t("home.settings.advanced.streaming")}
        />
        <ListItem
          onPress={() => router.push("/settings/advanced/audio-subtitles/page")}
          showArrow
          title={t("home.settings.advanced.audio_subtitles")}
        />
        <ListItem
          onPress={() => router.push("/settings/music/page")}
          showArrow
          title={t("home.settings.music.title")}
        />
        <ListItem
          title={t("home.settings.advanced.technical_details")}
          subtitle={t(
            // The iPhone's player draws its own menu, and shows the info in any case.
            Platform.OS === "ios"
              ? "home.settings.advanced.technical_details_hint_menu"
              : "home.settings.advanced.technical_details_hint",
          )}
          disabled={pluginSettings?.showTechnicalDetails?.locked}
        >
          <SettingSwitch
            accessibilityLabel={t("home.settings.advanced.technical_details")}
            value={settings.showTechnicalDetails}
            disabled={pluginSettings?.showTechnicalDetails?.locked}
            onValueChange={(showTechnicalDetails) =>
              updateSettings({ showTechnicalDetails })
            }
          />
        </ListItem>
      </ListGroup>

      {syncPlayAvailable && (
        <ListGroup title={t("syncplay.title")}>
          <ListItem
            title={t("syncplay.ignore_wait")}
            subtitle={t("syncplay.ignore_wait_setting_hint")}
          >
            <SettingSwitch
              testID='syncplay-settings-ignore-wait'
              accessibilityLabel={t("syncplay.ignore_wait")}
              value={settings.syncPlayIgnoreWait}
              onValueChange={(value) =>
                updateSettings({ syncPlayIgnoreWait: value })
              }
            />
          </ListItem>
        </ListGroup>
      )}

      <ListGroup title={t("home.settings.advanced.app")}>
        <ListItem
          onPress={() => router.push("/settings/appearance/page")}
          showArrow
          title={t("home.settings.appearance.title")}
        />
        <ListItem
          onPress={() => router.push("/settings/hide-libraries/page")}
          showArrow
          title={t("home.settings.other.hide_libraries")}
        />
        <ListItem
          onPress={() => router.push("/settings/plugins/page")}
          showArrow
          title={t("home.settings.plugins.plugins_title")}
        />
        <ListItem
          onPress={() => router.push("/settings/network/page")}
          showArrow
          title={t("home.settings.network.title")}
        />
        <ListItem
          onPress={() => router.push("/settings/logs/page")}
          showArrow
          title={t("home.settings.logs.logs_title")}
        />
        {isAdmin && (
          <ListItem
            onPress={() => router.push(SESSIONS_HREF)}
            showArrow
            title={t("home.sessions.title")}
          />
        )}
      </ListGroup>
    </SettingsPage>
  );
}
