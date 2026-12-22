import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Linking, Platform } from "react-native";
import {
  type OptionGroup,
  PlatformDropdown,
} from "@/components/PlatformDropdown";
import { PlayInRemoteSessionModal } from "@/components/PlayInRemoteSession";
import {
  WatchlistSheet,
  type WatchlistSheetRef,
} from "@/components/watchlists/WatchlistSheet";
import { MENU_SHEET_CLOSE_MS } from "@/constants/Detail";
import { syncPlayQueueIds } from "@/features/syncplay/queueItems";
import { useSyncPlaySheet } from "@/features/syncplay/useSyncPlaySheet";
import useRouter from "@/hooks/useAppRouter";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { playableQueueItems, useShuffleQueue } from "@/hooks/useShuffleQueue";
import { useStreamystatsEnabled } from "@/hooks/useWatchlists";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { canPlayInRemoteSession } from "@/utils/jellyfin/media/isPlayableItem";
import type { DetailAction } from "../DetailActions";
import { FileDetailsSheet } from "./FileDetailsSheet";
import { trailerUrl, type VideoMenuEntry, videoMenuEntries } from "./menu";

// Lets the menu close before its own sheet opens: on Android the menu is a bottom sheet.
const afterMenu = (run: () => void) => setTimeout(run, 0);

// For a sheet in the global modal, which on Android is the menu's own sheet:
// shown before the menu has slid away, it would be closed along with it.
const afterMenuSheet = (run: () => void) =>
  setTimeout(run, Platform.OS === "android" ? MENU_SHEET_CLOSE_MS : 0);

interface Options {
  item: BaseItemDto;
  /** Series page: the season on screen and its name. */
  season?: { name: string; episodes: BaseItemDto[] };
  /** Series page: every episode, for Shuffle. */
  allEpisodes?: BaseItemDto[];
  /** Film or episode page: quality, version, audio, subtitles. */
  playbackGroups?: OptionGroup[];
  /** Film or episode page: the chosen version's file, once it is known. */
  source?: MediaSourceInfo | null;
  /** What a SyncPlay group would queue: the video, or a show's episodes. */
  groupItems?: BaseItemDto[];
  /** Series page: opens the Seerr request sheet for the missing seasons. */
  onRequestMore?: () => void;
}

