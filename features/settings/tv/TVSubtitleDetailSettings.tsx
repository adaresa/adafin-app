import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { TVSectionHeader, TVSettingsToggle } from "@/components/tv";
import { defaultValues, useSettings } from "@/utils/atoms/settings";
import { TVSettingsRangeStepper } from "./TVSettingsRangeStepper";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

/** What hardly anyone has to touch about subtitles. */
export function TVSubtitleDetailSettings({ isMpv }: { isMpv: boolean }) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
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

  const subtitleMarginY =
    settings.subtitleMarginY ?? defaultValues.subtitleMarginY ?? 0;

  return (
    <>
      <TVSectionHeader title={t("home.settings.subtitles.subtitle_title")} />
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
