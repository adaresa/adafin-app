import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PluginSettings } from "@/features/settings/PluginSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useSettings } from "@/utils/atoms/settings";

export default function PluginsPage() {
  const { t } = useTranslation();
  const { refreshStreamyfinPluginSettings } = useSettings();

  const handleRefreshFromServer = useCallback(async () => {
    const refreshed = await refreshStreamyfinPluginSettings();
    if (refreshed) {
      toast.success(t("home.settings.plugins.streamystats.toasts.refreshed"));
    } else {
      toast.error(
        t("home.settings.plugins.streamystats.toasts.refresh_failed"),
      );
    }
  }, [refreshStreamyfinPluginSettings, t]);

  return (
    <SettingsPage title={t("home.settings.plugins.plugins_title")}>
      <PluginSettings />

      <ListGroup>
        <ListItem
          title={t("home.settings.plugins.streamystats.refresh_from_server")}
          textColor='accent'
          onPress={handleRefreshFromServer}
        />
      </ListGroup>
    </SettingsPage>
  );
}
