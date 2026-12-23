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
import type { TVSubtitleSearchRequest } from "@/features/player/tv/useTVSubtitleSearch";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getSubtitlesForItem } from "@/utils/atoms/downloadedSubtitles";
import type { Settings } from "@/utils/atoms/settings";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { bitrateLabel } from "@/utils/bitrate";
import { simpleTrackLabels } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";

/** Client-side downloads that still exist on disk (the cache may be cleared). */
const subtitleFiles = (itemId: string | undefined) =>
  (itemId ? getSubtitlesForItem(itemId) : [])
    .filter(({ filePath }) => new File(filePath).exists)
    .map(({ name, filePath }) => ({ name, filePath }));

/** Track names as in the player: codec and channels stay in File details. */
const labelOf = (
  source: MediaSourceInfo | null | undefined,
  type: "Audio" | "Subtitle",
) => {
  const labels = simpleTrackLabels(
    source?.MediaStreams?.filter((stream) => stream.Type === type) ?? [],
  );
  return (stream: MediaStream) =>
    labels.get(stream.Index ?? -1) ?? `#${stream.Index}`;
};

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

  const audioRowsLabel = useMemo(
    () => labelOf(selectedOptions?.mediaSource, "Audio"),
    [selectedOptions?.mediaSource],
  );

  // Bumped when a client-side subtitle download lands
  const [localSubtitlesRefreshKey, setLocalSubtitlesRefreshKey] = useState(0);

  const localSubFiles = useMemo(
    () => subtitleFiles(item?.Id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [item?.Id, localSubtitlesRefreshKey],
  );

  const audioRows = useMemo(
    () =>
      buildAudioMenu(selectedOptions?.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions?.audioIndex,
        isTranscoding: Boolean(selectedOptions?.mediaSource?.TranscodingUrl),
        formatLabel: audioRowsLabel,
        originalLabel: t("common.original_audio"),
      }),
    [
      selectedOptions?.mediaSource,
      selectedOptions?.audioIndex,
      audioRowsLabel,
      t,
    ],
  );

  const subtitleRows = useMemo(
    () =>
      buildSubtitleMenu(selectedOptions?.mediaSource?.MediaStreams, {
        selectedIndex: selectedOptions?.subtitleIndex ?? SUBTITLES_OFF,
        offLabel: t("player.subtitles_off"),
        isTranscoding: Boolean(selectedOptions?.mediaSource?.TranscodingUrl),
        localSubs: localSubFiles,
        formatLabel: labelOf(selectedOptions?.mediaSource, "Subtitle"),
      }),
    [
      selectedOptions?.mediaSource,
      selectedOptions?.subtitleIndex,
      localSubFiles,
      t,
    ],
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

  // A pick here feeds the per-series memory as one in the player does, or the next
  // episode comes back on the server's default track.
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

  /** The subtitle rows of a file as it is now, a new subtitle's among them. */
  const rowsOf = (
    mediaSource: MediaSourceInfo | null | undefined,
    localSubs: ReturnType<typeof subtitleFiles>,
  ) =>
    buildSubtitleMenu(mediaSource?.MediaStreams, {
      selectedIndex: SUBTITLES_OFF,
      offLabel: "",
      isTranscoding: Boolean(mediaSource?.TranscodingUrl),
      localSubs,
      formatLabel: labelOf(mediaSource, "Subtitle"),
    });

  const refreshTracks = async (): Promise<Track[]> => {
    if (!api || !item?.Id) return [];
    const { data } = await getLibraryApi(api).getItem({ itemId: item.Id });
    const mediaSource =
      data.MediaSources?.find(
        ({ Id }) => Id === selectedOptions?.mediaSource?.Id,
      ) ?? data.MediaSources?.[0];
    return rowsOf(mediaSource, localSubFiles).map((row) => ({
      name: row.label,
      index: row.index,
      setTrack: () => {
        // With the file it is in: the page's own copy does not have it yet.
        setSelectedOptions((prev) => prev && { ...prev, mediaSource });
        handleSubtitleChange(row);
        void queryClient.invalidateQueries({ queryKey: ["item", item.Id] });
      },
    }));
  };

  const addFile = (path: string) => {
    setLocalSubtitlesRefreshKey((prev) => prev + 1);
    const row = rowsOf(
      selectedOptions?.mediaSource,
      subtitleFiles(item?.Id),
    ).find(({ localPath }) => localPath === path);
    if (row) handleSubtitleChange(row);
  };

  const subtitleSearch: Omit<TVSubtitleSearchRequest, "item"> = {
    mediaSourceId: selectedOptions?.mediaSource?.Id,
    knownTracks: subtitleRows.map(({ index }) => index),
    refreshTracks,
    addFile,
  };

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
    mediaSources,
    audioOptions,
    mediaSourceOptions,
    qualityOptions,
    handleAudioChange,
    handleSubtitleChange,
    handleMediaSourceChange,
    handleQualityChange,
    subtitleSearch,
    selectedAudioLabel,
    selectedSubtitleLabel,
    selectedMediaSourceLabel,
    selectedQualityLabel,
  };
}

export type TVTrackOptions = ReturnType<typeof useTVTrackOptions>;
