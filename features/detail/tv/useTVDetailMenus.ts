import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Alert, Linking } from "react-native";
import type { SelectedOptions } from "@/components/ItemContent";
import type { TideIconName } from "@/design/components/TideIcon";
import { fileDetailRows } from "@/features/detail/video/fileDetails";
import {
  trailerUrl,
  type VideoMenuEntry,
  videoMenuEntries,
} from "@/features/detail/video/menu";
import { syncPlayQueueIds } from "@/features/syncplay/queueItems";
import { useSyncPlaySheet } from "@/features/syncplay/useSyncPlaySheet";
import useRouter from "@/hooks/useAppRouter";
import { useMarkItemsPlayed } from "@/hooks/useMarkAsPlayed";
import { playableQueueItems, useShuffleQueue } from "@/hooks/useShuffleQueue";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { useTVSubtitleModal } from "@/hooks/useTVSubtitleModal";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import type { TVOptionItem, TVOptionPage } from "@/utils/atoms/tvOptionModal";
import type { TVTrackOptions } from "./useTVTrackOptions";

type Row = TVOptionItem<() => void>;

const nothing = () => {};

const ICONS: Partial<Record<VideoMenuEntry, TideIconName>> = {
  trailer: "trailer",
  series: "show",
  seasonPlayed: "watched",
  seasonUnplayed: "watchedFilled",
  shuffle: "shuffle",
  requestMore: "requests",
  watchTogether: "person",
  fileDetails: "info",
};

/** A page of choices whose rows take the choice themselves, not a function. */
const choices = <T>(page: TVOptionPage<T>): TVOptionPage<() => void> => ({
  title: page.title,
  options: page.options.map((option) => ({
    ...option,
    value: () => page.onSelect(option.value),
  })) as Row[],
  onSelect: (choose) => choose(),
});

const chosen = (options: TVOptionItem[]) =>
  options.find(({ selected }) => selected)?.label;

interface MoreOptions {
  item: BaseItemDto;
  /** What "watched" marks: the chosen version on an item's page. */
  playedItem: BaseItemDto;
  groupItems: BaseItemDto[] | undefined;
  allEpisodes?: BaseItemDto[];
  season?: { name: string; episodes: BaseItemDto[] };
  onRequestMore?: () => void;
  /** An item's page: what it plays, and from which file. */
  playback?: { tracks: TVTrackOptions; selected: SelectedOptions };
}

