import { useTranslation } from "react-i18next";
import { HideLibrariesSettings } from "@/components/list/HideLibrariesSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";

export default function HideLibrariesPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.other.hide_libraries")}>
      <HideLibrariesSettings />
    </SettingsPage>
  );
}
