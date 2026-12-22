import { Ionicons } from "@expo/vector-icons";
import type React from "react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Input } from "@/components/common/Input";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { Text } from "@/components/common/Text";
import { Stepper } from "@/components/inputs/Stepper";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { SubtitlePreview } from "@/features/settings/SubtitlePreview";
import {
  AudioTranscodeMode,
  defaultValues,
  useSettings,
} from "@/utils/atoms/settings";
import { useMedia } from "./MediaContext";

type AlignX = "left" | "center" | "right";
type AlignY = "top" | "center" | "bottom";

const AUDIO_TRANSCODE_MODES = [
  AudioTranscodeMode.Auto,
  AudioTranscodeMode.ForceStereo,
  AudioTranscodeMode.Allow51,
  AudioTranscodeMode.AllowAll,
] as const;

/** What SubtitleToggles leaves out: how tracks are kept, placement and OpenSubtitles. */
export const AdvancedSubtitleSettings: React.FC = () => {
  const { settings, updateSettings } = useMedia();
  const { pluginSettings } = useSettings();
  const { t } = useTranslation();

  const [openSubtitlesApiKey, setOpenSubtitlesApiKey] = useState(
    settings?.openSubtitlesApiKey || "",
  );

  const audioTranscodeModeLabels = useMemo(
    (): Record<AudioTranscodeMode, string> => ({
      [AudioTranscodeMode.Auto]: t("home.settings.audio.transcode_mode.auto"),
      [AudioTranscodeMode.ForceStereo]: t(
        "home.settings.audio.transcode_mode.stereo",
      ),
      [AudioTranscodeMode.Allow51]: t("home.settings.audio.transcode_mode.5_1"),
      [AudioTranscodeMode.AllowAll]: t(
        "home.settings.audio.transcode_mode.passthrough",
      ),
    }),
    [t],
  );

  const isAudioTranscodeModeLocked =
    pluginSettings?.audioTranscodeMode?.locked === true;
  const audioTranscodeModeOptions = useMemo(
    () => [
      {
        options: AUDIO_TRANSCODE_MODES.map((mode) => ({
          type: "radio" as const,
          label: audioTranscodeModeLabels[mode],
          value: mode,
          disabled: isAudioTranscodeModeLocked,
          selected:
            settings?.audioTranscodeMode === mode ||
            (mode === AudioTranscodeMode.Auto && !settings?.audioTranscodeMode),
          onPress: () => updateSettings({ audioTranscodeMode: mode }),
        })),
      },
    ],
    [
      audioTranscodeModeLabels,
      isAudioTranscodeModeLocked,
      settings?.audioTranscodeMode,
      updateSettings,
    ],
  );

  const alignXOptionGroups = useMemo(() => {
    const isLocked = pluginSettings?.subtitleAlignX?.locked === true;
    const options = (["left", "center", "right"] as AlignX[]).map((align) => ({
      type: "radio" as const,
      label: t(`home.settings.subtitles.align.${align}`),
      value: align,
      selected: align === (settings?.subtitleAlignX ?? "center"),
      disabled: isLocked,
      onPress: () => updateSettings({ subtitleAlignX: align }),
    }));
    return [{ options }];
  }, [
    pluginSettings?.subtitleAlignX?.locked,
    settings?.subtitleAlignX,
    t,
    updateSettings,
  ]);

  const alignYOptionGroups = useMemo(() => {
    const isLocked = pluginSettings?.subtitleAlignY?.locked === true;
    const options = (["top", "center", "bottom"] as AlignY[]).map((align) => ({
      type: "radio" as const,
      label: t(`home.settings.subtitles.align.${align}`),
      value: align,
      selected: align === (settings?.subtitleAlignY ?? "bottom"),
      disabled: isLocked,
      onPress: () => updateSettings({ subtitleAlignY: align }),
    }));
    return [{ options }];
  }, [
    pluginSettings?.subtitleAlignY?.locked,
    settings?.subtitleAlignY,
    t,
    updateSettings,
  ]);

  if (!settings) return null;

  return (
    <View>
      <ListGroup className='mb-4' title={t("home.settings.audio.audio_title")}>
        <ListItem
          title={t("home.settings.audio.play_default_audio_track")}
          disabled={pluginSettings?.playDefaultAudioTrack?.locked}
        >
          <SettingSwitch
            value={settings.playDefaultAudioTrack}
            disabled={pluginSettings?.playDefaultAudioTrack?.locked}
            onValueChange={(value) =>
              updateSettings({ playDefaultAudioTrack: value })
            }
          />
        </ListItem>

        <ListItem
          title={t("home.settings.audio.set_audio_track")}
          disabled={pluginSettings?.rememberAudioSelections?.locked}
        >
          <SettingSwitch
            value={settings.rememberAudioSelections}
            disabled={pluginSettings?.rememberAudioSelections?.locked}
            onValueChange={(value) =>
              updateSettings({ rememberAudioSelections: value })
            }
          />
        </ListItem>

        <ListItem
          title={t("home.settings.audio.transcode_mode.title")}
          subtitle={t("home.settings.audio.transcode_mode.description")}
          disabled={isAudioTranscodeModeLocked}
        >
          <PlatformDropdown
            groups={audioTranscodeModeOptions}
            disabled={isAudioTranscodeModeLocked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {
                    audioTranscodeModeLabels[
                      settings?.audioTranscodeMode || AudioTranscodeMode.Auto
                    ]
                  }
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.audio.transcode_mode.title")}
          />
        </ListItem>
      </ListGroup>

      <ListGroup
        className='mb-4'
        title={t("home.settings.subtitles.subtitle_title")}
      >
        <ListItem
          title={t("home.settings.subtitles.set_subtitle_track")}
          disabled={pluginSettings?.rememberSubtitleSelections?.locked}
        >
          <SettingSwitch
            value={settings.rememberSubtitleSelections}
            disabled={pluginSettings?.rememberSubtitleSelections?.locked}
            onValueChange={(value) =>
              updateSettings({ rememberSubtitleSelections: value })
            }
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitles_on_mute")}
          subtitle={t("home.settings.subtitles.subtitles_on_mute_hint")}
          disabled={pluginSettings?.subtitlesOnMute?.locked}
        >
          <SettingSwitch
            value={settings.subtitlesOnMute}
            disabled={pluginSettings?.subtitlesOnMute?.locked}
            onValueChange={(value) =>
              updateSettings({ subtitlesOnMute: value })
            }
          />
        </ListItem>

        {settings.subtitlesOnMute && (
          <ListItem
            title={t("home.settings.subtitles.subtitles_on_mute_allow_restart")}
            subtitle={t(
              "home.settings.subtitles.subtitles_on_mute_allow_restart_hint",
            )}
            disabled={pluginSettings?.subtitlesOnMuteAllowRestart?.locked}
          >
            <SettingSwitch
              value={settings.subtitlesOnMuteAllowRestart}
              disabled={pluginSettings?.subtitlesOnMuteAllowRestart?.locked}
              onValueChange={(value) =>
                updateSettings({ subtitlesOnMuteAllowRestart: value })
              }
            />
          </ListItem>
        )}
      </ListGroup>

      <ListGroup
        className='mb-4'
        title={t("home.settings.subtitles.subtitle_appearance_title")}
      >
        <SubtitlePreview />

        <ListItem
          title={t("home.settings.subtitles.subtitle_exact_size")}
          disabled={pluginSettings?.subtitleSize?.locked}
        >
          <Stepper
            value={settings.subtitleSize ?? 1.0}
            disabled={pluginSettings?.subtitleSize?.locked}
            step={0.1}
            min={0.1}
            max={3.0}
            onUpdate={(value) =>
              updateSettings({ subtitleSize: Math.round(value * 10) / 10 })
            }
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_margin_y")}
          disabled={pluginSettings?.subtitleMarginY?.locked}
        >
          <Stepper
            value={
              settings.subtitleMarginY ?? defaultValues.subtitleMarginY ?? 0
            }
            disabled={pluginSettings?.subtitleMarginY?.locked}
            step={5}
            min={-100}
            max={100}
            onUpdate={(value) => {
              if (!pluginSettings?.subtitleMarginY?.locked) {
                updateSettings({ subtitleMarginY: value });
              }
            }}
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_align_x")}
          disabled={pluginSettings?.subtitleAlignX?.locked}
        >
          <PlatformDropdown
            groups={alignXOptionGroups}
            disabled={pluginSettings?.subtitleAlignX?.locked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {t(
                    `home.settings.subtitles.align.${settings?.subtitleAlignX ?? "center"}`,
                  )}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.subtitle_align_x")}
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_align_y")}
          disabled={pluginSettings?.subtitleAlignY?.locked}
        >
          <PlatformDropdown
            groups={alignYOptionGroups}
            disabled={pluginSettings?.subtitleAlignY?.locked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {t(
                    `home.settings.subtitles.align.${settings?.subtitleAlignY ?? "bottom"}`,
                  )}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.subtitle_align_y")}
          />
        </ListItem>

        {settings.subtitleBackground && (
          <ListItem
            title={t("home.settings.subtitles.subtitle_background_opacity")}
            disabled={pluginSettings?.subtitleBackgroundOpacity?.locked}
          >
            <Stepper
              value={settings.subtitleBackgroundOpacity ?? 60}
              disabled={pluginSettings?.subtitleBackgroundOpacity?.locked}
              step={5}
              min={0}
              max={100}
              appendValue='%'
              onUpdate={(value) =>
                updateSettings({ subtitleBackgroundOpacity: value })
              }
            />
          </ListItem>
        )}

        {settings.subtitleBackground && (
          <ListItem
            title={t("home.settings.subtitles.subtitle_background_padding")}
            disabled={pluginSettings?.subtitleBackgroundPadding?.locked}
          >
            <Stepper
              value={settings.subtitleBackgroundPadding ?? 8}
              disabled={pluginSettings?.subtitleBackgroundPadding?.locked}
              step={1}
              min={0}
              max={30}
              onUpdate={(value) =>
                updateSettings({ subtitleBackgroundPadding: value })
              }
            />
          </ListItem>
        )}
      </ListGroup>

      <ListGroup
        title={t("home.settings.subtitles.opensubtitles_title")}
        description={
          <Text className='text-[#8E8D91] text-xs'>
            {t("home.settings.subtitles.opensubtitles_hint")}
          </Text>
        }
      >
        <View className='p-4'>
          <Text className='text-xs text-gray-400 mb-2'>
            {t("home.settings.subtitles.opensubtitles_api_key")}
          </Text>
          <Input
            className='border border-neutral-800'
            placeholder={t(
              "home.settings.subtitles.opensubtitles_api_key_placeholder",
            )}
            value={openSubtitlesApiKey}
            onChangeText={setOpenSubtitlesApiKey}
            onBlur={() => {
              updateSettings({ openSubtitlesApiKey });
            }}
            autoCapitalize='none'
            autoCorrect={false}
            secureTextEntry
          />
          <Text className='text-xs text-gray-500 mt-2'>
            {t("home.settings.subtitles.opensubtitles_get_key")}
          </Text>
        </View>
      </ListGroup>
    </View>
  );
};
