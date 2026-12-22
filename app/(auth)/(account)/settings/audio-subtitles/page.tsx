import { useTranslation } from "react-i18next";
import { AdvancedLink } from "@/features/settings/AdvancedLink";
import { MediaProvider } from "@/features/settings/MediaContext";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { SubtitleToggles } from "@/features/settings/SubtitleToggles";

export default function AudioSubtitlesPage() {
  const { t } = useTranslation();

  return (
    <SettingsPage title={t("home.settings.audio_subtitles.title")}>
      <MediaProvider>
        <SubtitleToggles />
      </MediaProvider>
      <AdvancedLink href='/settings/advanced/audio-subtitles/page' />
    </SettingsPage>
  );
}
