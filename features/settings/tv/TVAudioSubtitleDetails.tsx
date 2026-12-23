import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import type { MediaPreferences } from "@/hooks/useMediaPreferences";
import { defaultValues, useSettings } from "@/utils/atoms/settings";
import { TVSettingsRangeStepper } from "./TVSettingsRangeStepper";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** What hardly anyone has to touch about audio and subtitles. */
export function TVAudioSubtitleDetails({
  isMpv,
  media,
}: {
  isMpv: boolean;
  media: MediaPreferences;
}) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { updateMediaSettings } = media;
  const currentAlignX = settings.subtitleAlignX ?? "center";
  const currentAlignY = settings.subtitleAlignY ?? "bottom";

  const alignXOptions = useMemo(
    () =>
      choices<string>(currentAlignX, [
        { label: t("home.settings.subtitles.align.left"), value: "left" },
        { label: t("home.settings.subtitles.align.center"), value: "center" },
        { label: t("home.settings.subtitles.align.right"), value: "right" },
      ]),
    [currentAlignX, t],
  );

  const alignYOptions = useMemo(
    () =>
      choices<string>(currentAlignY, [
        { label: t("home.settings.subtitles.align.top"), value: "top" },
        { label: t("home.settings.subtitles.align.center"), value: "center" },
        { label: t("home.settings.subtitles.align.bottom"), value: "bottom" },
      ]),
    [currentAlignY, t],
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

  const subtitleMarginY =
    settings.subtitleMarginY ?? defaultValues.subtitleMarginY ?? 0;

  return (
    <>
      <TVSectionHeader title={t("home.settings.audio.audio_title")} />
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
      <TVSectionHeader title={t("home.settings.subtitles.subtitle_title")} />
      <TVSettingsToggle
        label={t("home.settings.subtitles.set_subtitle_track")}
        value={settings.rememberSubtitleSelections}
        disabledByAdmin={pluginSettings?.rememberSubtitleSelections?.locked}
        onToggle={(value) =>
          updateMediaSettings({ rememberSubtitleSelections: value })
        }
      />
      <TVSettingsToggle
        label={t("home.settings.subtitles.subtitles_on_mute")}
        value={settings.subtitlesOnMute}
        disabled={pluginSettings?.subtitlesOnMute?.locked}
        onToggle={(value) => updateSettings({ subtitlesOnMute: value })}
      />
      {settings.subtitlesOnMute && (
        <TVSettingsToggle
          label={t("home.settings.subtitles.subtitles_on_mute_allow_restart")}
          value={settings.subtitlesOnMuteAllowRestart}
          disabled={pluginSettings?.subtitlesOnMuteAllowRestart?.locked}
          onToggle={(value) =>
            updateSettings({ subtitlesOnMuteAllowRestart: value })
          }
        />
      )}
      <TVSectionHeader
        title={t("home.settings.subtitles.subtitle_appearance_title")}
      />
      <TVSettingsRangeStepper
        label={t("home.settings.subtitles.subtitle_exact_size")}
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
      <TVSettingsRangeStepper
        label={t("home.settings.subtitles.subtitle_margin_y")}
        value={subtitleMarginY}
        step={5}
        min={-100}
        max={100}
        disabledByAdmin={pluginSettings?.subtitleMarginY?.locked}
        onChange={(value) => updateSettings({ subtitleMarginY: value })}
      />
      {/* ExoPlayer follows authored cue alignment; hide on ExoPlayer. */}
      {isMpv && (
        <TVSettingsSelect
          label={t("home.settings.subtitles.subtitle_align_x")}
          options={alignXOptions}
          fallback={t("home.settings.subtitles.align.center")}
          disabledByAdmin={pluginSettings?.subtitleAlignX?.locked}
          onSelect={(value) =>
            updateSettings({
              subtitleAlignX: value as "left" | "center" | "right",
            })
          }
        />
      )}
      <TVSettingsSelect
        label={t("home.settings.subtitles.subtitle_align_y")}
        options={alignYOptions}
        fallback={t("home.settings.subtitles.align.bottom")}
        disabledByAdmin={pluginSettings?.subtitleAlignY?.locked}
        onSelect={(value) =>
          updateSettings({
            subtitleAlignY: value as "top" | "center" | "bottom",
          })
        }
      />
      {settings.subtitleBackground && isMpv && (
        <TVSettingsRangeStepper
          label={t("home.settings.subtitles.subtitle_background_padding")}
          value={settings.subtitleBackgroundPadding ?? 8}
          step={1}
          min={0}
          max={30}
          disabledByAdmin={pluginSettings?.subtitleBackgroundPadding?.locked}
          onChange={(value) =>
            updateSettings({ subtitleBackgroundPadding: value })
          }
        />
      )}
    </>
  );
}
