import {
  type BaseItemDto,
  PlayCommand,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { AppState } from "react-native";
import { toast } from "sonner-native";
import { apiAtom } from "@/utils/atoms/api";
import { writeErrorLog } from "@/utils/log";
import {
  closeMovedPlayback,
  leaveVideo,
  readLocalPlayback,
} from "./localPlayback";
import {
  chosenDeviceIdAtom,
  type LeftVideo,
  leftVideoAtom,
  type PlayDevice,
  START_MS,
  startingAtom,
} from "./playDevices";
import {
  remoteSnapshotAtom,
  sentToSessionAtom,
  sessionsLiveAtom,
  stoppedSessionAtom,
} from "./remoteAtoms";

/** One at a time: a second tap would start it over. */
let moving = false;
/** Ends the wait for the last thing sent: only that one can still fail to start. */
let stopWaiting = () => {};

interface SentVideo {
  itemId: string;
  /** For the bar, until the device says what it plays. */
  item?: BaseItemDto;
  /** Nothing: where the viewer was, as the device has it. */
  positionTicks?: number;
  mediaSourceId?: string;
  audioIndex?: number;
  subtitleIndex?: number;
  /** One that was playing here: offered again when the device doesn't start it. */
  moved?: LeftVideo;
}

/** Plays something on another device, and says so. False when it didn't get there. */
export const useSendToDevice = () => {
  const { t } = useTranslation();
  const store = useStore();
  const api = useAtomValue(apiAtom);

  return useCallback(
    async (
      { sessionId, name }: Pick<PlayDevice, "sessionId" | "name">,
      video: SentVideo,
    ): Promise<boolean> => {
      if (!api) return false;
      try {
        await getSessionApi(api).play({
          sessionId,
          itemIds: [video.itemId],
          playCommand: PlayCommand.PlayNow,
          startPositionTicks: video.positionTicks,
          mediaSourceId: video.mediaSourceId,
          audioStreamIndex: video.audioIndex,
          subtitleStreamIndex: video.subtitleIndex,
        });
        // The remote comes up for it as soon as it plays.
        store.set(sentToSessionAtom, sessionId);
        store.set(stoppedSessionAtom, null);
        store.set(leftVideoAtom, null);
        const { item } = video;
        // The bar says it, unless the TV's own is there already.
        if (item && !store.get(remoteSnapshotAtom)) {
          store.set(startingAtom, {
            item,
            deviceName: name,
            positionTicks:
              video.positionTicks ?? item.UserData?.PlaybackPositionTicks ?? 0,
            at: Date.now(),
          });
        } else toast.success(t("home.sessions.sent_to", { device: name }));
        stopWaiting();
        const shows = () =>
          store.get(remoteSnapshotAtom)?.session.Id === sessionId;
        if (shows()) return true;
        const timer = setTimeout(() => {
          stopWaiting();
          if (
            store.get(sentToSessionAtom) !== sessionId ||
            !store.get(sessionsLiveAtom) ||
            readLocalPlayback() ||
            AppState.currentState !== "active"
          )
            return;
          store.set(chosenDeviceIdAtom, null);
          toast.error(t("play_on.not_started", { device: name }));
          if (video.moved) leaveVideo(video.moved);
        }, START_MS);
        // Once seen there it did start, also when somebody closes it soon after.
        const unsubscribe = store.sub(remoteSnapshotAtom, () => {
          if (shows()) stopWaiting();
        });
        stopWaiting = () => {
          clearTimeout(timer);
          unsubscribe();
        };
        return true;
      } catch (error) {
        writeErrorLog("Sending a video to another device failed", error);
        toast.error(t("common.something_went_wrong"));
        return false;
      }
    },
    [api, store, t],
  );
};

/** Moves a video to another device: the one playing here, or one just closed. */
export const useMoveToDevice = () => {
  const store = useStore();
  const send = useSendToDevice();
  return useCallback(
    async (device: PlayDevice, video: LeftVideo | null) => {
      const itemId = video?.item.Id;
      if (!itemId || moving) return false;
      moving = true;
      const moved = await send(device, {
        itemId,
        item: video.item,
        positionTicks: Math.round(video.positionTicks),
        mediaSourceId: video.mediaSourceId,
        audioIndex: video.audioIndex,
        subtitleIndex: video.subtitleIndex,
        moved: video,
      });
      moving = false;
      // Only now: when it doesn't get there, it goes on here.
      if (moved && readLocalPlayback()?.item.Id === itemId)
        closeMovedPlayback(itemId);
      // What plays next goes there too, as after any choice of a TV.
      if (moved) {
        store.set(chosenDeviceIdAtom, device.deviceId);
      }
      return moved;
    },
    [send, store],
  );
};
