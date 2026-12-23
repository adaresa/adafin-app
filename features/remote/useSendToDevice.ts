import { PlayCommand } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { apiAtom } from "@/utils/atoms/api";
import { writeErrorLog } from "@/utils/log";
import { closeMovedPlayback, readLocalPlayback } from "./localPlayback";
import { type LeftVideo, leftVideoAtom, type PlayDevice } from "./playDevices";
import { sentToSessionAtom, stoppedSessionAtom } from "./remoteAtoms";

interface SentVideo {
  itemId: string;
  /** Nothing: where the viewer was, as the device has it. */
  positionTicks?: number;
  mediaSourceId?: string;
  audioIndex?: number;
  subtitleIndex?: number;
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
        toast.success(t("home.sessions.sent_to", { device: name }));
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
  const send = useSendToDevice();
  return useCallback(
    async (device: PlayDevice, video: LeftVideo | null) => {
      const itemId = video?.item.Id;
      if (!itemId) return false;
      const moved = await send(device, {
        itemId,
        positionTicks: Math.round(video.positionTicks),
        mediaSourceId: video.mediaSourceId,
        audioIndex: video.audioIndex,
        subtitleIndex: video.subtitleIndex,
      });
      // Only now: when it doesn't get there, it goes on here.
      if (moved && readLocalPlayback()?.item.Id === itemId)
        closeMovedPlayback(itemId);
      return moved;
    },
    [send],
  );
};
