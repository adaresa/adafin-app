import { useTranslation } from "react-i18next";
import { AdvancedLink } from "@/features/settings/AdvancedLink";
import { MediaToggles } from "@/features/settings/MediaToggles";
import { PlaybackControlsSettings } from "@/features/settings/PlaybackControlsSettings";
import { QualitySettings } from "@/features/settings/QualitySettings";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { ADVANCED_SETTINGS_HREF } from "@/features/shell/routes";

export default function PlaybackControlsPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.playback_controls.title")}>
      <QualitySettings />
      <PlaybackControlsSettings />
      <MediaToggles />
      <AdvancedLink href={ADVANCED_SETTINGS_HREF} />
    </SettingsPage>
  );
}
