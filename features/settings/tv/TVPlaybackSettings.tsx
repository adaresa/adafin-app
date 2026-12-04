import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { bitrateOptions } from "@/components/BitrateSelector";
import { Text } from "@/components/common/Text";
import type { TVOptionItem } from "@/components/tv";
import {
  TVSectionHeader,
  TVSettingsOptionButton,
  TVSettingsToggle,
} from "@/components/tv";
import {
  STILL_WATCHING_PRESET_ORDER,
  type StillWatchingPreset,
} from "@/constants/StillWatching";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { stillWatchingPresetLabel } from "@/features/settings/stillWatchingPresetLabel";
import { TVAutoQualitySettings } from "@/features/settings/TVAutoQualitySettings";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import {
  isNativeChromeActive,
  isNativePlayerSupportedTV,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { bitrateLabel } from "@/utils/bitrate";
import { scaleSize } from "@/utils/scaleSize";
import { coerceStillWatchingPreset } from "@/utils/stillWatching";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

interface TVPlaybackSettingsProps {
  isAndroidTv: boolean;
  /** The selected engine, not the effective renderer. */
  currentVideoPlayer: VideoPlayer;
  isMpv: boolean;
}

export function TVPlaybackSettings({
  isAndroidTv,
  currentVideoPlayer,
  isMpv,
}: TVPlaybackSettingsProps) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { showOptions } = useTVOptionModal();
  const typography = useScaledTVTypography();

  const playerNoteStyle = {
    color: "#9CA3AF",
    fontSize: typography.callout - 2,
    marginTop: scaleSize(4),
    marginBottom: scaleSize(12),
    marginLeft: scaleSize(8),
    marginRight: scaleSize(8),
  } as const;

  const videoPlayerOptions = useMemo(
    () =>
      choices(currentVideoPlayer, [
        {
          label: t("home.settings.video_player.exoplayer"),
          value: VideoPlayer.ExoPlayer,
        },
        { label: t("home.settings.video_player.mpv"), value: VideoPlayer.MPV },
      ]),
    [t, currentVideoPlayer],
  );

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
      <TVSectionHeader title={t("home.settings.video_player.title")} />

      {isAndroidTv && (
        <>
          <TVSettingsSelect
            disabledByAdmin={pluginSettings?.videoPlayer?.locked}
            label={t("home.settings.video_player.title")}
            options={videoPlayerOptions}
            fallback='MPV'
            onSelect={(value) => updateSettings({ videoPlayer: value })}
          />
          {!isMpv && (
            <Text style={playerNoteStyle}>
              {t("home.settings.video_player.exoplayer_note")}
            </Text>
          )}
          {isMpv && (
            <Text style={playerNoteStyle}>
              {t("home.settings.video_player.mpv_note")}
            </Text>
          )}
        </>
      )}

      {isNativePlayerSupportedTV && (
        <>
          <TVSettingsToggle
            disabledByAdmin={pluginSettings?.nativeVideoPlayerTV?.locked}
            label={t("home.settings.video_player.native_tv")}
            value={settings.nativeVideoPlayerTV}
            onToggle={(value) => updateSettings({ nativeVideoPlayerTV: value })}
          />
          <Text style={playerNoteStyle}>
            {t("home.settings.video_player.native_tv_note")}
          </Text>
        </>
      )}

      {isAndroidTv && (
        <>
          <TVSettingsToggle
            disabledByAdmin={pluginSettings?.nativeVideoPlayerAndroidTV?.locked}
            label={t("home.settings.video_player.native_tv")}
            value={settings.nativeVideoPlayerAndroidTV === true}
            onToggle={(value) =>
              updateSettings({ nativeVideoPlayerAndroidTV: value })
            }
          />
          <Text style={playerNoteStyle}>
            {t("home.settings.video_player.native_android_tv_note")}
          </Text>
        </>
      )}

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

      <TVAutoQualitySettings />

      {/* The JS route reads no contentFrameRate. Off by default: the mode switch
          flashes black on most panels. */}
      {isAndroidTv && isNativeChromeActive(settings) && (
        <>
          <TVSettingsToggle
            disabledByAdmin={pluginSettings?.matchRefreshRate?.locked}
            label={t("home.settings.video_player.match_refresh_rate")}
            value={settings.matchRefreshRate === true}
            onToggle={(value) => updateSettings({ matchRefreshRate: value })}
          />
          <Text style={playerNoteStyle}>
            {t("home.settings.video_player.match_refresh_rate_note")}
          </Text>
        </>
      )}

      <TVSettingsToggle
        disabledByAdmin={pluginSettings?.showResumeDialog?.locked}
        label={t("home.settings.other.resume_dialog")}
        value={settings.showResumeDialog}
        onToggle={(value) => updateSettings({ showResumeDialog: value })}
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
