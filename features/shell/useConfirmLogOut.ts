import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform } from "react-native";
import { useActionSheet } from "@/hooks/useActionSheet";
import { useJellyfin } from "@/providers/JellyfinProvider";

/** Asks first, then logs out: from the account sheet and from Settings. */
export const useConfirmLogOut = () => {
  const { t } = useTranslation();
  const { logout } = useJellyfin();
  const { showActionSheetWithOptions } = useActionSheet();

  return useCallback(() => {
    const title = t("adafin.shell.log_out_title");
    const message = t("adafin.shell.log_out_message");
    const cancel = t("common.cancel");
    const confirm = t("home.settings.log_out_button");

    // Android's own alert is white, with white buttons, on a phone in light mode.
    if (Platform.OS === "android" && !Platform.isTV) {
      showActionSheetWithOptions(
        {
          title,
          message,
          options: [confirm, cancel],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (index) => {
          if (index === 0) logout();
        },
      );
      return;
    }

    Alert.alert(title, message, [
      { text: cancel, style: "cancel" },
      {
        text: confirm,
        style: "destructive",
        onPress: () => {
          logout();
        },
      },
    ]);
  }, [t, logout, showActionSheetWithOptions]);
};
