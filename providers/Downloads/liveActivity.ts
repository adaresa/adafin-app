import type { Api } from "@jellyfin/sdk";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { Directory, File } from "expo-file-system";
import type { TFunction } from "i18next";
import { Platform } from "react-native";
import { BackgroundDownloader } from "@/modules";
import type { DownloadActivityMetadata } from "@/modules/background-downloader";
import { optionsWithOptionalHeaders } from "@/utils/customHeaders";
import { getItemImage } from "@/utils/getItemImage";
import { liveActivityPosterFileName } from "./utils";

/**
 * Payload for the iOS download Live Activity. Native drives it from the URLSession delegate,
 * which outlives the JS runtime, so every string and the poster must be ready before the
 * download starts. Android shows progress through its foreground service instead.
 */

const isSupported = Platform.OS === "ios" && !Platform.isTV;

/** Phrased as `getNotificationContent` phrases the completion notification. */
function getActivityText(item: BaseItemDto): {
  title: string;
  subtitle: string;
} {
  if (item.Type === "Episode") {
    const season = item.ParentIndexNumber
      ? String(item.ParentIndexNumber).padStart(2, "0")
      : "??";
    const episode = item.IndexNumber
      ? String(item.IndexNumber).padStart(2, "0")
      : "??";

    return {
      title: item.SeriesName || item.Name || "",
      subtitle: `S${season}E${episode}${item.Name ? ` · ${item.Name}` : ""}`,
    };
  }

  if (item.Type === "Movie") {
    return {
      title: item.Name || "",
      subtitle: item.ProductionYear ? String(item.ProductionYear) : "",
    };
  }

  return { title: item.Name || "", subtitle: "" };
}

/** Older staged posters are from a previous session. */
const POSTER_RETENTION_MS = 24 * 60 * 60 * 1000;

/**
 * Copies the poster into the App Group container, which the widget's process can read. Only
 * stale files are pruned: the activity still shows the first queued episode's poster while the
 * rest are staged. `undefined` on failure, and the activity falls back to an SF Symbol.
 */
async function stagePoster(
  item: BaseItemDto,
  api: Api,
): Promise<string | undefined> {
  const directoryPath = BackgroundDownloader.getLiveActivityDirectory();
  if (!directoryPath || !item.Id) return undefined;

  try {
    const image = getItemImage({
      item,
      api,
      kind: "poster",
      width: 300,
      pixels: true,
    });
    if (!image?.uri) return undefined;

    const directory = new Directory(`file://${directoryPath}`);
    if (!directory.exists) {
      directory.create({ intermediates: true });
    }
    for (const entry of directory.list()) {
      try {
        if (!(entry instanceof File)) continue;
        const modified = entry.info().modificationTime ?? 0;
        // Some backends report seconds; treat small values as seconds so fresh posters survive.
        const modifiedMs = modified < 1e12 ? modified * 1000 : modified;
        if (Date.now() - modifiedMs > POSTER_RETENTION_MS) {
          entry.delete();
        }
      } catch {
        // A stale poster we cannot remove is harmless; same-name posters still overwrite.
      }
    }

    const fileName = liveActivityPosterFileName(item);
    await File.downloadFileAsync(
      image.uri as string,
      new File(directory, fileName),
      optionsWithOptionalHeaders({ idempotent: true }, image.headers),
    );

    return fileName;
  } catch (error) {
    console.warn("[LiveActivity] Failed to stage poster:", error);
    return undefined;
  }
}

export async function buildDownloadActivityMetadata({
  item,
  api,
  t,
  estimatedTotalBytes,
}: {
  item: BaseItemDto;
  api: Api;
  t: TFunction;
  estimatedTotalBytes?: number;
}): Promise<DownloadActivityMetadata | undefined> {
  if (!isSupported || !item.Id) return undefined;

  const { title, subtitle } = getActivityText(item);
  const posterFileName = await stagePoster(item, api);

  return {
    itemId: item.Id,
    title,
    subtitle,
    posterFileName,
    estimatedTotalBytes: estimatedTotalBytes ?? 0,
    // Resolved here so translations stay in translations/ only.
    labels: {
      downloading: t("home.downloads.live_activity.downloading"),
      completed: t("home.downloads.live_activity.completed"),
      failed: t("home.downloads.live_activity.failed"),
      queued: t("home.downloads.live_activity.queued"),
      // With several downloads native writes the counts into `{count}`; English
      // reads the same for any count, a language that doesn't would need more.
      downloading_count: t("home.downloads.live_activity.downloading_count", {
        n: "{count}",
      }),
      queued_count: t("home.downloads.live_activity.queued_count", {
        n: "{count}",
      }),
    },
  };
}

export function setDownloadLiveActivityEnabled(enabled: boolean): void {
  if (!isSupported) return;
  BackgroundDownloader.setLiveActivityEnabled(enabled);
}
