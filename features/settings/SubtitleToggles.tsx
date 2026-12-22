import { Ionicons } from "@expo/vector-icons";
import {
  type CultureDto,
  SubtitlePlaybackMode,
} from "@jellyfin/sdk/lib/generated-client";
import React, { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, TouchableOpacity, View, type ViewProps } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { SUBTITLE_SIZE_PRESETS } from "@/constants/Playback";
import { SubtitlePreview } from "@/features/settings/SubtitlePreview";
import { useSettings } from "@/utils/atoms/settings";
import { ORIGINAL_LANGUAGE } from "@/utils/jellyfin/serverVersion";
import { Text } from "../../components/common/Text";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";
import { PlatformDropdown } from "../../components/PlatformDropdown";
import { useMedia } from "./MediaContext";

interface Props extends ViewProps {}

export const SubtitleToggles: React.FC<Props> = React.memo(({ ...props }) => {
  const isTv = Platform.isTV;

  const media = useMedia();
  const { pluginSettings } = useSettings();
  const { settings, updateSettings } = media;
  const cultures = media.cultures;
  const { supportsOriginalAudioLanguage, isReady } = media;
  const { t } = useTranslation();

  const subtitleModes = [
    SubtitlePlaybackMode.Default,
    SubtitlePlaybackMode.Smart,
    SubtitlePlaybackMode.OnlyForced,
    SubtitlePlaybackMode.Always,
    SubtitlePlaybackMode.None,
  ];

  const subtitleModeKeys: Record<string, string> = {
    [SubtitlePlaybackMode.Default]: "home.settings.subtitles.modes.Default",
    [SubtitlePlaybackMode.Smart]: "home.settings.subtitles.modes.Smart",
    [SubtitlePlaybackMode.OnlyForced]:
      "home.settings.subtitles.modes.OnlyForced",
    [SubtitlePlaybackMode.Always]: "home.settings.subtitles.modes.Always",
    [SubtitlePlaybackMode.None]: "home.settings.subtitles.modes.None",
  };

  const buildLanguageOptions = (
    noneLabel: string,
    selectedCulture: CultureDto | null | undefined,
    locked: boolean,
    labelFor: (culture: CultureDto) => string,
    select: (culture: CultureDto | null) => void,
    extra: CultureDto[] = [],
  ) => {
    const selectedLanguage = selectedCulture?.ThreeLetterISOLanguageName;
    return [
      {
        options: [
          {
            type: "radio" as const,
            label: noneLabel,
            value: "none",
            selected: !selectedCulture,
            disabled: locked,
            onPress: () => select(null),
          },
          ...[...extra, ...(cultures ?? [])].map((culture) => ({
            type: "radio" as const,
            label: labelFor(culture),
            value:
              culture.ThreeLetterISOLanguageName ||
              culture.DisplayName ||
              "unknown",
            selected:
              selectedLanguage !== undefined &&
              culture.ThreeLetterISOLanguageName === selectedLanguage,
            disabled: locked,
            onPress: () => select(culture),
          })),
        ],
      },
    ];
  };

  const unknownLanguage = t("home.settings.subtitles.unknown_language");
  const audioLanguageOptionGroups = buildLanguageOptions(
    t("home.settings.audio.none"),
    settings?.defaultAudioLanguage,
    pluginSettings?.defaultAudioLanguage?.locked === true,
    (culture) =>
      culture.DisplayName ||
      culture.ThreeLetterISOLanguageName ||
      unknownLanguage,
    (culture) => updateSettings({ defaultAudioLanguage: culture }),
    supportsOriginalAudioLanguage
      ? [
          {
            DisplayName: t("home.settings.audio.original_language"),
            ThreeLetterISOLanguageName: ORIGINAL_LANGUAGE,
          },
        ]
      : [],
  );
  const subtitleLanguageOptionGroups = buildLanguageOptions(
    t("home.settings.subtitles.none"),
    settings?.defaultSubtitleLanguage,
    pluginSettings?.defaultSubtitleLanguage?.locked === true,
    (culture) => culture.DisplayName || unknownLanguage,
    (culture) => updateSettings({ defaultSubtitleLanguage: culture }),
  );

  const isSubtitleModeLocked = pluginSettings?.subtitleMode?.locked === true;
  const subtitleModeOptionGroups = useMemo(() => {
    const options = subtitleModes.map((mode) => ({
      type: "radio" as const,
      label: t(subtitleModeKeys[mode]) || String(mode),
      value: String(mode),
      selected: mode === settings?.subtitleMode,
      disabled: isSubtitleModeLocked,
      onPress: () => updateSettings({ subtitleMode: mode }),
    }));

    return [{ options }];
  }, [isSubtitleModeLocked, settings?.subtitleMode, t, updateSettings]);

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

  const sizeLabel = useCallback(
    (size: number) => {
      const preset = SUBTITLE_SIZE_PRESETS.find((entry) => entry.size === size);
      return preset
        ? t(preset.labelKey)
        : t("home.settings.subtitles.sizes.custom", { size });
    },
    [t],
  );
  const sizeOptionGroups = useMemo(() => {
    const current = settings?.subtitleSize ?? 1;
    const presets: number[] = SUBTITLE_SIZE_PRESETS.map(({ size }) => size);
    // A size set in the player or under Advanced stays, under its own name.
    const sizes = presets.includes(current) ? presets : [...presets, current];
    return [
      {
        options: sizes.map((size) => ({
          type: "radio" as const,
          label: sizeLabel(size),
          value: String(size),
          selected: size === current,
          disabled: pluginSettings?.subtitleSize?.locked === true,
          onPress: () => updateSettings({ subtitleSize: size }),
        })),
      },
    ];
  }, [
    settings?.subtitleSize,
    sizeLabel,
    pluginSettings?.subtitleSize?.locked,
    updateSettings,
  ]);

  const subtitleColors = useMemo(
    () => [
      { name: t("home.settings.subtitles.colors.white"), hex: "#FFFFFF" },
      { name: t("home.settings.subtitles.colors.yellow"), hex: "#FFFF00" },
      { name: t("home.settings.subtitles.colors.cyan"), hex: "#00FFFF" },
      { name: t("home.settings.subtitles.colors.green"), hex: "#00FF00" },
      { name: t("home.settings.subtitles.colors.magenta"), hex: "#FF00FF" },
      { name: t("home.settings.subtitles.colors.red"), hex: "#FF0000" },
    ],
    [t],
  );

  if (isTv) return null;
  if (!settings) return null;

  return (
    <View {...props}>
      <ListGroup
        className='mb-4'
        title={t("home.settings.subtitles.language_behavior_title")}
        description={
          <Text className='text-[#8E8D91] text-xs'>
            {t("home.settings.subtitles.language_behavior_hint")}
          </Text>
        }
      >
        <Text className='px-4 pt-3 pb-1 text-[#8E8D91] text-xs uppercase'>
          {t("home.settings.audio.audio_title")}
        </Text>

        <ListItem
          title={t("home.settings.audio.audio_language")}
          disabled={pluginSettings?.defaultAudioLanguage?.locked || !isReady}
        >
          <PlatformDropdown
            groups={audioLanguageOptionGroups}
            disabled={pluginSettings?.defaultAudioLanguage?.locked || !isReady}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {settings?.defaultAudioLanguage
                    ?.ThreeLetterISOLanguageName === ORIGINAL_LANGUAGE
                    ? t("home.settings.audio.original_language")
                    : settings?.defaultAudioLanguage?.DisplayName ||
                      t("home.settings.audio.none")}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.audio.language")}
          />
        </ListItem>

        <Text className='px-4 pt-3 pb-1 text-[#8E8D91] text-xs uppercase'>
          {t("home.settings.subtitles.subtitle_title")}
        </Text>

        <ListItem
          title={t("home.settings.subtitles.subtitle_language")}
          disabled={pluginSettings?.defaultSubtitleLanguage?.locked}
        >
          <PlatformDropdown
            groups={subtitleLanguageOptionGroups}
            disabled={pluginSettings?.defaultSubtitleLanguage?.locked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {settings?.defaultSubtitleLanguage?.DisplayName ||
                    t("home.settings.subtitles.none")}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.language")}
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_mode")}
          disabled={pluginSettings?.subtitleMode?.locked}
        >
          <PlatformDropdown
            groups={subtitleModeOptionGroups}
            disabled={isSubtitleModeLocked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {t(
                    subtitleModeKeys[settings?.subtitleMode] ??
                      "home.settings.subtitles.modes.Default",
                  )}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.subtitle_mode")}
          />
        </ListItem>
      </ListGroup>

      <ListGroup
        className='mb-4'
        title={t("home.settings.subtitles.subtitle_appearance_title")}
      >
        <SubtitlePreview />

        <ListItem
          title={t("home.settings.subtitles.subtitle_font")}
          disabled={pluginSettings?.subtitleFont?.locked}
        >
          <PlatformDropdown
            groups={fontOptionGroups}
            disabled={pluginSettings?.subtitleFont?.locked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {fontOptions.find((f) => f.value === settings?.subtitleFont)
                    ?.label ?? t("home.settings.subtitles.fonts.system")}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.subtitle_font")}
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_color")}
          disabled={pluginSettings?.subtitleColor?.locked}
        >
          <View className='flex flex-row items-center space-x-2'>
            {subtitleColors.map((color) => (
              <TouchableOpacity
                key={color.hex}
                disabled={pluginSettings?.subtitleColor?.locked}
                accessibilityRole='button'
                accessibilityLabel={t(
                  "home.settings.subtitles.color_accessibility_label",
                  { color: color.name },
                )}
                accessibilityState={{
                  disabled: !!pluginSettings?.subtitleColor?.locked,
                  selected: settings.subtitleColor === color.hex,
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                onPress={() => {
                  if (!pluginSettings?.subtitleColor?.locked) {
                    updateSettings({ subtitleColor: color.hex });
                  }
                }}
                className='w-6 h-6 rounded-full border-2'
                style={{
                  backgroundColor: color.hex,
                  borderColor:
                    settings.subtitleColor === color.hex
                      ? "white"
                      : "transparent",
                }}
              />
            ))}
          </View>
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_size")}
          disabled={pluginSettings?.subtitleSize?.locked}
        >
          <PlatformDropdown
            groups={sizeOptionGroups}
            disabled={pluginSettings?.subtitleSize?.locked}
            trigger={
              <View className='flex flex-row items-center justify-between py-1.5 pl-3'>
                <Text className='mr-1 text-[#8E8D91]'>
                  {sizeLabel(settings.subtitleSize ?? 1)}
                </Text>
                <Ionicons
                  name='chevron-expand-sharp'
                  size={18}
                  color='#5A5960'
                />
              </View>
            }
            title={t("home.settings.subtitles.subtitle_size")}
          />
        </ListItem>

        <ListItem
          title={t("home.settings.subtitles.subtitle_background")}
          subtitle={t("home.settings.subtitles.subtitle_background_hint")}
          disabled={pluginSettings?.subtitleBackground?.locked}
        >
          <SettingSwitch
            value={settings.subtitleBackground}
            disabled={pluginSettings?.subtitleBackground?.locked}
            onValueChange={(value) =>
              updateSettings({ subtitleBackground: value })
            }
          />
        </ListItem>
      </ListGroup>
    </View>
  );
});

SubtitleToggles.displayName = "SubtitleToggles";
