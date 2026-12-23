import {
  type CultureDto,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import { SUBTITLE_SIZE_PRESETS } from "@/constants/Playback";
import type { MediaPreferences } from "@/hooks/useMediaPreferences";
import { useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { cultureChoices } from "./cultureChoices";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

export function TVSubtitleSettings({ media }: { media: MediaPreferences }) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { updateMediaSettings, cultures } = media;

  const currentSubtitleMode =
    settings.subtitleMode || SubtitlePlaybackMode.Default;

  const subtitleLanguageOptions: TVOptionItem<CultureDto | null>[] =
    useMemo(() => {
      const selectedLanguage =
        settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName;
      return [
        {
          label: t("home.settings.subtitles.none"),
          value: null,
          selected: !settings.defaultSubtitleLanguage,
        },
        ...cultureChoices(t, cultures, selectedLanguage),
      ];
    }, [cultures, settings.defaultSubtitleLanguage, t]);

  const subtitleModeOptions = useMemo(
    () =>
      choices(currentSubtitleMode, [
        {
          label: t("home.settings.subtitles.modes.Default"),
          value: SubtitlePlaybackMode.Default,
        },
        {
          label: t("home.settings.subtitles.modes.Smart"),
          value: SubtitlePlaybackMode.Smart,
        },
        {
          label: t("home.settings.subtitles.modes.OnlyForced"),
          value: SubtitlePlaybackMode.OnlyForced,
        },
        {
          label: t("home.settings.subtitles.modes.Always"),
          value: SubtitlePlaybackMode.Always,
        },
        {
          label: t("home.settings.subtitles.modes.None"),
          value: SubtitlePlaybackMode.None,
        },
      ]),
    [t, currentSubtitleMode],
  );

  const sizeOptions = useMemo(() => {
    const presets = SUBTITLE_SIZE_PRESETS.map(({ size, labelKey }) => ({
      label: t(labelKey),
      value: size as number,
    }));
    const size = settings.subtitleSize;
    // One set in the player or under Advanced stays, under its own name.
    return choices(
      size,
      presets.some(({ value }) => value === size)
        ? presets
        : [
            ...presets,
            {
              label: t("home.settings.subtitles.sizes.custom", { size }),
              value: size,
            },
          ],
    );
  }, [settings.subtitleSize, t]);

  const subtitleColorOptions = useMemo(
    () =>
      choices(settings.subtitleColor, [
        { label: t("home.settings.subtitles.colors.white"), value: "#FFFFFF" },
        { label: t("home.settings.subtitles.colors.yellow"), value: "#FFFF00" },
        { label: t("home.settings.subtitles.colors.cyan"), value: "#00FFFF" },
        { label: t("home.settings.subtitles.colors.green"), value: "#00FF00" },
        {
          label: t("home.settings.subtitles.colors.magenta"),
          value: "#FF00FF",
        },
        { label: t("home.settings.subtitles.colors.red"), value: "#FF0000" },
      ]),
    [settings.subtitleColor, t],
  );

  return (
    <>
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_language")}
        title={t("home.settings.subtitles.language")}
        options={subtitleLanguageOptions}
        fallback={t("home.settings.subtitles.none")}
        disabledByAdmin={pluginSettings?.defaultSubtitleLanguage?.locked}
        onSelect={(value) =>
          updateMediaSettings({ defaultSubtitleLanguage: value })
        }
      />
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_mode")}
        options={subtitleModeOptions}
        fallback={t("home.settings.subtitles.modes.Default")}
        disabledByAdmin={pluginSettings?.subtitleMode?.locked}
        onSelect={(value) => updateMediaSettings({ subtitleMode: value })}
      />
      <TVSectionHeader
        title={t("home.settings.subtitles.subtitle_appearance_title")}
      />
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_size")}
        options={sizeOptions}
        fallback={t("home.settings.subtitles.sizes.medium")}
        disabledByAdmin={pluginSettings?.subtitleSize?.locked}
        onSelect={(value) => updateSettings({ subtitleSize: value })}
      />
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_color")}
        options={subtitleColorOptions}
        fallback={t("home.settings.subtitles.colors.white")}
        disabledByAdmin={pluginSettings?.subtitleColor?.locked}
        onSelect={(value) => updateSettings({ subtitleColor: value })}
      />
      <TVSettingsToggle
        label={t("home.settings.subtitles.subtitle_background")}
        value={settings.subtitleBackground}
        disabledByAdmin={pluginSettings?.subtitleBackground?.locked}
        onToggle={(value) => updateSettings({ subtitleBackground: value })}
      />
    </>
  );
}
