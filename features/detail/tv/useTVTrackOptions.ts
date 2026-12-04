import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQueryClient } from "@tanstack/react-query";
import { File } from "expo-file-system";
import { useAtom } from "jotai";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { type Bitrate, bitrateOptions } from "@/components/BitrateSelector";
import type { SelectedOptions } from "@/components/ItemContent";
import type { Track } from "@/features/player/controls/types";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import {
  buildAudioMenu,
  buildSubtitleMenu,
  type TrackMenuRow,
} from "@/features/player/trackMenu";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getSubtitlesForItem } from "@/utils/atoms/downloadedSubtitles";
import type { Settings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { bitrateLabel } from "@/utils/bitrate";
import { streamLanguageName } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";

interface Options {
  item: BaseItemDto | null | undefined;
  itemWithSources: BaseItemDto | null | undefined;
  settings: Settings;
  selectedOptions: SelectedOptions | undefined;
  setSelectedOptions: Dispatch<SetStateAction<SelectedOptions | undefined>>;
}

/** The quality, version, audio and subtitle choices, their labels and their handlers. */
export function useTVTrackOptions({
  item,
  itemWithSources,
  settings,
  selectedOptions,
  setSelectedOptions,
}: Options) {
  const { t } = useTranslation();
  const [api] = useAtom(apiAtom);
  const queryClient = useQueryClient();

  /** Existing label format on this screen; kept so the menus read the same. */
  const tvTrackLabel = useCallback(
    (s: MediaStream) =>
      s.DisplayTitle || `${streamLanguageName(s) || "Unknown"} (${s.Codec})`,
    [],
  );

  // Selection carries the whole row, not just an index: the refreshed list
  // below is built from a *freshly fetched* item, so an index looked up
  // against the stale list would resolve to the wrong stream, or to none.
  const handleSubtitleChangeRef = useRef<((row: TrackMenuRow) => void) | null>(
    null,
  );

  // Bumped when a client-side subtitle download lands
  const [localSubtitlesRefreshKey, setLocalSubtitlesRefreshKey] = useState(0);

  /** Client-side downloads that still exist on disk (the cache may be cleared). */
  const localSubFiles = useMemo(() => {
    if (!item?.Id) return [];
    return getSubtitlesForItem(item.Id)
      .filter((s) => new File(s.filePath).exists)
      .map((s) => ({ name: s.name, filePath: s.filePath }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.Id, localSubtitlesRefreshKey]);

  const audioRows = useMemo(
    () =>
      buildAudioMenu(selectedOptions?.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions?.audioIndex,
        isTranscoding: Boolean(selectedOptions?.mediaSource?.TranscodingUrl),
        formatLabel: tvTrackLabel,
        originalLabel: t("common.original_audio"),
      }),
    [
      selectedOptions?.mediaSource,
      selectedOptions?.audioIndex,
      tvTrackLabel,
      t,
    ],
  );

  const subtitleRows = useMemo(
    () =>
      buildSubtitleMenu(selectedOptions?.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions?.subtitleIndex ?? SUBTITLES_OFF,
        offLabel: t("item_card.subtitles.none"),
        isTranscoding: Boolean(selectedOptions?.mediaSource?.TranscodingUrl),
        localSubs: localSubFiles,
        formatLabel: tvTrackLabel,
      }),
    [
      selectedOptions?.mediaSource,
      selectedOptions?.subtitleIndex,
      localSubFiles,
      tvTrackLabel,
      t,
    ],
  );

  /** The modal supplies its own "None", so the off row is dropped here. */
  const rowsToTracks = useCallback(
    (rows: TrackMenuRow[]): Track[] =>
      rows
        .filter((row) => row.kind !== "off")
        .map((row) => ({
          name: row.label,
          index: row.index,
          isLocal: row.kind === "sidecar",
          localPath: row.localPath,
          setTrack: () => handleSubtitleChangeRef.current?.(row),
        })),
    [],
  );

  const subtitleTracksForModal = useMemo(
    () => rowsToTracks(subtitleRows),
    [subtitleRows, rowsToTracks],
  );

  const mediaSources = useMemo(() => {
    return (itemWithSources ?? item)?.MediaSources ?? [];
  }, [item, itemWithSources]);

  const audioOptions: TVOptionItem<TrackMenuRow>[] = useMemo(
    () =>
      audioRows.map((row) => ({
        label: row.label,
        value: row,
        selected: row.selected,
      })),
    [audioRows],
  );

  const mediaSourceOptions: TVOptionItem<MediaSourceInfo>[] = useMemo(() => {
    return mediaSources.map((source) => {
      const videoStream = source.MediaStreams?.find((s) => s.Type === "Video");
      const displayName =
        videoStream?.DisplayTitle || source.Name || `Source ${source.Id}`;
      return {
        label: displayName,
        value: source,
        selected: source.Id === selectedOptions?.mediaSource?.Id,
      };
    });
  }, [mediaSources, selectedOptions?.mediaSource?.Id]);

  const qualityOptions: TVOptionItem<Bitrate>[] = useMemo(
    () => bitrateOptions(t, selectedOptions?.bitrate),
    [t, selectedOptions?.bitrate],
  );

  // A pick here is as deliberate as one made inside the player, so it feeds
  // the per-series memory the same way; otherwise the next episode comes back
  // on the server's default track.
  const handleAudioChange = useCallback(
    (row: TrackMenuRow) => {
      setSelectedOptions((prev) =>
        prev ? { ...prev, audioIndex: row.index } : undefined,
      );
      rememberSeriesTrackFromRow({
        item: itemWithSources ?? item,
        kind: "audio",
        row,
        settings,
      });
    },
    [item, itemWithSources, settings, setSelectedOptions],
  );

  const handleSubtitleChange = useCallback(
    (row: TrackMenuRow) => {
      setSelectedOptions((prev) =>
        prev ? { ...prev, subtitleIndex: row.index } : undefined,
      );
      rememberSeriesTrackFromRow({
        item: itemWithSources ?? item,
        kind: "subtitle",
        row,
        settings,
      });
    },
    [item, itemWithSources, settings, setSelectedOptions],
  );

  handleSubtitleChangeRef.current = handleSubtitleChange;

  const handleMediaSourceChange = useCallback(
    (mediaSource: MediaSourceInfo) => {
      const defaultAudio = mediaSource.MediaStreams?.find(
        (s) => s.Type === "Audio" && s.IsDefault,
      );
      const defaultSubtitle = mediaSource.MediaStreams?.find(
        (s) => s.Type === "Subtitle" && s.IsDefault,
      );
      setSelectedOptions((prev) =>
        prev
          ? {
              ...prev,
              mediaSource,
              audioIndex: defaultAudio?.Index ?? prev.audioIndex,
              subtitleIndex: defaultSubtitle?.Index ?? -1,
            }
          : undefined,
      );
    },
    [setSelectedOptions],
  );

  const handleQualityChange = useCallback(
    (bitrate: Bitrate) => {
      setSelectedOptions((prev) => (prev ? { ...prev, bitrate } : undefined));
    },
    [setSelectedOptions],
  );

  // A server-side download shows up in the item's refetched media streams
  const handleServerSubtitleDownloaded = useCallback(() => {
    if (item?.Id) {
      queryClient.invalidateQueries({ queryKey: ["item", item.Id] });
    }
  }, [item?.Id, queryClient]);

  const handleLocalSubtitleDownloaded = useCallback((_path: string) => {
    setLocalSubtitlesRefreshKey((prev) => prev + 1);
  }, []);

  // The subtitle tracks of a freshly fetched item, for the modal
  const refreshSubtitleTracks = useCallback(async (): Promise<Track[]> => {
    if (!api || !item?.Id) return [];

    try {
      const response = await getLibraryApi(api).getItem({
        itemId: item.Id,
      });

      const freshItem = response.data;
      const mediaSourceId = selectedOptions?.mediaSource?.Id;

      const mediaSource = mediaSourceId
        ? freshItem.MediaSources?.find(
            (s: MediaSourceInfo) => s.Id === mediaSourceId,
          )
        : freshItem.MediaSources?.[0];

      // Same builder as the initial list: a second hand-rolled copy is how
      // the two drifted, and each row carries the language its own selection
      // will remember, so a track that exists only in this fresh fetch is
      // still stored correctly.
      return rowsToTracks(
        buildSubtitleMenu(mediaSource?.MediaStreams, {
          selectedIndex: selectedOptions?.subtitleIndex ?? SUBTITLES_OFF,
          offLabel: t("item_card.subtitles.none"),
          isTranscoding: Boolean(mediaSource?.TranscodingUrl),
          localSubs: localSubFiles,
          formatLabel: tvTrackLabel,
        }),
      );
    } catch (error) {
      console.error("Failed to refresh subtitle tracks:", error);
      return [];
    }
  }, [
    api,
    item?.Id,
    selectedOptions?.mediaSource?.Id,
    selectedOptions?.subtitleIndex,
    localSubFiles,
    rowsToTracks,
    tvTrackLabel,
    t,
  ]);

  const selectedAudioLabel = useMemo(
    () => audioRows.find((row) => row.selected)?.label ?? t("item_card.audio"),
    [audioRows, t],
  );

  const selectedSubtitleLabel = useMemo(
    () =>
      subtitleRows.find((row) => row.selected)?.label ??
      t("item_card.subtitles.label"),
    [subtitleRows, t],
  );

  const selectedMediaSourceLabel = useMemo(() => {
    const source = selectedOptions?.mediaSource;
    if (!source) return t("item_card.video");
    const videoStream = source.MediaStreams?.find((s) => s.Type === "Video");
    return videoStream?.DisplayTitle || source.Name || t("item_card.video");
  }, [selectedOptions?.mediaSource, t]);

  const selectedQualityLabel = useMemo(
    () =>
      selectedOptions?.bitrate
        ? bitrateLabel(t, selectedOptions.bitrate)
        : t("item_card.quality"),
    [selectedOptions?.bitrate, t],
  );

  return {
    audioRows,
    subtitleRows,
    subtitleTracksForModal,
    mediaSources,
    audioOptions,
    mediaSourceOptions,
    qualityOptions,
    handleAudioChange,
    handleSubtitleChange,
    handleMediaSourceChange,
    handleQualityChange,
    handleServerSubtitleDownloaded,
    handleLocalSubtitleDownloaded,
    refreshSubtitleTracks,
    selectedAudioLabel,
    selectedSubtitleLabel,
    selectedMediaSourceLabel,
    selectedQualityLabel,
  };
}

export type TVTrackOptions = ReturnType<typeof useTVTrackOptions>;
