import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import {
  detectBitrate,
  ensureNetworkKnown,
  lastDetection,
} from "@/utils/jellyfin/bitrateTest";

/** Auto quality's current bitrate (or why it failed) and an on-demand measure. */
export const useAutoBitrateMeasure = () => {
  const api = useAtomValue(apiAtom);
  const { settings } = useSettings();
  const [measuring, setMeasuring] = useState(false);
  // The detections live outside React: a finished measure re-renders by hand.
  const [, measured] = useReducer((count: number) => count + 1, 0);
  const ratio = settings?.autoBitrateRatio;
  const ttlMinutes = settings?.autoBitrateTtlMinutes;
  const floor = settings?.autoBitrateInNetworkMin;
  const options = useMemo(
    () =>
      autoBitrateOptions({
        autoBitrateRatio: ratio,
        autoBitrateTtlMinutes: ttlMinutes,
        autoBitrateInNetworkMin: floor,
      }),
    [ratio, ttlMinutes, floor],
  );

  // Per network, kept across launches: shown once NetInfo knows the network.
  useEffect(() => {
    let mounted = true;
    void ensureNetworkKnown().then(() => {
      if (mounted) measured();
    });
    return () => {
      mounted = false;
    };
  }, []);

  const measure = useCallback(async () => {
    if (!api) return;
    setMeasuring(true);
    try {
      await detectBitrate(api, true, options);
    } catch {
      // Kept with the detection, which the last measure reads back.
    } finally {
      setMeasuring(false);
      measured();
    }
  }, [api, options]);

  return {
    last: api ? lastDetection(api, options) : {},
    measuring,
    measure,
  };
};
