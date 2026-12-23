import { Ionicons } from "@expo/vector-icons";
import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Platform,
  TouchableOpacity,
  View,
} from "react-native";
import {
  MEDIA_OPTIONS_BUTTON_FILL_OPACITY,
  MEDIA_OPTIONS_BUTTON_SIZE,
} from "@/constants/Values";
import { tide } from "@/design/colors";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { buildAudioMenu, buildSubtitleMenu } from "@/features/player/trackMenu";
import type { ThemeColors } from "@/hooks/useImageColorsReturn";
import { useSettings } from "@/utils/atoms/settings";
import { withAlpha } from "@/utils/color";
import { simpleTrackLabels } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import { bitrateOptions } from "./BitrateSelector";
import type { SelectedOptions } from "./ItemContent";
import { type OptionGroup, PlatformDropdown } from "./PlatformDropdown";

// ExpoUI doesn't exist in tvOS builds: load it lazily, off TV.
const { Image, ProgressView } = Platform.isTV
  ? ({} as typeof import("@expo/ui/swift-ui"))
  : require("@expo/ui/swift-ui");
const { accessibilityLabel, background, frame, shapes } = Platform.isTV
  ? ({} as typeof import("@expo/ui/swift-ui/modifiers"))
  : require("@expo/ui/swift-ui/modifiers");

interface Props extends React.ComponentProps<typeof TouchableOpacity> {
  item?: BaseItemDto | null;
  selectedOptions: SelectedOptions;
  setSelectedOptions: React.Dispatch<
    React.SetStateAction<SelectedOptions | undefined>
  >;
  colors?: ThemeColors;
}

// A hook so the detail template's More menu offers the same choices as the button.
export const useMediaOptionGroups = ({
  item,
  selectedOptions,
  setSelectedOptions,
}: Pick<
  Props,
  "item" | "selectedOptions" | "setSelectedOptions"
>): OptionGroup[] => {
  const { t } = useTranslation();
  const { settings } = useSettings();

  useEffect(() => {
    const firstMediaSource = item?.MediaSources?.[0];
    if (!firstMediaSource) return;
    setSelectedOptions((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        mediaSource: firstMediaSource,
      };
    });
  }, [item, setSelectedOptions]);

  const getMediaSourceDisplayName = useCallback((source: MediaSourceInfo) => {
    const videoStream = source.MediaStreams?.find((x) => x.Type === "Video");
    if (source.Name) return source.Name;
    if (videoStream?.DisplayTitle) return videoStream.DisplayTitle;
    return `Source ${source.Id}`;
  }, []);

  // Codec and channels stay in File details.
  const trackLabel = useMemo(() => {
    const streams = selectedOptions.mediaSource?.MediaStreams ?? [];
    const labels = new Map(
      (["Audio", "Subtitle"] as const).flatMap((type) => [
        ...simpleTrackLabels(streams.filter((s) => s.Type === type)),
      ]),
    );
    return (s: MediaStream) =>
      labels.get(s.Index ?? -1) ?? `${t("common.track")} ${s.Index}`;
  }, [selectedOptions.mediaSource, t]);

  const audioRows = useMemo(
    () =>
      buildAudioMenu(selectedOptions.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions.audioIndex,
        isTranscoding: Boolean(selectedOptions.mediaSource?.TranscodingUrl),
        formatLabel: trackLabel,
        originalLabel: t("common.original_audio"),
      }),
    [selectedOptions.mediaSource, selectedOptions.audioIndex, trackLabel, t],
  );

  const subtitleRows = useMemo(
    () =>
      buildSubtitleMenu(selectedOptions.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions.subtitleIndex ?? SUBTITLES_OFF,
        offLabel: t("common.none"),
        isTranscoding: Boolean(selectedOptions.mediaSource?.TranscodingUrl),
        formatLabel: trackLabel,
      }),
    [selectedOptions.mediaSource, selectedOptions.subtitleIndex, trackLabel, t],
  );

  const optionGroups: OptionGroup[] = useMemo(() => {
    const groups: OptionGroup[] = [];

    // The player has it too, and Settings the one every video starts with.
    if (settings.showTechnicalDetails) {
      groups.push({
        title: t("item_card.quality"),
        options: bitrateOptions(t, selectedOptions.bitrate).map(
          ({ label, value: bitrate, selected }) => ({
            type: "radio" as const,
            label,
            value: bitrate,
            selected,
            onPress: () =>
              setSelectedOptions((prev) => prev && { ...prev, bitrate }),
          }),
        ),
      });
    }

    if (item?.MediaSources && item.MediaSources.length > 1) {
      groups.push({
        title: t("item_card.video"),
        options: item.MediaSources.map((source) => ({
          type: "radio" as const,
          label: getMediaSourceDisplayName(source),
          value: source,
          selected: source.Id === selectedOptions.mediaSource?.Id,
          onPress: () =>
            setSelectedOptions(
              (prev) =>
                prev && { ...prev, mediaSource: source, picked: undefined },
            ),
        })),
      });
    }

    // As deliberate as a pick in the player, so it feeds the per-series memory too; otherwise the
    // next episode comes back on the server's default track.
    if (audioRows.length > 0) {
      groups.push({
        title: t("item_card.audio"),
        options: audioRows.map((row) => ({
          type: "radio" as const,
          label: row.label,
          value: row.index,
          selected: row.selected,
          onPress: () => {
            setSelectedOptions(
              (prev) =>
                prev && {
                  ...prev,
                  audioIndex: row.index,
                  picked: { ...prev.picked, audio: true },
                },
            );
            rememberSeriesTrackFromRow({
              item,
              kind: "audio",
              row,
              settings,
            });
          },
        })),
      });
    }

    if (subtitleRows.some((r) => r.kind === "server")) {
      const [noneOption, ...subtitleOptions] = subtitleRows.map((row) => ({
        type: "radio" as const,
        label: row.label,
        value: row.index,
        selected: row.selected,
        onPress: () => {
          setSelectedOptions(
            (prev) =>
              prev && {
                ...prev,
                subtitleIndex: row.index,
                picked: { ...prev.picked, subtitle: true },
              },
          );
          rememberSeriesTrackFromRow({
            item,
            kind: "subtitle",
            row,
            settings,
          });
        },
      }));

      groups.push({
        title: t("item_card.subtitles.label"),
        options: [noneOption, ...subtitleOptions],
      });
    }

    return groups;
  }, [
    item,
    selectedOptions,
    audioRows,
    subtitleRows,
    getMediaSourceDisplayName,
    t,
    setSelectedOptions,
    settings,
  ]);

  return optionGroups;
};

