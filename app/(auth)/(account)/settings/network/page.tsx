import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { ADAFIN_FEATURES } from "@/constants/Features";
import { CustomHeadersSettings } from "@/features/settings/CustomHeadersSettings";
import { LocalNetworkSettings } from "@/features/settings/LocalNetworkSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";
import { apiAtom } from "@/providers/JellyfinProvider";
import { storage } from "@/utils/mmkv";

export default function NetworkSettingsPage() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);

  const remoteUrl = storage.getString("serverUrl");

  return (
    <SettingsPage title={t("home.settings.network.title")}>
      <ListGroup title={t("home.settings.network.current_server")}>
        <ListItem
          title={t("home.settings.network.remote_url")}
          subtitle={remoteUrl ?? t("home.settings.network.not_configured")}
        />
        <ListItem
          title={t("home.settings.network.active_url")}
          subtitle={api?.basePath ?? t("home.settings.network.not_connected")}
        />
      </ListGroup>

      {ADAFIN_FEATURES.homeWifiSwitching && (
        <View className='mt-4'>
          <LocalNetworkSettings />
        </View>
      )}

      <View className='mt-4'>
        <CustomHeadersSettings />
      </View>
    </SettingsPage>
  );
}
