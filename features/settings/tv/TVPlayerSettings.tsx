import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  TVSectionHeader,
  TVSettingsNote,
  TVSettingsToggle,
} from "@/components/tv";
import { TVAutoQualitySettings } from "@/features/settings/TVAutoQualitySettings";
import {
  AudioTranscodeMode,
  isNativeChromeActive,
  isNativePlayerSupportedTV,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { canMatchDisplayRefreshRate } from "@/utils/displayRefreshRate";
import { choices, TVSettingsSelect } from "./TVSettingsSelect";

interface TVPlayerSettingsProps {
  isAndroidTv: boolean;
  /** The selected engine, not the effective renderer. */
  currentVideoPlayer: VideoPlayer;
  isMpv: boolean;
}

/** Which player shows the video, and how it is fed. */
export function TVPlayerSettings({
  isAndroidTv,
  currentVideoPlayer,
  isMpv,
}: TVPlayerSettingsProps) {
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();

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

  return (
    <>
      {isAndroidTv && (
        <>
          <TVSettingsSelect
            disabledByAdmin={pluginSettings?.videoPlayer?.locked}
            label={t("home.settings.video_player.title")}
            options={videoPlayerOptions}
            fallback='ExoPlayer'
            onSelect={(value) => updateSettings({ videoPlayer: value })}
          />
          {!isMpv && (
            <TVSettingsNote>
              {t("home.settings.video_player.exoplayer_note")}
            </TVSettingsNote>
          )}
          {isMpv && (
            <TVSettingsNote>
              {t("home.settings.video_player.mpv_note")}
            </TVSettingsNote>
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
          <TVSettingsNote>
            {t("home.settings.video_player.native_tv_note")}
          </TVSettingsNote>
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
          <TVSettingsNote>
            {t("home.settings.video_player.native_android_tv_note")}
          </TVSettingsNote>
        </>
      )}

      {(isAndroidTv && isNativeChromeActive(settings)) ||
      canMatchDisplayRefreshRate() ? (
        <>
          <TVSettingsToggle
            disabledByAdmin={pluginSettings?.matchRefreshRate?.locked}
            label={t("home.settings.video_player.match_refresh_rate")}
            value={settings.matchRefreshRate === true}
            onToggle={(value) => updateSettings({ matchRefreshRate: value })}
          />
          <TVSettingsNote>
            {t("home.settings.video_player.match_refresh_rate_note")}
          </TVSettingsNote>
        </>
      ) : null}

      <TVSettingsSelect
        label={t("home.settings.audio.transcode_mode.title")}
        options={audioTranscodeModeOptions}
        fallback={t("home.settings.audio.transcode_mode.auto")}
        disabledByAdmin={pluginSettings?.audioTranscodeMode?.locked}
        onSelect={(value) => updateSettings({ audioTranscodeMode: value })}
      />

      <TVSettingsToggle
        disabledByAdmin={pluginSettings?.confirmBeforeStoppingPlayback?.locked}
        label={t("home.settings.other.confirm_before_stopping_playback")}
        value={settings.confirmBeforeStoppingPlayback}
        onToggle={(value) =>
          updateSettings({ confirmBeforeStoppingPlayback: value })
        }
      />

      <TVSettingsToggle
        disabledByAdmin={pluginSettings?.showTechnicalDetails?.locked}
        label={t("home.settings.advanced.technical_details")}
        value={settings.showTechnicalDetails}
        onToggle={(value) => updateSettings({ showTechnicalDetails: value })}
      />
      <TVSettingsNote>
        {t("home.settings.advanced.technical_details_hint")}
      </TVSettingsNote>

      <TVSectionHeader title={t("home.settings.quality.auto_title")} />
      <TVAutoQualitySettings />
    </>
  );
}
