import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { Platform } from "react-native";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { episodeLine } from "@/features/player/episodeLine";
import { warmUpcomingSubtitles } from "@/features/player/warmUpcomingSubtitles";
import {
  type NativePlayerEpisodeListItem,
  type NativePlayerNextEpisode,
  type NativePlayerSegment,
  type NativePlayerSegmentType,
  updateNativePlayerEpisodeList,
  updateNativePlayerSegments,
} from "@/modules/mpv-player";
import type { useDownload } from "@/providers/DownloadProvider";
import type { MediaTimeSegment } from "@/providers/Downloads/types";
import {
  getActivePlayerType,
  type SegmentSkipMode,
} from "@/utils/atoms/settings";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { getPlayingRunTimeTicks } from "@/utils/jellyfin/mediaSourceVersion";
import { episodePosition } from "@/utils/media/format";
import { generateDeviceProfile } from "@/utils/profiles/native";
import {
  fetchAndParseSegments,
  getSegmentsForItem,
  type SegmentBuckets,
} from "@/utils/segments";
import {
  decideStillWatchingOnce,
  isStillWatchingDueAtEnd,
} from "@/utils/stillWatching";
import { ticksToMs } from "@/utils/time";
import {
  type NativePlayerCore,
  type NativeSession,
  tracksForNext,
} from "./session";

const posterUrl = (core: NativePlayerCore, item: BaseItemDto) =>
  getItemImageUrl(core.apiRef.current, item, "primary", {
    width: 300,
    pixels: true,
  }) ?? undefined;

export const pushSegments = async (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  try {
    const api = core.apiRef.current;
    let segments: SegmentBuckets;
    if (session.offline && session.downloadedItem) {
      segments = getSegmentsForItem(session.downloadedItem);
    } else if (api && session.item.Id) {
      segments = await fetchAndParseSegments(session.item.Id, api);
    } else {
      return;
    }
    if (core.sessionRef.current !== session) return;
    // Native takes the first segment holding the playhead: this order is the overlap priority.
    const settings = core.settingsRef.current;
    const buckets: Array<
      [NativePlayerSegmentType, MediaTimeSegment[], SegmentSkipMode]
    > = [
      [
        "Commercial",
        segments.commercialSegments,
        settings?.skipCommercial ?? "ask",
      ],
      ["Recap", segments.recapSegments, settings?.skipRecap ?? "ask"],
      ["Intro", segments.introSegments, settings?.skipIntro ?? "ask"],
      ["Preview", segments.previewSegments, settings?.skipPreview ?? "ask"],
      ["Outro", segments.creditSegments, settings?.skipOutro ?? "ask"],
    ];
    const mapped: NativePlayerSegment[] = buckets.flatMap(
      ([type, bucket, skipMode]) =>
        skipMode === "none"
          ? []
          : bucket.map((s) => ({
              type,
              startSec: s.startTime,
              endSec: s.endTime,
              skipMode,
            })),
    );
    await updateNativePlayerSegments(mapped);
  } catch {
    // Segments never fail playback.
  }
};

// Resolved as playAdjacentItem will resolve the swap; mpv fetches its own.
const warmNextSubtitles = (
  core: NativePlayerCore,
  session: NativeSession,
  next: BaseItemDto,
) => {
  const api = core.apiRef.current;
  const settings = core.settingsRef.current;
  if (
    !api ||
    session.offline ||
    core.syncRef.current.enabled ||
    getActivePlayerType(settings) !== "exoplayer" ||
    !next.Id ||
    core.warmedSubtitleItemIds.has(next.Id)
  ) {
    return;
  }
  const nextId = next.Id;
  core.warmedSubtitleItemIds.add(nextId);
  const nextSettings = tracksForNext(core, session, next);
  void warmUpcomingSubtitles({
    api,
    item: next,
    userId: core.userRef.current?.Id,
    mediaSourceId: nextSettings.mediaSource?.Id,
    audioStreamIndex: nextSettings.audioIndex,
    subtitleStreamIndex: nextSettings.subtitleIndex,
    maxStreamingBitrate: session.maxStreamingBitrate,
    deviceProfile: generateDeviceProfile({
      player: getActivePlayerType(settings),
      audioMode: settings?.audioTranscodeMode,
    }),
    player: getActivePlayerType(settings),
  }).then((complete) => {
    // A sidecar still off disk: the next push tries again.
    if (!complete) core.warmedSubtitleItemIds.delete(nextId);
  });
};

export const buildNextEpisodePayload = (
  core: NativePlayerCore,
  session: NativeSession,
  next: BaseItemDto,
): NativePlayerNextEpisode => {
  const settings = core.settingsRef.current;
  const autoplayWanted = settings?.autoPlayNextEpisode ?? false;
  warmNextSubtitles(core, session, next);
  // The native chrome reports no touches, so only the episode count can trip it.
  const stillWatchingRequired =
    autoplayWanted &&
    decideStillWatchingOnce(session.item.Id ?? "", () =>
      isStillWatchingDueAtEnd({
        preset: settings?.stillWatchingPreset,
        remainingMs:
          ticksToMs(
            getPlayingRunTimeTicks(session.item, session.stream.mediaSource),
          ) - session.positionMs,
        tracksInput: false,
      }),
    );
  return {
    itemId: next.Id ?? "",
    title: next.Name ?? "",
    // A phone's card is small, and the series is the one being watched.
    subtitle: Platform.isTV
      ? episodeLine(core.env.current.t, next)
      : episodePosition(
          core.env.current.t,
          next.ParentIndexNumber,
          next.IndexNumber,
        ),
    imageUrl: posterUrl(core, next),
    countdownSeconds:
      autoplayWanted && !stillWatchingRequired
        ? NEXT_EPISODE_COUNTDOWN_MS / 1000
        : 0,
    stillWatchingRequired,
  };
};

export const pushEpisodeList = async (
  core: NativePlayerCore,
  session: NativeSession,
  downloads: ReturnType<typeof useDownload>,
) => {
  const item = session.item;
  if (item.Type !== "Episode" || !item.SeriesId) {
    await updateNativePlayerEpisodeList([]);
    return;
  }
  try {
    let episodes: BaseItemDto[] = [];
    if (session.offline) {
      episodes = (downloads.getDownloadedItems() ?? [])
        .filter((d) => d.item.SeriesId === item.SeriesId)
        .map((d) => d.item as BaseItemDto)
        .sort(
          (a, b) =>
            (a.ParentIndexNumber ?? 0) - (b.ParentIndexNumber ?? 0) ||
            (a.IndexNumber ?? 0) - (b.IndexNumber ?? 0),
        );
    } else if (core.apiRef.current) {
      const res = await getShowApi(core.apiRef.current).getEpisodes({
        seriesId: item.SeriesId,
        seasonId: item.SeasonId ?? undefined,
        userId: core.userRef.current?.Id,
      });
      episodes = res.data.Items ?? [];
    }
    if (core.sessionRef.current !== session) return;
    const mapped: NativePlayerEpisodeListItem[] = episodes
      .filter((ep) => ep.LocationType !== "Virtual")
      .map((ep) => ({
        itemId: ep.Id ?? "",
        title: ep.Name ?? "",
        indexNumber: ep.IndexNumber ?? undefined,
        imageUrl: posterUrl(core, ep),
        // Jellyfin clears the percentage of a finished one: a full bar, not none.
        progressPercent:
          ep.UserData?.PlayedPercentage || (ep.UserData?.Played ? 100 : 0),
        isCurrent: ep.Id === item.Id,
      }));
    await updateNativePlayerEpisodeList(mapped);
  } catch {
    // The episode list never fails playback.
  }
};
