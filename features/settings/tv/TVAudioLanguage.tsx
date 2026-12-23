import type { CultureDto } from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { MediaPreferences } from "@/hooks/useMediaPreferences";
import { useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { ORIGINAL_LANGUAGE } from "@/utils/jellyfin/serverVersion";
import { cultureChoices } from "./cultureChoices";
import { TVSettingsSelect } from "./TVSettingsSelect";

export function TVAudioLanguage({ media }: { media: MediaPreferences }) {
  const { t } = useTranslation();
  const { settings, pluginSettings } = useSettings();
  const {
    updateMediaSettings,
    cultures,
    supportsOriginalAudioLanguage,
    isReady,
  } = media;

  const audioLanguageOptions: TVOptionItem<CultureDto | null>[] =
    useMemo(() => {
      const selectedLanguage =
        settings.defaultAudioLanguage?.ThreeLetterISOLanguageName;
      return [
        {
          label: t("home.settings.audio.none"),
          value: null,
          selected: !settings.defaultAudioLanguage,
        },
        ...(supportsOriginalAudioLanguage
          ? [
              {
                label: t("home.settings.audio.original_language"),
                value: {
                  ThreeLetterISOLanguageName: ORIGINAL_LANGUAGE,
                } as CultureDto,
                selected: selectedLanguage === ORIGINAL_LANGUAGE,
              },
            ]
          : []),
        ...cultureChoices(t, cultures, selectedLanguage),
      ];
    }, [
      cultures,
      settings.defaultAudioLanguage,
      supportsOriginalAudioLanguage,
      t,
    ]);

  return (
    <TVSettingsSelect
      label={t("home.settings.audio.audio_language")}
      title={t("home.settings.audio.language")}
      options={audioLanguageOptions}
      fallback={t("home.settings.audio.none")}
      disabledByAdmin={pluginSettings?.defaultAudioLanguage?.locked}
      disabled={!isReady}
      onSelect={(value) => updateMediaSettings({ defaultAudioLanguage: value })}
    />
  );
}
