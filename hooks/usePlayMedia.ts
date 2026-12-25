import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useSetAtom, useStore } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { toast } from "sonner-native";
import {
  type PlayRequest,
  toDirectPlayerQuery,
} from "@/features/player/playRequest";
import { dropCastWait } from "@/features/remote/castWait";
import { chosenDeviceAtom } from "@/features/remote/playDevices";
import { useSendToDevice } from "@/features/remote/useSendToDevice";
import useRouter from "@/hooks/useAppRouter";
import { isNativePlayerPresented } from "@/modules/mpv-player";
import { useNativePlayer } from "@/providers/NativePlayerProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { isNativeChromeActive, useSettings } from "@/utils/atoms/settings";
import { shuffleQueueAtom } from "@/utils/atoms/shuffleQueue";
import { sleepTimerAtom } from "@/utils/atoms/sleepTimer";
import { liveTvBitrateRequest } from "@/utils/bitrate";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import {
  isPlayableItem,
  unplayableReasonKey,
} from "@/utils/jellyfin/media/isPlayableItem";
import { writeErrorLog } from "@/utils/log";
import { perfBegin } from "@/utils/perf/trace";
import { resetStillWatchingSession } from "@/utils/stillWatching";

interface PlayMediaOptions {
  /** Play all sets the queue right before playing. */
  preserveShuffleQueue?: boolean;
  /** The requested item selects the start index. */
  queueItemIds?: string[];
  /** Lets an unplayable item and Live TV (kept out of SyncPlay) be refused early. */
  item?: BaseItemDto | null;
  /** Plays on this phone, whichever device is chosen. */
  here?: boolean;
}

// Module level: the channel grid, the guide and the Play button each hold
// their own usePlayMedia, and any of them can replace the others.
let latestPlayRequest = 0;

/**
 * The one entry point for video playback, phone and TV: the presented native
 * player, else the JS player route. A native decline falls through to the
 * route, so a broken native path never blocks playback.
 */
export const usePlayMedia = () => {
  const router = useRouter();
  const { settings } = useSettings();
  const setShuffleQueue = useSetAtom(shuffleQueueAtom);
  const { presentFromRequest } = useNativePlayer();
  const syncPlay = useSyncPlay();
  const { t } = useTranslation();
  const store = useStore();
  const sendToDevice = useSendToDevice();

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  return useCallback(
    async (req: PlayRequest, options?: PlayMediaOptions): Promise<void> => {
      // No stream: the player would get a 400 and leave a dead screen.
      if (options?.item && !isPlayableItem(options.item)) {
        Alert.alert(t("player.error"), t(unplayableReasonKey(options.item)));
        return;
      }

      dropCastWait();
      const isLive = isLiveTvItem(options?.item);

      if (syncPlay.enabled) {
        if (req.offline || isLive) {
          Alert.alert(t("syncplay.title"), t("syncplay.online_video_only"));
          return;
        }
        try {
          // Already queued in the group: start it there, else replace the queue.
          const queued = options?.queueItemIds?.length
            ? undefined
            : syncPlay.playlist.find((entry) => entry.ItemId === req.itemId);
          if (queued) {
            await syncPlay.requestPlaylistItem(queued.PlaylistItemId);
            return;
          }
          const itemIds = options?.queueItemIds?.length
            ? options.queueItemIds
            : [req.itemId];
          await syncPlay.playItems(
            itemIds,
            Math.max(0, itemIds.indexOf(req.itemId)),
            req.playbackPositionTicks ?? 0,
          );
        } catch {
          Alert.alert(t("syncplay.title"), t("syncplay.errors.request_failed"));
        }
        return;
      }

      const device = store.get(chosenDeviceAtom);
      if (device && !req.offline && !options?.here) {
        setShuffleQueue(null);
        const sent = await sendToDevice(device, {
          itemId: req.itemId,
          item: options?.item ?? undefined,
          // Adafin there looks up where the viewer was; another app starts over.
          positionTicks:
            req.playbackPositionTicks ??
            (device.adafin
              ? undefined
              : options?.item?.UserData?.PlaybackPositionTicks),
          mediaSourceId: req.mediaSourceId,
          audioIndex: req.picked?.audio ? req.audioIndex : undefined,
          subtitleIndex: req.picked?.subtitle ? req.subtitleIndex : undefined,
        });
        // It takes one video, and goes on with the episode after it.
        if (sent && options?.preserveShuffleQueue)
          toast.info(t("play_on.one_only", { device: device.name }));
        return;
      }

      perfBegin("player.firstFrame", {
        resume: Boolean(req.playbackPositionTicks),
      });
      resetStillWatchingSession();
      store.set(sleepTimerAtom, null);
      if (!options?.preserveShuffleQueue) {
        setShuffleQueue(null);
      }

      const request = ++latestPlayRequest;
      // A tuner takes seconds: a viewer who went back meanwhile must not get a
      // player over wherever they went. Live only: the top shelf route replaces
      // itself with Home before it plays.
      const isCurrent = isLive ? () => mountedRef.current : undefined;
      if (
        isNativeChromeActive(settings) &&
        (await presentFromRequest(req, { isCurrent }))
      ) {
        return;
      }

      // A newer play owns the player, or the viewer left: not a decline.
      if (request !== latestPlayRequest || isCurrent?.() === false) return;

      // Never stack the JS route under a still-presented native player.
      if (isNativePlayerPresented()) {
        writeErrorLog(
          "Play request dropped: native player still presented after failed present",
        );
        return;
      }

      const routeReq: PlayRequest = {
        ...req,
        bitrateValue: liveTvBitrateRequest(options?.item, req.bitrateValue),
      };
      router.push(`/player/direct-player?${toDirectPlayerQuery(routeReq)}`);
    },
    [
      router,
      settings,
      setShuffleQueue,
      presentFromRequest,
      syncPlay,
      t,
      store,
      sendToDevice,
    ],
  );
};
