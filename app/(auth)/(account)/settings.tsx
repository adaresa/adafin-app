import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { ADAFIN_FEATURES } from "@/constants/Features";
import { NOTIFICATIONS_SETTINGS_ROUTE } from "@/constants/Notifications";
import { AccountHeader } from "@/features/settings/AccountHeader";
import { AppLanguageSelector } from "@/features/settings/AppLanguageSelector";
import { QuickConnect } from "@/features/settings/QuickConnect";
import { SettingsPage } from "@/features/settings/SettingsPage";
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
  const { t } = useTranslation();
  const router = useRouter();
  const { supported: notificationsSupported, mine: notifications } =
    useMyNotifications();
  const confirmLogOut = useConfirmLogOut();

  return (
    <SettingsPage title={t("home.settings.settings_title")}>
      <AccountHeader />

      {/* What most people change. The rest works as it ships and sits under
          Advanced; a new power-user option belongs there. */}
      <ListGroup>
        <ListItem
          icon='playback'
          onPress={() => router.push("/settings/playback-controls/page")}
          showArrow
          title={t("home.settings.playback_controls.title")}
        />
        <ListItem
          icon='subtitles'
          onPress={() => router.push("/settings/audio-subtitles/page")}
          showArrow
          title={t("home.settings.audio_subtitles.title")}
        />
        <ListItem
          icon='download'
          onPress={() => router.push(DOWNLOAD_SETTINGS_HREF)}
          showArrow
          title={t("adafin.shell.downloads")}
        />
        {/* Only once the server's plugin answered: an older one has no such screen. */}
        {notificationsSupported && notifications !== undefined && (
          <ListItem
            icon='notifications'
            onPress={() => router.push(NOTIFICATIONS_SETTINGS_ROUTE)}
            showArrow
            title={t("home.settings.notifications.title")}
          />
        )}
        <ListItem
          icon='hidden'
          onPress={() => router.push("/settings/hide-libraries/page")}
          showArrow
          title={t("home.settings.other.hide_libraries")}
        />
      </ListGroup>

      <ListGroup>
        <AppLanguageSelector />
        <QuickConnect />
        {/* Quick Connect needs no local network access, so on every phone. */}
        {ADAFIN_FEATURES.tvQrSignIn && (
          <ListItem
            icon='show'
            onPress={() => router.push("/companion-login")}
            title={t("pairing.pair_with_phone")}
            showArrow
          />
        )}
      </ListGroup>

      <ListGroup>
        <ListItem
          icon='advanced'
          onPress={() => router.push(ADVANCED_SETTINGS_HREF)}
          showArrow
          title={t("home.settings.advanced.title")}
        />
        <ListItem
          icon='about'
          onPress={() => router.push(ABOUT_HREF)}
          showArrow
          title={t("adafin.about.title")}
        />
      </ListGroup>

      <ListGroup>
        <ListItem
          icon='signOut'
          onPress={confirmLogOut}
          textColor='red'
          title={t("home.settings.log_out_button")}
        />
      </ListGroup>
    </SettingsPage>
  );
}

export default function settings() {
  if (Platform.isTV && SettingsTV) {
    return <SettingsTV />;
  }

  return <SettingsMobile />;
}
