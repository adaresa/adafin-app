import { useTranslation } from "react-i18next";
import { AdvancedSubtitleSettings } from "@/features/settings/AdvancedSubtitleSettings";
import { MediaProvider } from "@/features/settings/MediaContext";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";

export default function AdvancedAudioSubtitlesPage() {
  const { t } = useTranslation();
  useDismissKeyboardOnLeave();

  return (
    <SettingsPage title={t("home.settings.advanced.audio_subtitles")}>
      <MediaProvider>
        <AdvancedSubtitleSettings />
      </MediaProvider>
    </SettingsPage>
  );
}
