import { useTranslation } from "react-i18next";
import { AppearanceSettings } from "@/features/settings/AppearanceSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";

export default function AppearancePage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.appearance.title")}>
      <AppearanceSettings />
    </SettingsPage>
  );
}
