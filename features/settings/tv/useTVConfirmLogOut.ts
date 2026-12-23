import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useJellyfin } from "@/providers/JellyfinProvider";

/** Asks first: signing in again takes a while with a remote. */
export function useTVConfirmLogOut() {
  const { t } = useTranslation();
  const { logout } = useJellyfin();
  const { showOptions } = useTVOptionModal();

  return useCallback(
    () =>
      showOptions({
        title: t("adafin.shell.log_out_title"),
        options: [
          { label: t("common.cancel"), value: false, selected: false },
          {
            label: t("home.settings.log_out_button"),
            value: true,
            selected: false,
          },
        ],
        deferApplyUntilDismissed: true,
        onSelect: (leaves: boolean) => {
          if (leaves) void logout();
        },
      }),
    [t, logout, showOptions],
  );
}
