import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { useEffect } from "react";
import {
  AUTO_BITRATE_VALUE,
  BITRATE_AHEAD_DELAY_MS,
} from "@/constants/Bitrate";
import { useAppActive } from "@/hooks/useAppActive";
import { processesAtom } from "@/providers/DownloadProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { effectiveSettingsAtom } from "@/utils/atoms/settings";
import { withDefaultBitrate } from "@/utils/bitrate";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { detectBitrate } from "@/utils/jellyfin/bitrateTest";
import { isMeteredNetwork } from "@/utils/meteredNetwork";
import { useIsVideoSessionOpen } from "@/utils/videoSession";

/**
 * Measures the link for Auto quality while the app is quiet, so the first Play
 * of an evening doesn't wait for it. Only what a Play would measure anyway, and
 * never on a metered network or beside a video or a download.
 */
export const useBitrateAhead = () => {
  const store = useStore();
  const queryClient = useQueryClient();
  const api = useAtomValue(apiAtom);
  const active = useAppActive();
  const videoOpen = useIsVideoSessionOpen();

  useEffect(() => {
    if (!api?.accessToken || !active || videoOpen) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const measure = async () => {
      if (queryClient.isFetching() > 0 || store.get(processesAtom).length > 0) {
        wait();
        return;
      }
      const network = await NetInfo.fetch();
      if (stopped) return;
      const settings = store.get(effectiveSettingsAtom);
      if (
        network.isConnected !== true ||
        isMeteredNetwork(network) ||
        withDefaultBitrate(undefined, settings.defaultBitrate) !==
          AUTO_BITRATE_VALUE
      ) {
        return;
      }
      // Kept with the detection, and Play copes with it as before.
      await detectBitrate(api, false, autoBitrateOptions(settings)).catch(
        () => {},
      );
    };
    const wait = () => {
      timer = setTimeout(() => void measure(), BITRATE_AHEAD_DELAY_MS);
    };
    wait();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [api, active, videoOpen, store, queryClient]);
};
