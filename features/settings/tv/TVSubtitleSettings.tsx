import {
  type CultureDto,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import type { MediaPreferences } from "@/hooks/useMediaPreferences";
import { useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { cultureChoices } from "./cultureChoices";
import { TVSettingsRangeStepper } from "./TVSettingsRangeStepper";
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

  const fontOptions = useMemo(
    () =>
      choices(settings.subtitleFont, [
        { label: t("home.settings.subtitles.fonts.system"), value: "System" },
        {
          label: t("home.settings.subtitles.fonts.sans_serif"),
          value: "sans-serif",
        },
        { label: t("home.settings.subtitles.fonts.serif"), value: "serif" },
        {
          label: t("home.settings.subtitles.fonts.monospace"),
          value: "monospace",
        },
        {
          label: t("home.settings.subtitles.fonts.dyslexic"),
          value: "opendyslexic",
        },
      ]),
    [settings.subtitleFont, t],
  );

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
      <TVSectionHeader title={t("home.settings.subtitles.subtitle_title")} />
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
      <TVSettingsToggle
        label={t("home.settings.subtitles.set_subtitle_track")}
        value={settings.rememberSubtitleSelections}
        disabledByAdmin={pluginSettings?.rememberSubtitleSelections?.locked}
        onToggle={(value) =>
          updateMediaSettings({ rememberSubtitleSelections: value })
        }
      />
      <TVSectionHeader
        title={t("home.settings.subtitles.subtitle_appearance_title")}
      />
      <TVSettingsRangeStepper
        label={t("home.settings.subtitles.subtitle_size")}
        value={settings.subtitleSize}
        step={0.1}
        min={0.1}
        max={3.0}
        disabledByAdmin={pluginSettings?.subtitleSize?.locked}
        onChange={(value) =>
          updateSettings({ subtitleSize: Math.round(value * 10) / 10 })
        }
        formatValue={(v) => `${v.toFixed(1)}x`}
      />
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_font")}
        options={fontOptions}
        fallback={t("home.settings.subtitles.fonts.system")}
        disabledByAdmin={pluginSettings?.subtitleFont?.locked}
        onSelect={(value) => updateSettings({ subtitleFont: value })}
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
      {settings.subtitleBackground && (
        <TVSettingsRangeStepper
          label={t("home.settings.subtitles.subtitle_background_opacity")}
          value={settings.subtitleBackgroundOpacity ?? 60}
          step={5}
          min={0}
          max={100}
          disabledByAdmin={pluginSettings?.subtitleBackgroundOpacity?.locked}
          onChange={(value) =>
            updateSettings({ subtitleBackgroundOpacity: value })
          }
          formatValue={(v) => `${v}%`}
        />
      )}
    </>
  );
}
