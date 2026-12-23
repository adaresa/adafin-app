import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { bitrateOptions } from "@/components/BitrateSelector";
import {
  TVSectionHeader,
  TVSettingsOptionButton,
  TVSettingsToggle,
} from "@/components/tv";
import {
  STILL_WATCHING_PRESET_ORDER,
  type StillWatchingPreset,
} from "@/constants/StillWatching";
import { stillWatchingPresetLabel } from "@/features/settings/stillWatchingPresetLabel";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { isNativeChromeActive, useSettings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { bitrateLabel } from "@/utils/bitrate";
import { coerceStillWatchingPreset } from "@/utils/stillWatching";

export function TVPlaybackSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { showOptions } = useTVOptionModal();

  const stillWatchingOptions: TVOptionItem<StillWatchingPreset>[] = useMemo(
    () =>
      STILL_WATCHING_PRESET_ORDER.map((preset) => ({
        label: stillWatchingPresetLabel(t, preset),
        value: preset,
        selected:
          preset === coerceStillWatchingPreset(settings.stillWatchingPreset),
      })),
    [t, settings.stillWatchingPreset],
  );

  return (
    <>
      <TVSectionHeader title={t("home.settings.playback_controls.watching")} />
      <TVSettingsOptionButton
        disabledByAdmin={pluginSettings?.defaultBitrate?.locked}
        label={t("home.settings.other.default_quality")}
        value={
          settings.defaultBitrate
            ? bitrateLabel(t, settings.defaultBitrate)
            : ""
        }
        onPress={() =>
          showOptions({
            title: t("home.settings.other.default_quality"),
            options: bitrateOptions(t, settings.defaultBitrate),
            onSelect: (value) => updateSettings({ defaultBitrate: value }),
          })
        }
      />

      <TVSettingsToggle
        disabledByAdmin={pluginSettings?.confirmBeforeStoppingPlayback?.locked}
        label={t("home.settings.other.confirm_before_stopping_playback")}
        value={settings.confirmBeforeStoppingPlayback}
        onToggle={(value) =>
          updateSettings({ confirmBeforeStoppingPlayback: value })
        }
      />

      {/* Only the native TV players ask "Still watching?" */}
      {isNativeChromeActive(settings) && settings.autoPlayNextEpisode && (
        <TVSettingsOptionButton
          disabledByAdmin={pluginSettings?.stillWatchingPreset?.locked}
          label={t("home.settings.other.still_watching")}
          value={stillWatchingPresetLabel(t, settings.stillWatchingPreset)}
          onPress={() =>
            showOptions({
              title: t("home.settings.other.still_watching"),
              options: stillWatchingOptions,
              onSelect: (value) =>
                updateSettings({ stillWatchingPreset: value }),
            })
          }
        />
      )}
    </>
  );
}
