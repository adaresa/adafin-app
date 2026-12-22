import { useTranslation } from "react-i18next";
import { MpvBufferSettings } from "@/features/settings/MpvBufferSettings";
import { AutoQualitySettings } from "@/features/settings/QualitySettings";
import { SettingsPage } from "@/features/settings/SettingsPage";

export default function AdvancedStreamingPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.advanced.streaming")}>
      <AutoQualitySettings />
      <MpvBufferSettings />
    </SettingsPage>
  );
}
