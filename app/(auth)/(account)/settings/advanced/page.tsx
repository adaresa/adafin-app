import { useTranslation } from "react-i18next";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { StorageSettings } from "@/features/settings/StorageSettings";
import { UserInfo } from "@/features/settings/UserInfo";
import useRouter from "@/hooks/useAppRouter";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useSettings } from "@/utils/atoms/settings";

/** Everything Settings keeps out of its everyday list. */
export default function AdvancedSettingsPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { available: syncPlayAvailable } = useSyncPlay();
  const { settings, updateSettings } = useSettings();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: insets.bottom + 24,
      }}
    >
      <View
        className='p-4 flex flex-col'
        style={{ paddingTop: Platform.OS === "android" ? 10 : 0 }}
      >
        <ListGroup
          className='mb-4'
          title={t("home.settings.playback_controls.title")}
        >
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
            onPress={() =>
              router.push("/settings/advanced/audio-subtitles/page")
            }
            showArrow
            title={t("home.settings.audio_subtitles.title")}
          />
          <ListItem
            onPress={() => router.push("/settings/music/page")}
            showArrow
            title={t("home.settings.music.title")}
          />
        </ListGroup>

        {syncPlayAvailable && (
          <ListGroup className='mb-4' title={t("syncplay.title")}>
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

        <ListGroup className='mb-4' title={t("home.settings.advanced.app")}>
          <ListItem
            onPress={() => router.push("/settings/appearance/page")}
            showArrow
            title={t("home.settings.appearance.title")}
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
          <ListItem
            onPress={() => router.push("/settings/intro/page")}
            showArrow
            title={t("home.settings.intro.title")}
          />
        </ListGroup>

        <UserInfo className='mb-4' />

        <StorageSettings />
      </View>
    </ScrollView>
  );
}
