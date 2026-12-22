import { useTranslation } from "react-i18next";
import { DownloadSettings } from "@/features/downloads/DownloadSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";

export function DownloadSettingsScreen() {
  const { t } = useTranslation();
  return (
    <SettingsPage title={t("adafin.shell.downloads")}>
      <DownloadSettings />
    </SettingsPage>
  );
}
