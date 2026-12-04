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
import { resolveRouteTrackIndexes } from "@/features/player/routeTrackIndexes";
import { resolveStartTicks } from "@/features/player/sessionPosition";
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
import { isPlayableItem } from "@/utils/jellyfin/media/isPlayableItem";
import { writeErrorLog } from "@/utils/log";
import { generateDeviceProfile } from "@/utils/profiles/native";

/** One negotiation. Its identity is the playback session: only a new negotiation replaces it. */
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
  /** Ticks. */
  playbackPosition?: string;
}

const LOADING = { isLoading: true, isError: false };
const DONE = { isLoading: false, isError: false };
const FAILED = { isLoading: false, isError: true };

/**
 * The JS player's data: the route's item, its download, and the negotiated
 * stream, whose live stream reference it gives back.
 */
export const useDirectPlayerMedia = ({
  route,
  isPlaybackStoppedRef,
  setTracksReady,
  onNewItem,
}: {
  route: DirectPlayerRoute;
  isPlaybackStoppedRef: MutableRefObject<boolean>;
  setTracksReady: (ready: boolean) => void;
  /** Scopes per-item page state to the incoming item. */
  onNewItem: () => void;
}) => {
  const { itemId, mediaSourceId } = route;
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const queryClient = useQueryClient();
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
  const refetchStreamRef = useRef<(() => Promise<DirectStream | null>) | null>(
    null,
  );

  // A route with no quality (a remote Play, a Top Shelf tile) plays at the
  // default; Auto stays Auto, measured again for each stream.
  const bitrateValue = withDefaultBitrate(
    parseBitrateParam(route.bitrateValue),
    settings.defaultBitrate,
  );
  // Live TV with no quality in its route plays uncapped. Only a swap of the
  // same item carries it.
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
  const { audioIndex, subtitleIndex } = resolveRouteTrackIndexes({
    audioIndex: route.audioIndex,
    subtitleIndex: route.subtitleIndex,
    offline,
    downloaded: downloadedItem?.userData,
  });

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
    // The loader stays up until the new stream resolves: no stale frame.
    setTracksReady(false);
    setStream(null);
    onNewItem();
    fetchItem();
  }, [itemId, offline, api, user?.Id, queryClient]);

  // Live TV opens a server-side live stream; one never closed fills the
  // tuner limit. The stop report does not name it: a channel's stream is
  // shared, and a second release cuts it for others.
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
  // Once per negotiation, keyed on the stream: a channel keeps its id across
  // negotiations and the server counts each. stop() or this cleanup,
  // whichever comes first.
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
    const fetchStream = async (): Promise<DirectStream | null> => {
      // A remote Stop can leave the page up: it negotiates nothing more.
      if (isPlaybackStoppedRef.current) return null;
      setStreamStatus(LOADING);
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
            startTimeTicks: startTicks,
            userId: user.Id,
            audioStreamIndex: audioIndex,
            maxStreamingBitrate,
            mediaSourceId,
            subtitleStreamIndex: subtitleIndex,
            // The profile of the player that renders it.
            deviceProfile: generateDeviceProfile({
              player: getActivePlayerType(settings),
              audioMode: settings.audioTranscodeMode,
            }),
          });
          if (abandoned()) {
            // Opened for a page that is gone or stopped: nothing else closes
            // it. After a Stop the loader stays up, or the player mounts again.
            releaseLiveStream(res?.mediaSource?.LiveStreamId ?? null);
            return null;
          }
          if (!res) return fail("getStreamUrl returned no stream");
          const { mediaSource, sessionId, url, requiredHttpHeaders } = res;
          if (!sessionId || !mediaSource || !url) {
            Alert.alert(
              t("player.error"),
              t("player.failed_to_get_stream_url"),
            );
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
        // The server declined, or the item has nothing to play (a deep link
        // to a Book or a Season): say so.
        if (isExpectedError(error)) {
          Alert.alert(
            t("player.error"),
            item && !isPlayableItem(item)
              ? t("player.unsupported_item_type")
              : t("player.failed_to_get_stream_url"),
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
    refetchStreamRef,
    releaseStream,
    bitrateValue,
    effectiveBitrateValue,
    startTicks,
    audioIndex,
    subtitleIndex,
  };
};
