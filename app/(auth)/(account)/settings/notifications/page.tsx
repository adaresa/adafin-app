import { useTranslation } from "react-i18next";
import { NotificationsSettings } from "@/features/settings/notifications/NotificationsSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";

export default function NotificationsSettingsPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.notifications.title")}>
      <NotificationsSettings />
    </SettingsPage>
  );
}
