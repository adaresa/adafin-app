import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { useJellyfin } from "@/providers/JellyfinProvider";

/** Asks first, then logs out: from the account sheet and from Settings. */
export const useConfirmLogOut = () => {
  const { t } = useTranslation();
  const { logout } = useJellyfin();

  return useCallback(
    () =>
      Alert.alert(
        t("adafin.shell.log_out_title"),
        t("adafin.shell.log_out_message"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("home.settings.log_out_button"),
            style: "destructive",
            onPress: () => {
              logout();
            },
          },
        ],
      ),
    [t, logout],
  );
};
