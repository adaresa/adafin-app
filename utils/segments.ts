import { Api } from "@jellyfin/sdk";
import { MediaSegmentType } from "@jellyfin/sdk/lib/generated-client/models/media-segment-type";
import { getMediaSegmentApi } from "@jellyfin/sdk/lib/utils/api/media-segment-api";
import { useQuery } from "@tanstack/react-query";
import React from "react";
import { DownloadedItem, MediaTimeSegment } from "@/providers/Downloads/types";

export interface SegmentBuckets {
  introSegments: MediaTimeSegment[];
  creditSegments: MediaTimeSegment[];
  recapSegments: MediaTimeSegment[];
  commercialSegments: MediaTimeSegment[];
  previewSegments: MediaTimeSegment[];
}

/**
 * One whole key per type, not a "Skip {{type}}" template: the article changes with
 * the noun ("Passer l'intro" but "Passer le générique").
 */
export const SEGMENT_SKIP_KEY = {
  Intro: "player.skip_intro",
  Outro: "player.skip_credits",
  Recap: "player.skip_recap",
  Commercial: "player.skip_commercial",
  Preview: "player.skip_preview",
} as const satisfies Record<string, string>;

export const SEGMENT_SKIPPED_KEY = {
  Intro: "player.segment_skipped_intro",
  Outro: "player.segment_skipped_outro",
  Recap: "player.segment_skipped_recap",
  Commercial: "player.segment_skipped_commercial",
  Preview: "player.segment_skipped_preview",
} as const satisfies Record<string, string>;

export type SegmentTypeName = keyof typeof SEGMENT_SKIP_KEY;

/** intro-skipper's `GET /Episode/{id}/Timestamps`, in seconds; `Valid` means `End > 0`. */
interface LegacySegment {
  Start: number;
  End: number;
  Valid: boolean;
}

interface LegacyTimestamps {
  Introduction?: LegacySegment;
  Credits?: LegacySegment;
  Recap?: LegacySegment;
  Preview?: LegacySegment;
  Commercial?: LegacySegment;
}

const TICKS_PER_SECOND = 10_000_000;
const ticksToSeconds = (ticks: number): number => ticks / TICKS_PER_SECOND;

const emptyBuckets = (): SegmentBuckets => ({
  introSegments: [],
  creditSegments: [],
  recapSegments: [],
  commercialSegments: [],
  previewSegments: [],
});

export const useSegments = (
  itemId: string,
  isOffline: boolean,
  downloadedFiles: DownloadedItem[] | undefined,
  api: Api | null,
) => {
  const downloadedItem = React.useMemo(
    () => downloadedFiles?.find((d) => d.item.Id === itemId),
    [downloadedFiles, itemId],
  );

  return useQuery({
    queryKey: ["segments", itemId, isOffline],
    queryFn: async () => {
      if (isOffline && downloadedItem) {
        return getSegmentsForItem(downloadedItem);
      }
      if (!api) {
        throw new Error("API client is not available");
      }
      return fetchAndParseSegments(itemId, api);
    },
    enabled: !!itemId && (isOffline ? !!downloadedItem : !!api),
  });
};

export const getSegmentsForItem = (item: DownloadedItem): SegmentBuckets => ({
  introSegments: item.introSegments || [],
  creditSegments: item.creditSegments || [],
  recapSegments: item.recapSegments || [],
  commercialSegments: item.commercialSegments || [],
  previewSegments: item.previewSegments || [],
});

/** Jellyfin 10.11+. Null when the server lacks it, so the caller falls back. */
const fetchMediaSegments = async (
  itemId: string,
  api: Api,
): Promise<SegmentBuckets | null> => {
  try {
    const response = await getMediaSegmentApi(api).getItemSegments({
      itemId,
      includeSegmentTypes: [
        MediaSegmentType.Intro,
        MediaSegmentType.Outro,
        MediaSegmentType.Recap,
        MediaSegmentType.Commercial,
        MediaSegmentType.Preview,
      ],
    });

    const buckets = emptyBuckets();
    for (const segment of response.data.Items ?? []) {
      if (segment.StartTicks == null || segment.EndTicks == null) continue;
      const timeSegment: MediaTimeSegment = {
        startTime: ticksToSeconds(segment.StartTicks),
        endTime: ticksToSeconds(segment.EndTicks),
        text: segment.Type ?? "",
      };

      switch (segment.Type) {
        case MediaSegmentType.Intro:
          buckets.introSegments.push(timeSegment);
          break;
        case MediaSegmentType.Outro:
          buckets.creditSegments.push(timeSegment);
          break;
        case MediaSegmentType.Recap:
          buckets.recapSegments.push(timeSegment);
          break;
        case MediaSegmentType.Commercial:
          buckets.commercialSegments.push(timeSegment);
          break;
        case MediaSegmentType.Preview:
          buckets.previewSegments.push(timeSegment);
          break;
      }
    }

    return buckets;
  } catch (error) {
    // Only a missing endpoint falls back: a transient 500 would hit legacy routes a
    // modern server lacks and silently lose the segments.
    if (isEndpointUnavailable(error)) return null;
    console.error("[SEGMENTS] MediaSegments request failed", error);
    return emptyBuckets();
  }
};

const isEndpointUnavailable = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response
    ?.status;
  return status === 404 || status === 501;
};

const fetchLegacySegments = async (
  itemId: string,
  api: Api,
): Promise<SegmentBuckets> => {
  const buckets = emptyBuckets();

  try {
    const { data } = await api.pluginGet<LegacyTimestamps>(
      `/Episode/${itemId}/Timestamps`,
    );

    const push = (
      segment: LegacySegment | undefined,
      bucket: MediaTimeSegment[],
      text: string,
    ) => {
      if (!segment?.Valid) return;
      bucket.push({
        startTime: segment.Start,
        endTime: segment.End,
        text,
      });
    };

    push(data.Introduction, buckets.introSegments, "Intro");
    push(data.Credits, buckets.creditSegments, "Outro");
    push(data.Recap, buckets.recapSegments, "Recap");
    push(data.Commercial, buckets.commercialSegments, "Commercial");
    push(data.Preview, buckets.previewSegments, "Preview");
  } catch (error) {
    console.error("[SEGMENTS] Legacy timestamps request failed", error);
  }

  return buckets;
};

export const fetchAndParseSegments = async (
  itemId: string,
  api: Api,
): Promise<SegmentBuckets> => {
  const newSegments = await fetchMediaSegments(itemId, api);
  return newSegments ?? fetchLegacySegments(itemId, api);
};
