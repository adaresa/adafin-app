import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { TRANSCODE_PROGRESS_POLL_INTERVAL } from "@/constants/Playback";
import { apiAtom } from "@/providers/JellyfinProvider";
import {
  describeTranscodingProgress,
  pickTranscodingInfo,
  type TranscodingProgress,
} from "@/utils/jellyfin/transcodingProgress";

/**
 * The server's progress on this device's transcode, polled while `enabled`,
 * from the device's own session. `itemId` only keys the answer, so the next
 * episode starts empty.
 */
export const useTranscodingProgress = (
  enabled: boolean,
  itemId?: string | null,
): TranscodingProgress | null => {
  const api = useAtomValue(apiAtom);
  const deviceId = api?.deviceInfo.id;

  const { data } = useQuery({
    queryKey: ["transcoding-progress", deviceId, itemId],
    queryFn: async () => {
      if (!api) return null;
      const response = await getSessionApi(api).getSessions({ deviceId });
      return describeTranscodingProgress(pickTranscodingInfo(response.data));
    },
    enabled: enabled && !!api && !!deviceId,
    refetchInterval: TRANSCODE_PROGRESS_POLL_INTERVAL,
    retry: false,
    // Never opens on the last transcode's numbers, nor reaches the persisted cache.
    gcTime: 0,
  });

  return enabled ? (data ?? null) : null;
};
