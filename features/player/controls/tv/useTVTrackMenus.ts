import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import {
  buildAudioMenu,
  buildSubtitleMenu,
  type TrackMenuRow,
} from "@/features/player/trackMenu";
import { useCanSearchSubtitles } from "@/hooks/useCanSearchSubtitles";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useTVSubtitleModal } from "@/hooks/useTVSubtitleModal";
import type { Settings } from "@/utils/atoms/settings";
import type { TVOptionItem, TVOptionPage } from "@/utils/atoms/tvOptionModal";
import {
  type BitrateRequest,
  parseBitrateParam,
  playerQualityOptions,
} from "@/utils/bitrate";
import { streamLanguageName } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import { useVideoContext } from "../contexts/VideoContext";
import { usePlayerMenus } from "../panels/usePlayerMenus";
import type { Track } from "../types";

interface Params {
  item: BaseItemDto;
  mediaSource?: MediaSourceInfo | null;
  settings: Settings;
  bitrateValue?: string;
  audioIndex?: number;
  subtitleIndex?: number;
  subtitleDelay: number;
  onAudioIndexChange?: (index: number) => void;
  onSubtitleIndexChange?: (index: number) => void;
  onBitrateChange?: (bitrate: BitrateRequest | undefined) => void;
  onSubtitleDelayChange?: (seconds: number) => void;
  onRefreshSubtitleTracks?: () => Promise<MediaStream[]>;
  addSubtitleFile?: (path: string) => void;
  /** Opens another panel once the player has the screen again: a push from behind a closing one is dropped. */
  openNext: (open: () => void) => void;
}

const formatLabel = (s: MediaStream) =>
  s.DisplayTitle || `${streamLanguageName(s) || "Unknown"} (${s.Codec})`;

/** The track sheets. A pick can replace the route, so it applies once its modal is dismissed. */
export function useTVTrackMenus({
  item,
  mediaSource,
  settings,
  bitrateValue,
  audioIndex,
  subtitleIndex,
  subtitleDelay,
  onAudioIndexChange,
  onSubtitleIndexChange,
  onBitrateChange,
  onSubtitleDelayChange,
  onRefreshSubtitleTracks,
  addSubtitleFile,
  openNext,
}: Params) {
  const { t } = useTranslation();
  const { showOptions } = useTVOptionModal();
  const { showSubtitleModal } = useTVSubtitleModal();
  // The context's rows map subtitle indexes to the player's own.
  const { subtitleTracks: videoContextSubtitleTracks } = useVideoContext();
  const { audio, subtitles } = usePlayerMenus();
  const canSearchSubtitles = useCanSearchSubtitles();

  const audioRows = useMemo(
    () =>
      buildAudioMenu(mediaSource?.MediaStreams, {
        selectedIndex: audioIndex,
        isTranscoding: Boolean(mediaSource?.TranscodingUrl),
        originalLabel: t("common.original_audio"),
      }),
    [mediaSource, audioIndex, t],
  );

  const handleAudioChange = useCallback(
    (row: TrackMenuRow) => {
      rememberSeriesTrackFromRow({ item, kind: "audio", row, settings });
      onAudioIndexChange?.(row.index);
    },
    [onAudioIndexChange, item, settings],
  );

  // Values as the bitrateValue route param encodes them, so matching is a string compare.
  const bitrateOptions: TVOptionItem<string>[] = useMemo(
    () => playerQualityOptions(t, bitrateValue, settings.defaultBitrate, item),
    [bitrateValue, settings.defaultBitrate, t, item],
  );

  const handleBitrateChange = useCallback(
    (value: string) => {
      onBitrateChange?.(parseBitrateParam(value));
    },
    [onBitrateChange],
  );

  // These rows skip VideoContext's write, so the pick is remembered here.
  const refreshSubtitleTracks = useCallback(async (): Promise<Track[]> => {
    try {
      const streams = (await onRefreshSubtitleTracks?.()) ?? [];
      return buildSubtitleMenu(streams, {
        selectedIndex: subtitleIndex ?? SUBTITLES_OFF,
        offLabel: "",
        isTranscoding: Boolean(mediaSource?.TranscodingUrl),
        formatLabel,
      })
        .filter((row) => row.kind !== "off")
        .map((row) => ({
          name: row.label,
          index: row.index,
          setTrack: () => {
            rememberSeriesTrackFromRow({
              item,
              kind: "subtitle",
              row,
              settings,
            });
            onSubtitleIndexChange?.(row.index);
          },
        }));
    } catch {
      return [];
    }
  }, [onRefreshSubtitleTracks, onSubtitleIndexChange, item, settings]);

  const searchSubtitles = () =>
    showSubtitleModal({
      kind: "search",
      item,
      mediaSourceId: mediaSource?.Id,
      knownTracks: (videoContextSubtitleTracks ?? []).map(
        (track) => track.index,
      ),
      refreshTracks: onRefreshSubtitleTracks
        ? refreshSubtitleTracks
        : undefined,
      addFile: (path) => addSubtitleFile?.(path),
    });
  const styleSubtitles = () =>
    showSubtitleModal({
      kind: "style",
      delay: subtitleDelay,
      onDelayChange: onSubtitleDelayChange,
    });

  /** Audio and subtitles in one panel, opening on the subtitles. Every row is a choice, which runs once the panel is gone. */
  const openTracks = () => {
    const languages: TVOptionItem<() => void>[] = audioRows.map(
      (row, index) => ({
        section: index === 0 ? t("player.menu.audio") : undefined,
        label:
          audio.find((option) => option.key === String(row.index))?.label ??
          row.label,
        selected: row.selected,
        value: () => handleAudioChange(row),
      }),
    );
    const texts: TVOptionItem<() => void>[] = (
      videoContextSubtitleTracks ?? []
    ).map((track, index) => ({
      section: index === 0 ? t("player.menu.subtitles") : undefined,
      label:
        subtitles.find((option) => option.key === String(track.index))?.label ??
        track.name,
      selected: track.index === (subtitleIndex ?? SUBTITLES_OFF),
      value: () => {
        track.setTrack();
        onSubtitleIndexChange?.(track.index);
      },
    }));
    showOptions<() => void>({
      title: t("player.audio_and_subtitles"),
      options: [
        ...languages,
        ...texts,
        ...(canSearchSubtitles
          ? [
              {
                icon: "search" as const,
                label: t("player.search_subtitles"),
                selected: false,
                value: () => openNext(searchSubtitles),
              },
            ]
          : []),
        {
          icon: "advanced",
          label: t("player.subtitle_style"),
          selected: false,
          value: () => openNext(styleSubtitles),
        },
      ],
      onSelect: (choose) => choose(),
      deferApplyUntilDismissed: true,
    });
  };

  return {
    openTracks,
    qualityPage: {
      title: t("player.menu.quality"),
      options: bitrateOptions,
      onSelect: handleBitrateChange,
    } satisfies TVOptionPage<string>,
  };
}
