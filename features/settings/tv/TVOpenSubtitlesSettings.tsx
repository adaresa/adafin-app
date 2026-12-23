import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  TVSectionHeader,
  TVSettingsNote,
  TVSettingsTextInput,
} from "@/components/tv";
import { useSettings } from "@/utils/atoms/settings";

export function TVOpenSubtitlesSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();

  // Committed on blur only.
  const [openSubtitlesApiKey, setOpenSubtitlesApiKey] = useState(
    settings.openSubtitlesApiKey || "",
  );

  return (
    <>
      <TVSectionHeader
        title={t("home.settings.subtitles.opensubtitles_title")}
      />
      <TVSettingsNote>
        {t("home.settings.subtitles.opensubtitles_hint")}
      </TVSettingsNote>
      <TVSettingsTextInput
        label={t("home.settings.subtitles.opensubtitles_api_key")}
        value={openSubtitlesApiKey}
        placeholder={t(
          "home.settings.subtitles.opensubtitles_api_key_placeholder",
        )}
        onChangeText={setOpenSubtitlesApiKey}
        onBlur={() => updateSettings({ openSubtitlesApiKey })}
        secureTextEntry
      />
      <TVSettingsNote>
        {t("home.settings.subtitles.opensubtitles_get_key")}
      </TVSettingsNote>
    </>
  );
}