/** The More menu: the system menu on iOS, a sheet on Android, via PlatformDropdown. */
export function useVideoMore({
  item,
  season,
  allEpisodes,
  playbackGroups,
  source,
  groupItems,
  onRequestMore,
}: Options): { action: DetailAction; overlays: ReactNode } {
  const { t } = useTranslation();
  const router = useRouter();
  const isOffline = useOfflineMode();
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const streamystats = useStreamystatsEnabled();
  const { startShuffle } = useShuffleQueue();
  const { showModal } = useGlobalModal();
  const { available: syncPlayAvailable } = useSyncPlay();
  const openSyncPlay = useSyncPlaySheet();
  const markSeason = useMarkAsPlayed(season?.episodes ?? []);
  const watchlistRef = useRef<WatchlistSheetRef>(null);
  const [open, setOpen] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);

  const watchlists = streamystats && !settings.hideWatchlistsTab;
  const shuffleCount = allEpisodes ? playableQueueItems(allEpisodes).length : 0;
  const groupIds = syncPlayQueueIds(groupItems ?? []);
  const entries = videoMenuEntries({
    item,
    offline: isOffline,
    isAdmin: Boolean(user?.Policy?.IsAdministrator),
    hideRemoteSession: Boolean(settings.hideRemoteSessionButton),
    watchlists,
    remotePlayable: canPlayInRemoteSession(item),
    seasonEpisodes: season?.episodes,
    shuffleCount,
    seerrRequest: Boolean(onRequestMore),
    watchTogether: syncPlayAvailable && groupIds.length > 0,
    fileDetails: (source?.MediaStreams?.length ?? 0) > 0,
  });

  const run = useCallback(
    (entry: VideoMenuEntry) => {
      switch (entry) {
        case "trailer": {
          const url = trailerUrl(item);
          if (!url) return;
          Linking.openURL(url).catch(() =>
            Alert.alert(t("common.no_trailer_available")),
          );
          return;
        }
        case "series":
          if (item.SeriesId) {
            router.push({
              pathname: "/series/[id]",
              params: { id: item.SeriesId },
            });
          }
          return;
        case "seasonPlayed":
          void markSeason(true);
          return;
        case "seasonUnplayed":
          void markSeason(false);
          return;
        case "shuffle":
          if (allEpisodes) startShuffle(allEpisodes, { isOffline });
          return;
        case "requestMore":
          if (onRequestMore) afterMenu(onRequestMore);
          return;
        case "watchTogether":
          afterMenuSheet(() =>
            openSyncPlay({
              ids: syncPlayQueueIds(groupItems ?? []),
              title: item.Name ?? "",
            }),
          );
          return;
        case "watchlist":
          afterMenu(() => watchlistRef.current?.open(item));
          return;
        case "remoteSession":
          afterMenu(() => setRemoteOpen(true));
          return;
        case "fileDetails":
          if (source) {
            afterMenuSheet(() =>
              showModal(<FileDetailsSheet source={source} />),
            );
          }
          return;
      }
    },
    [
      item,
      t,
      router,
      markSeason,
      allEpisodes,
      startShuffle,
      isOffline,
      onRequestMore,
      source,
      groupItems,
      openSyncPlay,
      showModal,
    ],
  );

  const label = useCallback(
    (entry: VideoMenuEntry): string => {
      switch (entry) {
        case "trailer":
          return t("adafin.detail.menu.trailer");
        case "series":
          return t("adafin.detail.menu.series");
        case "seasonPlayed":
          return t("adafin.detail.menu.season_played", {
            season: season?.name ?? "",
          });
        case "seasonUnplayed":
          return t("adafin.detail.menu.season_unplayed", {
            season: season?.name ?? "",
          });
        case "shuffle":
          return t("adafin.detail.menu.shuffle");
        case "requestMore":
          return t("seerr.request_more");
        case "watchTogether":
          return t("adafin.detail.menu.watch_together");
        case "watchlist":
          return t("adafin.detail.menu.watchlist");
        case "remoteSession":
          return t("adafin.detail.menu.remote_session");
        case "fileDetails":
          return t("adafin.detail.menu.file_details");
      }
    },
    [t, season?.name],
  );

  const groups = useMemo<OptionGroup[]>(() => {
    const actions: OptionGroup = {
      options: entries.map((entry) => ({
        type: "action" as const,
        label: label(entry),
        onPress: () => run(entry),
      })),
    };
    return [
      ...(actions.options.length > 0 ? [actions] : []),
      ...(playbackGroups ?? []),
    ];
  }, [entries.join(","), label, run, playbackGroups]);

  const action: DetailAction = {
    key: "more",
    label: t("adafin.detail.more_action"),
    icon: "moreCircle",
    accessibilityLabel: t("adafin.detail.more_options"),
    onPress: groups.length > 0 ? () => setOpen(true) : undefined,
    wrap:
      groups.length > 0
        ? (cell) => (
            <PlatformDropdown
              groups={groups}
              trigger={cell}
              title={t("adafin.detail.more_options")}
              open={open}
              onOpenChange={setOpen}
            />
          )
        : undefined,
  };

  const overlays = (
    <>
      {watchlists && !isOffline ? <WatchlistSheet ref={watchlistRef} /> : null}
      {entries.includes("remoteSession") ? (
        <PlayInRemoteSessionModal
          item={item}
          visible={remoteOpen}
          onClose={() => setRemoteOpen(false)}
        />
      ) : null}
    </>
  );

  return { action, overlays };
}
