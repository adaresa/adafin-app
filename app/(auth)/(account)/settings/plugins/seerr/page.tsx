import { useTranslation } from "react-i18next";
import { SeerrSettings } from "@/features/settings/Seerr";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";

export default function SeerrPluginPage() {
  const { t } = useTranslation();
  useDismissKeyboardOnLeave();

  return (
    <SettingsPage
      title='Seerr'
      hint={t("home.settings.plugins.seerr.page_hint")}
    >
      <SeerrSettings />
    </SettingsPage>
  );
}
