import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import {
  RECEIVER_LOAD_TIMEOUT_MS,
  RECEIVER_MAX_QUEUE_ITEMS,
} from "@/constants/Cast";
import {
  castToJellyfinReceiver,
  currentReceiverName,
  queueWindow,
  receiverNameFor,
} from "@/features/casting/jellyfinReceiver";
import { castNotStartedMessage } from "@/features/casting/receiverLoadErrorMessage";
import {
  CastState,
  PlayServicesState,
  playServicesState,
  showExpandedControls,
  showPlayServicesErrorDialog,
  useCastClient,
  useCastDevice,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { writeErrorLog } from "@/utils/log";

interface UseMusicCastOptions {
  api: Api | null;
  userId: string | undefined;
}

interface CastQueueOptions {
  queue: BaseItemDto[];
  startIndex: number;
  /** Where the first track starts, in ticks: a paused queue goes on from there. */
  startPositionTicks?: number;
  /** True once the cast is out of date (the account switched): checked after each wait. */
  isStale?: () => boolean;
}

export const useMusicCast = ({ api, userId }: UseMusicCastOptions) => {
  const { t } = useTranslation();
  const client = useCastClient();
  const castState = useCastState();
  const castDeviceName = receiverNameFor(useCastDevice());

  const isConnected = castState === CastState.CONNECTED;

  /** The receiver keeps the queue and moves through it on its own. */
  const castQueue = useCallback(
    async ({
      queue,
      startIndex,
      startPositionTicks,
      isStale,
    }: CastQueueOptions): Promise<boolean> => {
      if (!client || !api || !userId) {
        console.warn("Cannot cast: missing client, api, or userId");
        return false;
      }

      try {
        const state = playServicesState();
        if (state && state !== PlayServicesState.SUCCESS) {
          showPlayServicesErrorDialog(state);
          return false;
        }

        // The receiver loads each track itself, so bare ids go; the cap guards the 64 KB message limit.
        const queueToSend = queueWindow(
          queue,
          startIndex,
          RECEIVER_MAX_QUEUE_ITEMS,
        );

        // Auto-cast fires before the device hook resolves, so the name is read from the session.
        const receiverName = (await currentReceiverName()) ?? castDeviceName;
        if (isStale?.()) return false;

        const outcome = await castToJellyfinReceiver(
          client,
          { api, userId, receiverName },
          startPositionTicks
            ? { ...queueToSend, startPositionTicks }
            : queueToSend,
          RECEIVER_LOAD_TIMEOUT_MS,
          isStale,
        );

        const notStarted = castNotStartedMessage(t, outcome);
        if (notStarted) {
          writeErrorLog("Chromecast did not start the music queue", outcome);
          Alert.alert(t("player.client_error"), notStarted);
          return false;
        }
        if (outcome.status !== "loaded") return false;

        showExpandedControls();
        return true;
      } catch (error) {
        writeErrorLog("Casting music queue failed", error);
        // The caller does not wait, so nothing else would tell the user the queue never reached the TV.
        Alert.alert(
          t("player.client_error"),
          t("player.chromecast_playback_failed"),
        );
        return false;
      }
    },
    [client, api, userId, castDeviceName, t],
  );

  const castTrack = useCallback(
    async (track: BaseItemDto): Promise<boolean> => {
      return castQueue({ queue: [track], startIndex: 0 });
    },
    [castQueue],
  );

  const stopCasting = useCallback(async () => {
    if (client) {
      await client.stop();
    }
  }, [client]);

  return {
    client,
    isConnected,
    castState,
    castQueue,
    castTrack,
    stopCasting,
  };
};
