import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useGlobalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useRef, useState } from "react";
import { prefetchServerImage } from "@/components/common/ServerImage";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom } from "@/providers/JellyfinProvider";
import { ticksToMs } from "@/utils/time";
import {
  generateTrickplayUrl,
  getTrickplayInfo,
  type TrickplayInfo,
} from "@/utils/trickplay";

interface TrickplayUrl {
  x: number;
  y: number;
  url: string;
}

/** @param mediaSourceId The playing version, see getTrickplayInfo. */
export const useTrickplay = (
  item: BaseItemDto,
  mediaSourceId?: string | null,
) => {
  const api = useAtomValue(apiAtom);
  const { getDownloadedItemById } = useDownload();
  const [trickPlayUrl, setTrickPlayUrl] = useState<TrickplayUrl | null>(null);
  const lastCalculationTime = useRef(0);
  const throttleDelay = 200;
  const isOffline = useGlobalSearchParams().offline === "true";
  const trickplayInfo = useMemo(
    () => getTrickplayInfo(item, mediaSourceId),
    [item, mediaSourceId],
  );

  /** The downloaded sheet when the item is downloaded, else the server's. */
  const getTrickplayUrl = useCallback(
    (item: BaseItemDto, sheetIndex: number) => {
      const downloadedItem = getDownloadedItemById(item.Id!);
      if (isOffline && downloadedItem?.trickPlayData?.path) {
        return `${downloadedItem.trickPlayData.path}${sheetIndex}.jpg`;
      }
      return generateTrickplayUrl(item, sheetIndex, api, mediaSourceId);
    },
    [trickplayInfo, isOffline, getDownloadedItemById, api, mediaSourceId],
  );

  /**
   * The sheets around a position. Not all of them at once: each is a big
   * picture that Android decodes whole, and at the start of a video they took
   * the network and the memory the video needs.
   */
  const prefetched = useRef(new Set<string>());
  const prefetchSheets = useCallback(
    (around: number) => {
      if (!trickplayInfo || !item.Id) return;
      for (const index of [around, around + 1, around - 1]) {
        if (index < 0 || index >= trickplayInfo.totalImageSheets) continue;
        const url = getTrickplayUrl(item, index);
        if (!url || prefetched.current.has(url)) continue;
        prefetched.current.add(url);
        prefetchServerImage(url, api?.basePath, "disk")
          .catch(() => false)
          .then((loaded) => {
            if (!loaded) prefetched.current.delete(url);
          });
      }
    },
    [trickplayInfo, item, getTrickplayUrl, api?.basePath],
  );

  const prefetchTrickplayAt = useCallback(
    (progress: number) => {
      if (!trickplayInfo) return;
      prefetchSheets(
        calculateTrickplayTile(progress, trickplayInfo).sheetIndex,
      );
    },
    [trickplayInfo, prefetchSheets],
  );

  const calculateTrickplayUrl = useCallback(
    (progress: number) => {
      const now = Date.now();
      if (
        !trickplayInfo ||
        !item.Id ||
        now - lastCalculationTime.current < throttleDelay
      )
        return;
      lastCalculationTime.current = now;
      const { sheetIndex, x, y } = calculateTrickplayTile(
        progress,
        trickplayInfo,
      );
      const url = getTrickplayUrl(item, sheetIndex);
      if (url) setTrickPlayUrl({ x, y, url });
      prefetchSheets(sheetIndex);
    },
    [trickplayInfo, item, throttleDelay, getTrickplayUrl, prefetchSheets],
  );

  return {
    trickPlayUrl,
    calculateTrickplayUrl,
    prefetchTrickplayAt,
    trickplayInfo,
  };
};

/** The image sheet and the tile's X/Y offset in it for a time in ticks. */
export const calculateTrickplayTile = (
  progressTicks: number,
  trickplayInfo: TrickplayInfo,
) => {
  const { data } = trickplayInfo;
  const { Interval, TileWidth, TileHeight } = data;

  if (!Interval || !TileWidth || !TileHeight) {
    throw new Error("Invalid trickplay data provided to calculateTile");
  }

  const currentTimeMs = Math.max(0, ticksToMs(progressTicks));
  const currentTile = Math.floor(currentTimeMs / Interval);

  const tilesPerSheet = TileWidth * TileHeight;
  const sheetIndex = Math.floor(currentTile / tilesPerSheet);
  const tileIndexInSheet = currentTile % tilesPerSheet;

  const x = tileIndexInSheet % TileWidth;
  const y = Math.floor(tileIndexInSheet / TileWidth);

  return { sheetIndex, x, y };
};
