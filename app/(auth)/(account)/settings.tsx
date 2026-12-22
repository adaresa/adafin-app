import { useNavigation } from "expo-router";
import { t } from "i18next";
import { useEffect } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderButton } from "@/components/common/HeaderButton";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { ADAFIN_FEATURES } from "@/constants/Features";
import { NOTIFICATIONS_SETTINGS_ROUTE } from "@/constants/Notifications";
import { AppLanguageSelector } from "@/features/settings/AppLanguageSelector";
import { QuickConnect } from "@/features/settings/QuickConnect";
import {
  ABOUT_HREF,
  ADVANCED_SETTINGS_HREF,
  DOWNLOAD_SETTINGS_HREF,
} from "@/features/shell/routes";
import { useConfirmLogOut } from "@/features/shell/useConfirmLogOut";
import useRouter from "@/hooks/useAppRouter";
import { useMyNotifications } from "@/hooks/useMyNotifications";

const SettingsTV = Platform.isTV ? require("./settings.tv").default : null;

function SettingsMobile() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { supported: notificationsSupported, mine: notifications } =
    useMyNotifications();
  const confirmLogOut = useConfirmLogOut();

  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderButton variant='text' onPress={confirmLogOut}>
          <Text className='text-red-600'>
            {t("home.settings.log_out_button")}
          </Text>
        </HeaderButton>
      ),
    });
  }, [navigation, confirmLogOut]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
        // About, the last row, clears the home indicator.
        paddingBottom: insets.bottom + 24,
      }}
    >
      <View
        className='p-4 flex flex-col'
        style={{ paddingTop: Platform.OS === "android" ? 10 : 0 }}
      >
        {/* What most people change. The rest works as it ships and sits under
            Advanced; a new power-user option belongs there. */}
        <ListGroup className='mb-4'>
          <ListItem
            onPress={() => router.push("/settings/playback-controls/page")}
            showArrow
            title={t("home.settings.playback_controls.title")}
          />
          <ListItem
            onPress={() => router.push("/settings/audio-subtitles/page")}
            showArrow
            title={t("home.settings.audio_subtitles.title")}
          />
          <ListItem
            onPress={() => router.push(DOWNLOAD_SETTINGS_HREF)}
            showArrow
            title={t("adafin.shell.download_settings")}
          />
          {/* Only once the server's plugin answered: an older one has no such screen. */}
          {notificationsSupported && notifications !== undefined && (
            <ListItem
              onPress={() => router.push(NOTIFICATIONS_SETTINGS_ROUTE)}
              showArrow
              title={t("home.settings.notifications.title")}
            />
          )}
          <ListItem
            onPress={() =>
              router.push("/settings/appearance/hide-libraries/page")
            }
            showArrow
            title={t("home.settings.other.hide_libraries")}
          />
        </ListGroup>

        <View className='mb-4'>
          <AppLanguageSelector />
        </View>

        <QuickConnect className='mb-4' />

        {/* Quick Connect needs no local network access, so on every phone. */}
        {ADAFIN_FEATURES.tvQrSignIn && (
          <View className='mb-4'>
            <ListGroup title={t("pairing.pair_with_phone_title")}>
              <ListItem
                onPress={() => router.push("/companion-login")}
                title={t("pairing.pair_with_phone")}
                textColor='blue'
              />
            </ListGroup>
          </View>
        )}

        <ListGroup>
          <ListItem
            onPress={() => router.push(ADVANCED_SETTINGS_HREF)}
            showArrow
            title={t("home.settings.advanced.title")}
          />
          <ListItem
            onPress={() => router.push(ABOUT_HREF)}
            showArrow
            title={t("adafin.about.title")}
          />
        </ListGroup>
      </View>
    </ScrollView>
  );
}

export default function settings() {
  if (Platform.isTV && SettingsTV) {
    return <SettingsTV />;
  }

  return <SettingsMobile />;
}
