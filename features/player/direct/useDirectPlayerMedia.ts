import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform } from "react-native";
import { cachedPlayItem } from "@/features/player/cachedPlayItem";
import { resolveTrackIndexes } from "@/features/player/resolveTrackIndexes";
import { routeTrackSelection } from "@/features/player/routeTrackIndexes";
import { resolveStartTicks } from "@/features/player/sessionPosition";
import {
  SUBTITLES_OFF,
  toServerSubtitleIndex,
} from "@/features/player/subtitleIndex";
import useRouter from "@/hooks/useAppRouter";
import { useDownload } from "@/providers/DownloadProvider";
import type { DownloadedItem } from "@/providers/Downloads/types";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getActivePlayerType, useSettings } from "@/utils/atoms/settings";
import {
  liveTvBitrateRequest,
  parseBitrateParam,
  withDefaultBitrate,
} from "@/utils/bitrate";
import { isExpectedError } from "@/utils/errors";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { resolveMaxStreamingBitrate } from "@/utils/jellyfin/maxStreamingBitrate";
import { closeLiveStream } from "@/utils/jellyfin/media/closeLiveStream";
import { getStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import {
  isPlayableItem,
  unplayableReasonKey,
} from "@/utils/jellyfin/media/isPlayableItem";
import { writeErrorLog } from "@/utils/log";
import { generateDeviceProfile } from "@/utils/profiles/native";

// Its identity is the playback session: only a new negotiation replaces it.
export interface DirectStream {
  mediaSource: MediaSourceInfo;
  sessionId: string;
  url: string;
  requiredHttpHeaders?: Record<string, string>;
}

export interface DirectPlayerRoute {
  itemId: string;
  audioIndex: string;
  subtitleIndex: string;
  mediaSourceId: string;
  bitrateValue: string;
  offline: string;
  playbackPosition?: string;
}

/** What a new negotiation asks for in place of what the route named when it was opened. */
export interface StreamWishes {
  audioIndex?: number;
  subtitleIndex?: number;
  startTicks?: number;
}

const LOADING = { isLoading: true, isError: false };
const DONE = { isLoading: false, isError: false };
const FAILED = { isLoading: false, isError: true };

export const useDirectPlayerMedia = ({
  route,
  isPlaybackStoppedRef,
  setTracksReady,
  onNewItem,
}: {
  route: DirectPlayerRoute;
  isPlaybackStoppedRef: MutableRefObject<boolean>;
  setTracksReady: (ready: boolean) => void;
  onNewItem: () => void;
}) => {
  const { itemId, mediaSourceId } = route;
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const queryClient = useQueryClient();
  const router = useRouter();
  const { t } = useTranslation();
  const { settings } = useSettings();
  const downloads = useDownload();
  const offline = route.offline === "true";

  const [item, setItem] = useState<BaseItemDto | null>(null);
  const [downloadedItem, setDownloadedItem] = useState<DownloadedItem | null>(
    null,
  );
  const [itemStatus, setItemStatus] = useState(LOADING);
  const [stream, setStream] = useState<DirectStream | null>(null);
  const [streamStatus, setStreamStatus] = useState(LOADING);
  // What went wrong, in words for the viewer, where more is known than that.
  const [failure, setFailure] = useState<string | null>(null);
  const refetchStreamRef = useRef<
    ((wishes?: StreamWishes) => Promise<DirectStream | null>) | null
  >(null);

  // A route with no quality (a remote Play, a Top Shelf tile) plays at the default.
  const bitrateValue = withDefaultBitrate(
    parseBitrateParam(route.bitrateValue),
    settings.defaultBitrate,
  );
  // Live TV with no quality in its route plays uncapped.
  const effectiveBitrateValue = withDefaultBitrate(
    liveTvBitrateRequest(item, parseBitrateParam(route.bitrateValue)),
    settings.defaultBitrate,
  );
  const startTicks = useMemo(
    () =>
      resolveStartTicks(
        route.playbackPosition,
        item?.UserData?.PlaybackPositionTicks,
      ),
    [route.playbackPosition, item?.UserData?.PlaybackPositionTicks],
  );
  const asked = routeTrackSelection({
    audioIndex: route.audioIndex,
    subtitleIndex: route.subtitleIndex,
    offline,
    downloaded: downloadedItem?.userData,
  });
  // Play on Home, on an episode's card and from another device names no tracks:
  // they are the viewer's usual ones, not "off".
  const { audioIndex, subtitleIndex } = useMemo(
    () =>
      item && item.Id === itemId
        ? resolveTrackIndexes({
            item,
            settings,
            offline,
            downloaded: downloadedItem?.userData,
            requested: { ...asked, mediaSourceId: mediaSourceId || undefined },
          })
        : { ...asked, subtitleIndex: asked.subtitleIndex ?? SUBTITLES_OFF },
    [
      item,
      itemId,
      settings,
      offline,
      downloadedItem?.userData,
      asked.audioIndex,
      asked.subtitleIndex,
      mediaSourceId,
    ],
  );
  // The player's menus and the next episode read the tracks from the route.
  const unnamed =
    !offline &&
    item?.Id === itemId &&
    (asked.subtitleIndex === undefined ||
      (asked.audioIndex === undefined && audioIndex !== undefined));
  useEffect(() => {
    if (!unnamed) return;
    router.setParams({
      audioIndex: audioIndex?.toString() ?? "",
      subtitleIndex: subtitleIndex.toString(),
    });
  }, [unnamed, itemId, audioIndex, subtitleIndex]);

  useEffect(() => {
    if (!itemId) return;
    const fetchItem = async () => {
      setItemStatus(LOADING);
      try {
        let fetched: BaseItemDto | null = null;
        if (offline && !Platform.isTV) {
          const data = downloads.getDownloadedItemById(itemId);
          if (data) {
            fetched = data.item as BaseItemDto;
            setDownloadedItem(data);
          }
        } else {
          if (!api) {
            setItemStatus(DONE);
            return;
          }
          fetched =
            cachedPlayItem(queryClient, itemId) ??
            (await getLibraryApi(api).getItem({ itemId, userId: user?.Id }))
              .data;
        }
        setItem(fetched);
        setItemStatus(DONE);
      } catch (error) {
        writeErrorLog("Failed to fetch item for player", error);
        setItemStatus(FAILED);
      }
    };
    setItem(null);
    setDownloadedItem(null);
    setTracksReady(false);
    setStream(null);
    onNewItem();
    fetchItem();
  }, [itemId, offline, api, user?.Id, queryClient]);

  // An unclosed live stream fills the tuner limit. The stop report does not name
  // it: a channel's stream is shared, and a second release cuts it for others.
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  }, [api]);
  const releaseLiveStream = useCallback(
    (liveStreamId: string | null) => {
      if (!liveStreamId || !apiRef.current || offline) return;
      closeLiveStream(apiRef.current, liveStreamId).catch(() => {});
    },
    [offline],
  );
  // Keyed on the stream: a channel keeps its id across negotiations and the server counts each.
  const releasedStreamRef = useRef<DirectStream | null>(null);
  const releaseStream = useCallback(
    (negotiated: DirectStream | null) => {
      if (!negotiated || releasedStreamRef.current === negotiated) return;
      releasedStreamRef.current = negotiated;
      releaseLiveStream(negotiated.mediaSource?.LiveStreamId ?? null);
    },
    [releaseLiveStream],
  );
  useEffect(() => () => releaseStream(stream), [stream, releaseStream]);

  useEffect(() => {
    // False once left or re-run: Auto's measure can hold this run for seconds.
    let current = true;
    const abandoned = () => !current || isPlaybackStoppedRef.current;
    const fetchStream = async (
      wishes?: StreamWishes,
    ): Promise<DirectStream | null> => {
      if (isPlaybackStoppedRef.current) return null;
      setStreamStatus(LOADING);
      setFailure(null);
      const tellFailure = (key: string) => {
        // The TV has no error page to put it on.
        if (Platform.isTV) Alert.alert(t("player.error"), t(key));
        setFailure(t(key));
      };
      const fail = (message: string | null) => {
        if (message) writeErrorLog(message, null);
        setStreamStatus(FAILED);
        return null;
      };
      try {
        if (!item?.Id || item.Id !== itemId) {
          setStreamStatus(DONE);
          return null;
        }
        let result: DirectStream | null = null;
        if (offline && downloadedItem?.mediaSource) {
          result = {
            mediaSource: downloadedItem.mediaSource,
            sessionId: "",
            url: downloadedItem.videoFilePath,
          };
        } else {
          if (!api || !user?.Id) return fail(null);
          const maxStreamingBitrate = await resolveMaxStreamingBitrate(
            api,
            effectiveBitrateValue,
            autoBitrateOptions(settings),
          );
          if (abandoned()) return null;
          const res = await getStreamUrl({
            api,
            item,
            startTimeTicks: wishes?.startTicks ?? startTicks,
            userId: user.Id,
            audioStreamIndex: wishes?.audioIndex ?? audioIndex,
            maxStreamingBitrate,
            mediaSourceId,
            // A subtitle saved on the device is no server stream: the player adds its file.
            subtitleStreamIndex: toServerSubtitleIndex(
              wishes?.subtitleIndex ?? subtitleIndex,
            ),
            deviceProfile: generateDeviceProfile({
              player: getActivePlayerType(settings),
              audioMode: settings.audioTranscodeMode,
            }),
            player: getActivePlayerType(settings),
          });
          if (abandoned()) {
            // Nothing else closes it. After a Stop the loader stays up, or the player mounts again.
            releaseLiveStream(res?.mediaSource?.LiveStreamId ?? null);
            return null;
          }
          if (!res) return fail("getStreamUrl returned no stream");
          const { mediaSource, sessionId, url, requiredHttpHeaders } = res;
          if (!sessionId || !mediaSource || !url) {
            tellFailure("player.error_no_stream");
            return fail("Stream response incomplete");
          }
          result = { mediaSource, sessionId, url, requiredHttpHeaders };
        }
        setTracksReady(false);
        setStream(result);
        setStreamStatus(DONE);
        return result;
      } catch (error) {
        if (abandoned()) return null;
        writeErrorLog("Failed to fetch stream", error);
        // A declined stream, or nothing to play (a deep link to a Book or a Season).
        if (isExpectedError(error)) {
          tellFailure(
            item && !isPlayableItem(item)
              ? unplayableReasonKey(item)
              : "player.error_no_stream",
          );
        }
        setStreamStatus(FAILED);
        return null;
      }
    };
    refetchStreamRef.current = fetchStream;
    fetchStream();
    return () => {
      current = false;
    };
  }, [
    itemId,
    mediaSourceId,
    effectiveBitrateValue,
    api,
    item,
    user?.Id,
    downloadedItem,
    offline,
  ]);

  return {
    offline,
    item,
    downloadedItem,
    itemStatus,
    stream,
    setStream,
    streamStatus,
    failure,
    refetchStreamRef,
    releaseStream,
    bitrateValue,
    effectiveBitrateValue,
    startTicks,
    audioIndex,
    subtitleIndex,
  };
};
