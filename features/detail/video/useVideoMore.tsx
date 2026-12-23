import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type OptionGroup,
  PlatformDropdown,
} from "@/components/PlatformDropdown";
import { PlayInRemoteSessionSheet } from "@/components/PlayInRemoteSession";
import {
  WatchlistSheet,
  type WatchlistSheetRef,
} from "@/components/watchlists/WatchlistSheet";
import { syncPlayQueueIds } from "@/features/syncplay/queueItems";
import { useSyncPlaySheet } from "@/features/syncplay/useSyncPlaySheet";
import useRouter from "@/hooks/useAppRouter";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { useStreamystatsEnabled } from "@/hooks/useWatchlists";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useSettings } from "@/utils/atoms/settings";
import { canPlayInRemoteSession } from "@/utils/jellyfin/media/isPlayableItem";
import type { DetailAction } from "../DetailActions";
import { FileDetailsSheet } from "./FileDetailsSheet";
import { type VideoMenuEntry, videoMenuEntries } from "./menu";

// Lets the menu close before its own sheet opens: on Android the menu is a bottom sheet.
const afterMenu = (run: () => void) => setTimeout(run, 0);

interface Options {
  item: BaseItemDto;
  /** Series page: the season on screen and its name. */
  season?: { name: string; episodes: BaseItemDto[] };
  /** Film or episode page: version, audio, subtitles. */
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
  playbackGroups,
  source,
  groupItems,
  onRequestMore,
}: Options): { action: DetailAction; overlays: ReactNode } {
  const { t } = useTranslation();
  const router = useRouter();
  const isOffline = useOfflineMode();
  const { settings } = useSettings();
  const streamystats = useStreamystatsEnabled();
  const { showModal, afterModalClosed } = useGlobalModal();
  const { available: syncPlayAvailable } = useSyncPlay();
  const openSyncPlay = useSyncPlaySheet();
  const markSeason = useMarkAsPlayed(season?.episodes ?? []);
  const watchlistRef = useRef<WatchlistSheetRef>(null);
  const [open, setOpen] = useState(false);

  const watchlists = streamystats && !settings.hideWatchlistsTab;
  const groupIds = syncPlayQueueIds(groupItems ?? []);
  const entries = videoMenuEntries({
    item,
    offline: isOffline,
    hideRemoteSession: Boolean(settings.hideRemoteSessionButton),
    watchlists,
    remotePlayable: canPlayInRemoteSession(item),
    seasonEpisodes: season?.episodes,
    seerrRequest: Boolean(onRequestMore),
    watchTogether: syncPlayAvailable && groupIds.length > 0,
    fileDetails:
      settings.showTechnicalDetails && (source?.MediaStreams?.length ?? 0) > 0,
  });

  const run = useCallback(
    (entry: VideoMenuEntry) => {
      switch (entry) {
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
        case "requestMore":
          if (onRequestMore) afterMenu(onRequestMore);
          return;
        case "watchTogether":
          afterModalClosed(() =>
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
          afterModalClosed(() =>
            showModal(<PlayInRemoteSessionSheet item={item} />),
          );
          return;
        case "fileDetails":
          if (source) {
            afterModalClosed(() =>
              showModal(<FileDetailsSheet source={source} />),
            );
          }
          return;
      }
    },
    [
      item,
      router,
      markSeason,
      onRequestMore,
      source,
      groupItems,
      openSyncPlay,
      showModal,
      afterModalClosed,
    ],
  );

  const label = useCallback(
    (entry: VideoMenuEntry): string => {
      switch (entry) {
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
    </>
  );

  return { action, overlays };
}