/** The TV page's More panel, from the phones' menu. */
export function useTVDetailMore({
  item,
  playedItem,
  groupItems,
  allEpisodes,
  season,
  onRequestMore,
  playback,
}: MoreOptions) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isOffline = useOfflineMode();
  const { showOptions } = useTVOptionModal();
  const { startShuffle } = useShuffleQueue();
  const { available: syncPlayAvailable } = useSyncPlay();
  const openSyncPlay = useSyncPlaySheet();
  const mark = useMarkItemsPlayed();
  const source = playback?.selected.mediaSource;
  const groupIds = syncPlayQueueIds(groupItems ?? []);

  const entryRow = (entry: VideoMenuEntry): Row | undefined => {
    const row = (label: string, value: () => void): Row => ({
      label,
      icon: ICONS[entry],
      selected: false,
      value,
    });
    switch (entry) {
      case "trailer":
        return row(t("adafin.detail.menu.trailer"), () => {
          Linking.openURL(trailerUrl(item) ?? "").catch(() =>
            Alert.alert(t("common.no_trailer_available")),
          );
        });
      case "series":
        return row(t("adafin.detail.menu.series"), () =>
          router.push({
            pathname: "/series/[id]",
            params: { id: item.SeriesId ?? "" },
          }),
        );
      case "seasonPlayed":
      case "seasonUnplayed": {
        const played = entry === "seasonPlayed";
        return row(
          t(
            played
              ? "adafin.detail.menu.season_played"
              : "adafin.detail.menu.season_unplayed",
            { season: season?.name ?? "" },
          ),
          () => void mark(season?.episodes ?? [], played),
        );
      }
      case "shuffle":
        return row(t("adafin.detail.menu.shuffle"), () =>
          startShuffle(allEpisodes ?? [], { isOffline }),
        );
      case "requestMore":
        return row(t("seerr.request_more"), () => onRequestMore?.());
      case "watchTogether":
        return row(t("adafin.detail.menu.watch_together"), () =>
          openSyncPlay({ ids: groupIds, title: item.Name ?? "" }),
        );
      case "fileDetails":
        return {
          ...row(t("adafin.detail.menu.file_details"), nothing),
          page: {
            title: t("adafin.detail.menu.file_details"),
            options: fileDetailRows(t, source).flatMap(({ label, values }) =>
              values.map((value, index) => ({
                label: value,
                section: index === 0 ? label : undefined,
                selected: false,
                value: nothing,
              })),
            ),
            onSelect: nothing,
          },
        };
      // Their sheets are the phones'.
      case "watchlist":
      case "remoteSession":
        return undefined;
    }
  };

  const played = Boolean(playedItem.UserData?.Played);

  return () => {
    const rows: Row[] = [];
    if (!isOffline && item.Type !== "Program") {
      rows.push({
        label: t(played ? "item_card.mark_unplayed" : "item_card.mark_played"),
        icon: played ? "watchedFilled" : "watched",
        selected: false,
        value: () => void mark([playedItem], !played),
      });
    }
    const entries = videoMenuEntries({
      item,
      offline: isOffline,
      isAdmin: false,
      hideRemoteSession: true,
      watchlists: false,
      remotePlayable: false,
      seasonEpisodes: season?.episodes,
      shuffleCount: allEpisodes ? playableQueueItems(allEpisodes).length : 0,
      seerrRequest: Boolean(onRequestMore),
      watchTogether: syncPlayAvailable && groupIds.length > 0,
      fileDetails: (source?.MediaStreams?.length ?? 0) > 0,
    });
    for (const entry of entries) {
      const row = entry === "fileDetails" ? undefined : entryRow(entry);
      if (row) rows.push(row);
    }
    if (playback) {
      const { tracks } = playback;
      const quality = {
        title: t("item_card.quality"),
        options: tracks.qualityOptions,
        onSelect: tracks.handleQualityChange,
      };
      rows.push({
        label: quality.title,
        icon: "advanced",
        detail: chosen(quality.options),
        selected: false,
        value: nothing,
        page: choices(quality),
      });
      if (tracks.mediaSources.length > 1) {
        const version = {
          title: t("item_card.video"),
          options: tracks.mediaSourceOptions,
          onSelect: tracks.handleMediaSourceChange,
        };
        rows.push({
          label: version.title,
          icon: "video",
          detail: chosen(version.options),
          selected: false,
          value: nothing,
          page: choices(version),
        });
      }
    }
    if (entries.includes("fileDetails")) {
      rows.push(entryRow("fileDetails") as Row);
    }
    if (!isOffline) {
      rows.push({
        label: t("adafin.detail.menu.refresh"),
        icon: "restart",
        selected: false,
        value: () => {
          const name = item.Type === "Series" ? "series" : "item";
          void queryClient.invalidateQueries({ queryKey: [name, item.Id] });
        },
      });
    }
    showOptions<() => void>({
      title: item.Name ?? "",
      options: rows,
      onSelect: (choose) => choose(),
      // Some of them open a page, which the panel's own route would swallow.
      deferApplyUntilDismissed: true,
    });
  };
}

/** Audio and subtitles in one panel, as in the player. */
export function useTVTrackPanel({
  item,
  selected,
  tracks,
}: {
  item: BaseItemDto;
  selected: SelectedOptions | undefined;
  tracks: TVTrackOptions;
}): (() => void) | undefined {
  const { t } = useTranslation();
  const isOffline = useOfflineMode();
  const { showOptions } = useTVOptionModal();
  const { showSubtitleModal } = useTVSubtitleModal();
  const hasSubtitles = tracks.subtitleRows.some(({ kind }) => kind !== "off");
  if (tracks.audioRows.length < 2 && !hasSubtitles) return undefined;

  const search = () =>
    showSubtitleModal({
      item,
      initialTab: "download",
      mediaSourceId: selected?.mediaSource?.Id,
      subtitleTracks: tracks.subtitleTracksForModal,
      currentSubtitleIndex: selected?.subtitleIndex ?? -1,
      // The modal owns its own "None": hand back the builder's off row, not -1.
      onDisableSubtitles: () => {
        const offRow = tracks.subtitleRows.find((row) => row.kind === "off");
        if (offRow) tracks.handleSubtitleChange(offRow);
      },
      onServerSubtitleDownloaded: tracks.handleServerSubtitleDownloaded,
      onLocalSubtitleDownloaded: tracks.handleLocalSubtitleDownloaded,
      refreshSubtitleTracks: tracks.refreshSubtitleTracks,
    });

  return () =>
    showOptions<() => void>({
      title: t("player.audio_and_subtitles"),
      options: [
        ...tracks.audioRows.map((row, index) => ({
          section: index === 0 ? t("player.menu.audio") : undefined,
          label: row.label,
          selected: row.selected,
          value: () => tracks.handleAudioChange(row),
        })),
        ...tracks.subtitleRows.map((row, index) => ({
          section: index === 0 ? t("player.menu.subtitles") : undefined,
          label: row.label,
          selected: row.selected,
          value: () => tracks.handleSubtitleChange(row),
        })),
        ...(isOffline
          ? []
          : [
              {
                icon: "search" as const,
                label: t("player.search_subtitles"),
                selected: false,
                value: search,
              },
            ]),
      ],
      onSelect: (choose) => choose(),
      deferApplyUntilDismissed: true,
    });
}
