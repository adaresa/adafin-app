import type { CultureDto } from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TVOptionItem } from "@/components/tv";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import type { MediaPreferences } from "@/hooks/useMediaPreferences";
import { AudioTranscodeMode, useSettings } from "@/utils/atoms/settings";
import { ORIGINAL_LANGUAGE } from "@/utils/jellyfin/serverVersion";
import { cultureChoices } from "./cultureChoices";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** The Audio section: default language, track memory and transcoding. */
export function TVAudioSettings({ media }: { media: MediaPreferences }) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const {
    updateMediaSettings,
    cultures,
    supportsOriginalAudioLanguage,
    isReady,
  } = media;

  const currentAudioTranscode =
    settings.audioTranscodeMode || AudioTranscodeMode.Auto;

  const audioTranscodeModeOptions = useMemo(
    () =>
      choices(currentAudioTranscode, [
        {
          label: t("home.settings.audio.transcode_mode.auto"),
          value: AudioTranscodeMode.Auto,
        },
        {
          label: t("home.settings.audio.transcode_mode.stereo"),
          value: AudioTranscodeMode.ForceStereo,
        },
        {
          label: t("home.settings.audio.transcode_mode.5_1"),
          value: AudioTranscodeMode.Allow51,
        },
        {
          label: t("home.settings.audio.transcode_mode.passthrough"),
          value: AudioTranscodeMode.AllowAll,
        },
      ]),
    [t, currentAudioTranscode],
  );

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
    <>
      <TVSectionHeader title={t("home.settings.audio.audio_title")} />
      <TVSettingsSelect
        label={t("home.settings.audio.audio_language")}
        title={t("home.settings.audio.language")}
        options={audioLanguageOptions}
        fallback={t("home.settings.audio.none")}
        disabledByAdmin={pluginSettings?.defaultAudioLanguage?.locked}
        disabled={!isReady}
        onSelect={(value) =>
          updateMediaSettings({ defaultAudioLanguage: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.audio.play_default_audio_track")}
        value={settings.playDefaultAudioTrack}
        disabledByAdmin={pluginSettings?.playDefaultAudioTrack?.locked}
        onToggle={(value) =>
          updateMediaSettings({ playDefaultAudioTrack: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.audio.set_audio_track")}
        value={settings.rememberAudioSelections}
        disabledByAdmin={pluginSettings?.rememberAudioSelections?.locked}
        onToggle={(value) =>
          updateMediaSettings({ rememberAudioSelections: value })
        }
      />
      <TVSettingsSelect
        label={t("home.settings.audio.transcode_mode.title")}
        options={audioTranscodeModeOptions}
        fallback={t("home.settings.audio.transcode_mode.auto")}
        disabledByAdmin={pluginSettings?.audioTranscodeMode?.locked}
        onSelect={(value) => updateSettings({ audioTranscodeMode: value })}
      />
    </>
  );
}
