import type React from "react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { Stepper } from "@/components/inputs/Stepper";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { TextField } from "@/design/components/TextField";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { SettingValue } from "@/features/settings/SettingValue";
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

  const fontOptions = useMemo(
    () => [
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
    ],
    [t],
  );

  const fontOptionGroups = useMemo(() => {
    const isLocked = pluginSettings?.subtitleFont?.locked === true;
    const options = fontOptions.map((font) => ({
      type: "radio" as const,
      label: font.label,
      value: font.value,
      selected: font.value === settings?.subtitleFont,
      disabled: isLocked,
      onPress: () => updateSettings({ subtitleFont: font.value }),
    }));

    return [{ options }];
  }, [
    fontOptions,
    settings?.subtitleFont,
    pluginSettings?.subtitleFont?.locked,
    updateSettings,
  ]);

  if (!settings) return null;

  return (
    <View style={styles.groups}>
      <ListGroup title={t("home.settings.audio.audio_title")}>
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
              <SettingValue
                label={
                  audioTranscodeModeLabels[
                    settings?.audioTranscodeMode || AudioTranscodeMode.Auto
                  ]
                }
              />
            }
            title={t("home.settings.audio.transcode_mode.title")}
          />
        </ListItem>
      </ListGroup>

      <ListGroup title={t("home.settings.subtitles.subtitle_title")}>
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

      <ListGroup title={t("home.settings.subtitles.subtitle_appearance_title")}>
        <SubtitlePreview />

        <ListItem
          title={t("home.settings.subtitles.subtitle_font")}
          disabled={pluginSettings?.subtitleFont?.locked}
        >
          <PlatformDropdown
            groups={fontOptionGroups}
            disabled={pluginSettings?.subtitleFont?.locked}
            trigger={
              <SettingValue
                label={
                  fontOptions.find((f) => f.value === settings?.subtitleFont)
                    ?.label ?? t("home.settings.subtitles.fonts.system")
                }
              />
            }
            title={t("home.settings.subtitles.subtitle_font")}
          />
        </ListItem>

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
              <SettingValue
                label={t(
                  `home.settings.subtitles.align.${settings?.subtitleAlignX ?? "center"}`,
                )}
              />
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
              <SettingValue
                label={t(
                  `home.settings.subtitles.align.${settings?.subtitleAlignY ?? "bottom"}`,
                )}
              />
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

      <View>
        <TideText
          variant='secondary'
          color='text2'
          style={styles.fieldTitle}
          accessibilityRole='header'
        >
          {t("home.settings.subtitles.opensubtitles_title")}
        </TideText>
        <TextField
          label={t("home.settings.subtitles.opensubtitles_api_key")}
          password
          value={openSubtitlesApiKey}
          onChangeText={setOpenSubtitlesApiKey}
          onBlur={() => {
            updateSettings({ openSubtitlesApiKey });
          }}
          // A key, not a login: password managers should leave it alone.
          textContentType='none'
          autoComplete='off'
        />
        <TideText variant='caption' color='text3' style={styles.fieldHint}>
          {t("home.settings.subtitles.opensubtitles_hint")}
        </TideText>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  groups: { gap: layout.sectionGapAbove },
  fieldTitle: {
    marginLeft: 4,
    marginBottom: layout.sectionGapBelow,
    fontWeight: "500",
  },
  fieldHint: { marginTop: 8, marginHorizontal: 4 },
});
