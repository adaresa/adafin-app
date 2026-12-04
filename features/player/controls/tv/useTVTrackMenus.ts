import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { type MutableRefObject, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import {
  buildAudioMenu,
  buildSubtitleMenu,
  type TrackMenuRow,
} from "@/features/player/trackMenu";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useTVSubtitleModal } from "@/hooks/useTVSubtitleModal";
import type { Settings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import {
  type BitrateRequest,
  parseBitrateParam,
  playerQualityOptions,
} from "@/utils/bitrate";
import { streamLanguageName } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import { useVideoContext } from "../contexts/VideoContext";
import type { Track } from "../types";

/** Which button gets the focus back when its sheet closes. */
export type LastOpenedModal = "audio" | "subtitle" | "quality" | "techInfo";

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
  onToggleTechnicalInfo?: () => void;
  interactionRef: MutableRefObject<() => void>;
}

const formatLabel = (s: MediaStream) =>
  s.DisplayTitle || `${streamLanguageName(s) || "Unknown"} (${s.Codec})`;

/**
 * The audio, quality and subtitle sheets and the technical info toggle. A
 * pick in a sheet can replace the player route (transcoding, burn-in, a new
 * quality), so each applies once its modal is dismissed, or it is swallowed.
 */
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
  onToggleTechnicalInfo,
  interactionRef,
}: Params) {
  const { t } = useTranslation();
  const { showOptions } = useTVOptionModal();
  const { showSubtitleModal } = useTVSubtitleModal();
  // The context's rows map subtitle indexes to the player's own.
  const { subtitleTracks: videoContextSubtitleTracks } = useVideoContext();
  const [lastOpenedModal, setLastOpenedModal] =
    useState<LastOpenedModal | null>(null);

  // The row is the option value, so the pick is remembered without looking
  // its language up again in a stream list that may have been refetched.
  const audioOptions: TVOptionItem<TrackMenuRow>[] = useMemo(
    () =>
      buildAudioMenu(mediaSource?.MediaStreams, {
        selectedIndex: audioIndex,
        isTranscoding: Boolean(mediaSource?.TranscodingUrl),
        formatLabel,
        originalLabel: t("common.original_audio"),
      }).map((row) => ({
        label: row.label,
        value: row,
        selected: row.selected,
      })),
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

  // Streams fetched again (after a server-side download, say). These rows do
  // not pass through VideoContext's write, so the pick is remembered here.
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

  const handleOpenAudioSheet = useCallback(() => {
    setLastOpenedModal("audio");
    showOptions({
      title: t("item_card.audio"),
      options: audioOptions,
      onSelect: handleAudioChange,
      deferApplyUntilDismissed: true,
    });
    interactionRef.current();
  }, [showOptions, t, audioOptions, handleAudioChange, interactionRef]);

  const handleOpenQualitySheet = useCallback(() => {
    setLastOpenedModal("quality");
    showOptions({
      title: t("item_card.quality"),
      options: bitrateOptions,
      onSelect: handleBitrateChange,
      deferApplyUntilDismissed: true,
    });
    interactionRef.current();
  }, [showOptions, t, bitrateOptions, handleBitrateChange, interactionRef]);

  const handleOpenSubtitleSheet = useCallback(() => {
    setLastOpenedModal("subtitle");
    // The modal adds its own "None". Each pick also updates the player's live
    // index: the context's setParams targets the modal route, not the player,
    // and the next episode would carry the old subtitle.
    const tracksWithoutDisable = (videoContextSubtitleTracks ?? [])
      .filter((track) => track.index !== -1)
      .map((track) => ({
        ...track,
        setTrack: () => {
          track.setTrack();
          onSubtitleIndexChange?.(track.index);
        },
      }));
    showSubtitleModal({
      item,
      mediaSourceId: mediaSource?.Id,
      subtitleTracks: tracksWithoutDisable,
      currentSubtitleIndex: subtitleIndex ?? -1,
      subtitleDelay,
      onSubtitleDelayChange,
      deferApplyUntilDismissed: true,
      onDisableSubtitles: () => {
        videoContextSubtitleTracks?.find((t) => t.index === -1)?.setTrack();
        onSubtitleIndexChange?.(-1);
      },
      onLocalSubtitleDownloaded: (path: string) => addSubtitleFile?.(path),
      refreshSubtitleTracks: onRefreshSubtitleTracks
        ? refreshSubtitleTracks
        : undefined,
    });
    interactionRef.current();
  }, [
    showSubtitleModal,
    item,
    mediaSource?.Id,
    videoContextSubtitleTracks,
    subtitleIndex,
    subtitleDelay,
    onSubtitleDelayChange,
    onSubtitleIndexChange,
    addSubtitleFile,
    onRefreshSubtitleTracks,
    refreshSubtitleTracks,
    interactionRef,
  ]);

  const handleToggleTechnicalInfo = useCallback(() => {
    setLastOpenedModal("techInfo");
    onToggleTechnicalInfo?.();
    interactionRef.current();
  }, [onToggleTechnicalInfo, interactionRef]);

  return {
    hasAudioOptions: audioOptions.length > 0,
    lastOpenedModal,
    setLastOpenedModal,
    handleOpenAudioSheet,
    handleOpenQualitySheet,
    handleOpenSubtitleSheet,
    handleToggleTechnicalInfo,
  };
}