export const MediaSourceButton: React.FC<Props> = ({
  item,
  selectedOptions,
  setSelectedOptions,
  colors,
}: Props) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  const effectiveColors = colors || {
    primary: tide.accent,
    text: tide.onAccent,
  };

  const optionGroups = useMediaOptionGroups({
    item,
    selectedOptions,
    setSelectedOptions,
  });

  const size = MEDIA_OPTIONS_BUTTON_SIZE;
  const trigger = (
    <TouchableOpacity
      disabled={!item}
      onPress={() => setOpen(true)}
      className='relative'
    >
      <View
        style={{
          backgroundColor: effectiveColors.primary,
          opacity: MEDIA_OPTIONS_BUTTON_FILL_OPACITY,
          width: size,
          height: size,
        }}
        className='absolute rounded-full'
      />
      <View
        style={{ width: size, height: size }}
        className='rounded-full z-10 items-center justify-center'
      >
        {!item ? (
          <ActivityIndicator size='small' color={effectiveColors.text} />
        ) : (
          <Ionicons name='list' size={24} color={effectiveColors.text} />
        )}
      </View>
    </TouchableOpacity>
  );

  // iOS draws the button in SwiftUI as the menu's own label: an RN trigger there could be left below
  // its place. The progress view stands for the button while loading, so it carries its name too.
  const label = [
    frame({ width: size, height: size }),
    background(
      withAlpha(effectiveColors.primary, MEDIA_OPTIONS_BUTTON_FILL_OPACITY),
      shapes.circle(),
    ),
    accessibilityLabel(t("item_card.media_options")),
  ];
  const nativeLabel =
    Platform.OS !== "ios" || Platform.isTV ? undefined : item ? (
      <Image
        systemName='list.bullet'
        color={effectiveColors.text}
        modifiers={label}
      />
    ) : (
      <ProgressView modifiers={label} />
    );

  return (
    <PlatformDropdown
      groups={optionGroups}
      trigger={trigger}
      nativeLabel={nativeLabel}
      title={t("item_card.media_options")}
      open={open}
      onOpenChange={setOpen}
      bottomSheetConfig={{
        enablePanDownToClose: true,
      }}
    />
  );
};
