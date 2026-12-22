import { useTranslation } from "react-i18next";
import { GestureControls } from "@/features/settings/GestureControls";
import { MpvVoSettings } from "@/features/settings/MpvVoSettings";
import { PlayerBehaviorSettings } from "@/features/settings/PlayerBehaviorSettings";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { VideoPlayerSelector } from "@/features/settings/VideoPlayerSelector";

export default function AdvancedPlayerPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.advanced.player")}>
      <VideoPlayerSelector />
      <GestureControls />
      <PlayerBehaviorSettings />
      <MpvVoSettings />
    </SettingsPage>
  );
}
