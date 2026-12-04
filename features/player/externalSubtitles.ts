import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { Directory, File, Paths } from "expo-file-system";
import {
  SUBTITLE_BACKGROUND_BUDGET_MS,
  SUBTITLE_BACKGROUND_PER_SUBTITLE_MS,
  SUBTITLE_PREFETCH_CACHE_DIR,
  SUBTITLE_PREFETCH_LATE_SWEEP_MS,
} from "@/constants/Playback";
import { safeNamePart } from "@/providers/Downloads/utils";
import {
  getJellyfinHeadersForUrl,
  optionsWithOptionalHeaders,
} from "@/utils/customHeaders";
import { getExternalSubtitleUrl } from "@/utils/jellyfin/subtitleUtils";
import { writeInfoLog } from "@/utils/log";

// ExoPlayer gets sidecar subtitles as local files: one it fetches itself over
// a slow path wedges its whole pipeline. One cache and one in-flight map serve
// the config-time link, the background prefetch and the per-pick fetch. A
// sidecar that cannot be fetched is left out; picking it retries.

// Unique per attempt and per run: an abandoned transfer keeps writing its `.part`.
export const stagingName = (fileName: string): string =>
  `${fileName}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}.part`;

/** The engines sniff the MIME from the extension; keep the served one. */
const extensionFromUrl = (url: string, codec?: string | null): string => {
  const path = url.split("?")[0] ?? "";
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (/^[a-z0-9]{2,5}$/.test(ext)) return ext;
  // An extensionless URL: the codec names the container ("subrip" is srt).
  const fromCodec = codec === "subrip" ? "srt" : (codec ?? "").toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(fromCodec) ? fromCodec : "srt";
};

/** FNV-1a, 32 bits, as hex: a short, stable tag for a cache file name. */
const shortHash = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};

export const localSubtitleFileName = (
  item: BaseItemDto,
  mediaSourceId: string | null | undefined,
  sub: MediaStream,
  url: string,
  basePath?: string | null,
): string => {
  // Server, source and the stream itself are in the name: adding a sidecar
  // shifts every index, and a row must not get another language's old file.
  const identity = shortHash(
    [
      basePath ?? "",
      sub.Language ?? "",
      sub.Codec ?? "",
      sub.DisplayTitle ?? sub.Title ?? "",
      sub.IsExternal ? "external" : "embedded",
    ].join("|"),
  );
  // Server-given parts must not climb out of the cache directory.
  const prefix = [item.Id ?? "item", mediaSourceId ?? "source", sub.Index]
    .map(safeNamePart)
    .join("-");
  return `${prefix}-${identity}.${extensionFromUrl(url, sub.Codec)}`;
};

/**
 * Empties the cache for a new player: a sidecar re-synced in place keeps its
 * name. The cache only carries the next-episode warm to its swap.
 */
export const clearSubtitlePrefetchCache = (): void => {
  try {
    const dir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (dir.exists) dir.delete();
  } catch {
    // Best effort: the next new player tries again.
  }
};

/** Which sidecars a prefetch left where, by stream index. */
export type SubtitlePrefetchOutcome = {
  /** Read from disk by the engine. */
  onDisk: number[];
  /** Fetched by the engine itself: the session's subtitle the budget missed. */
  keptRemote: number[];
  /** Without a URL for the session: picking one renegotiates the stream. */
  leftOut: number[];
};

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("subtitle prefetch budget exhausted")),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

/** One in-flight download per destination: the warm and the swap race for the same file. */
const inFlight = new Map<string, Promise<void>>();

const removeStaging = (file: File) => {
  try {
    file.delete();
  } catch {
    // The staging file lives in the OS cache; losing its cleanup is fine.
  }
};

/**
 * Downloads `mediaSource`'s sidecars, the preferred one first, and points each
 * `DeliveryUrl` at its file, as the offline flow does. A miss loses its remote
 * URL, except the preferred one. Sequential: concurrent requests make
 * Jellyfin's first extraction race with itself and serve corrupt files.
 */
export const prefetchExternalSubtitles = async (params: {
  mediaSource: MediaSourceInfo;
  item: BaseItemDto;
  api: Api;
  /** The subtitle the session will show: fetched first, never left out. */
  preferredIndex?: number | null;
  budgetMs?: number;
  perSubtitleMs?: number;
}): Promise<SubtitlePrefetchOutcome> => {
  const externals =
    params.mediaSource.MediaStreams?.filter(
      (s) => s.Type === "Subtitle" && s.DeliveryMethod === "External",
    ) ?? [];
  if (externals.length === 0)
    return { onDisk: [], keptRemote: [], leftOut: [] };
  const startedAt = Date.now();
  const isPreferred = (sub: MediaStream) =>
    params.preferredIndex != null && sub.Index === params.preferredIndex;
  // The budget may not reach every sidecar: the one on screen goes first.
  const ordered = [
    ...externals.filter(isPreferred),
    ...externals.filter((sub) => !isPreferred(sub)),
  ];

  let cacheDir: Directory | null = null;
  try {
    cacheDir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (!cacheDir.exists) cacheDir.create();
  } catch {
    // Nowhere to cache: the sweep below leaves only the preferred one, remote.
    cacheDir = null;
  }

  const deadline =
    Date.now() + (params.budgetMs ?? SUBTITLE_BACKGROUND_BUDGET_MS);
  const perSubtitleMs =
    params.perSubtitleMs ?? SUBTITLE_BACKGROUND_PER_SUBTITLE_MS;
  const mediaSourceId = params.mediaSource.Id;

  for (const sub of ordered) {
    const url = getExternalSubtitleUrl(sub, {
      offline: false,
      basePath: params.api.basePath,
    });
    // Already local (a third-party path or a previous pass): keep as is.
    if (!url || url.startsWith("file://")) continue;
    if (Date.now() >= deadline) break;
    if (!cacheDir) continue;

    const fileName = localSubtitleFileName(
      params.item,
      mediaSourceId,
      sub,
      url,
      params.api.basePath,
    );
    const destination = new File(cacheDir, fileName);
    const key = destination.uri;

    // Wait for another caller's download; re-read after each wait, since a
    // failed one may already have been restarted by another waiter.
    let running = inFlight.get(key);
    while (running && Date.now() < deadline) {
      try {
        await withTimeout(running, deadline - Date.now());
      } catch {
        // Failed or out of budget either way; the checks below decide.
      }
      running = inFlight.get(key);
    }
    // Cached already — by an earlier pass or by the warm that just finished.
    if (destination.exists) {
      sub.DeliveryUrl = destination.uri;
      continue;
    }
    // Out of budget: a download now would go out beside the one still running.
    if (Date.now() >= deadline) break;

    const pending = new File(cacheDir, stagingName(fileName));
    // The path, not the object: a File repoints at its destination once its
    // move succeeds, and a cleanup through it would delete the final file.
    const stagingUri = pending.uri;
    // No Jellyfin credentials on a URL the server does not host.
    const proxyHeaders = getJellyfinHeadersForUrl(url, params.api.basePath);
    const headers = sub.IsExternalUrl
      ? proxyHeaders
      : {
          ...proxyHeaders,
          ...(params.api.accessToken
            ? {
                Authorization: `MediaBrowser Token="${params.api.accessToken}"`,
              }
            : {}),
        };
    // Staged under `.part`, moved into place when complete. Out of time, the
    // transfer is cancelled, not left to compete with the next request.
    const transfer = new AbortController();
    const task: Promise<void> = (async () => {
      try {
        await withTimeout(
          File.downloadFileAsync(
            url,
            pending,
            optionsWithOptionalHeaders({ signal: transfer.signal }, headers),
          ),
          Math.min(deadline - Date.now(), perSubtitleMs),
        );
      } catch (error) {
        transfer.abort();
        throw error;
      }
      // The move must be awaited: the URL below may only be exposed once the
      // final file exists at that path.
      await pending.move(destination);
    })();
    inFlight.set(key, task);
    void task
      .finally(() => {
        // Only this task's own entry: a later caller may have taken the key.
        if (inFlight.get(key) === task) inFlight.delete(key);
      })
      .catch(() => {
        // Handled by the await below.
      });
    try {
      await withTimeout(task, deadline - Date.now());
      sub.DeliveryUrl = destination.uri;
    } catch {
      transfer.abort();
      // The late sweep removes what a cancelled transfer still wrote.
      removeStaging(new File(stagingUri));
      const sweep = setTimeout(
        () => removeStaging(new File(stagingUri)),
        SUBTITLE_PREFETCH_LATE_SWEEP_MS,
      );
      // A Node timer (Jest) keeps the process alive for the whole minute;
      // React Native's has no unref and needs none.
      (sweep as { unref?: () => void }).unref?.();
    }
  }

  // Misses are left out, or the engine would fetch them itself; the one on
  // screen keeps its remote URL.
  for (const sub of externals) {
    if (
      !isPreferred(sub) &&
      sub.DeliveryUrl &&
      !sub.DeliveryUrl.startsWith("file://")
    ) {
      sub.DeliveryUrl = undefined;
    }
  }

  // One line per load, for a "subtitles missing" report.
  const onDisk: number[] = [];
  const keptRemote: number[] = [];
  const leftOut: number[] = [];
  for (const sub of externals) {
    const index = sub.Index ?? -1;
    if (sub.DeliveryUrl?.startsWith("file://")) onDisk.push(index);
    else if (sub.DeliveryUrl) keptRemote.push(index);
    else leftOut.push(index);
  }
  writeInfoLog(
    `Subtitle prefetch: ${onDisk.length} of ${externals.length} on disk in ${Date.now() - startedAt} ms`,
    { itemId: params.item.Id, onDisk, keptRemote, leftOut },
  );
  return { onDisk, keptRemote, leftOut };
};

/**
 * Config-time pass for ExoPlayer (mpv fetches its own): links cached sidecars,
 * strips every remote `DeliveryUrl`, and returns the plan, stream index →
 * remote URL, for the provider to fetch once the player is up.
 */
export const linkCachedSubtitleDeliveryUrls = (params: {
  mediaSource: MediaSourceInfo;
  item: BaseItemDto;
  api: Api;
}): Record<number, string> => {
  const remoteUrls: Record<number, string> = {};
  const externals =
    params.mediaSource.MediaStreams?.filter(
      (s) => s.Type === "Subtitle" && s.DeliveryMethod === "External",
    ) ?? [];
  if (externals.length === 0) return remoteUrls;

  let cacheDir: Directory | null = null;
  try {
    cacheDir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (!cacheDir.exists) cacheDir.create();
  } catch {
    cacheDir = null;
  }

  for (const sub of externals) {
    const url = getExternalSubtitleUrl(sub, {
      offline: false,
      basePath: params.api.basePath,
    });
    // Already local (a third-party path or a previous pass): keep as is.
    if (!url || url.startsWith("file://")) continue;

    // No index, no plan key (-1 is SUBTITLES_OFF); still stripped.
    if (sub.Index == null) {
      sub.DeliveryUrl = undefined;
      continue;
    }

    const destination = cacheDir
      ? new File(
          cacheDir,
          localSubtitleFileName(
            params.item,
            params.mediaSource.Id,
            sub,
            url,
            params.api.basePath,
          ),
        )
      : null;
    if (destination?.exists) {
      sub.DeliveryUrl = destination.uri;
    } else {
      sub.DeliveryUrl = undefined;
      remoteUrls[sub.Index] = url;
    }
  }
  return remoteUrls;
};

/**
 * Fetches one planned sidecar and marks it delivered: the local `file://` URI,
 * or null when it could not be fetched in time.
 */
export const fetchExternalSubtitle = async (params: {
  sub: MediaStream;
  item: BaseItemDto;
  api: Api;
  /** Media source id; part of the cache file name. */
  mediaSourceId: string | null | undefined;
  /** The remote URL to fetch (the delivery plan's remembered one). */
  url: string;
  timeoutMs?: number;
}): Promise<string | null> => {
  let cacheDir: Directory | null = null;
  try {
    cacheDir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (!cacheDir.exists) cacheDir.create();
  } catch {
    return null;
  }

  const fileName = localSubtitleFileName(
    params.item,
    params.mediaSourceId,
    params.sub,
    params.url,
    params.api.basePath,
  );
  const destination = new File(cacheDir, fileName);
  const key = destination.uri;
  const timeoutMs = params.timeoutMs ?? SUBTITLE_BACKGROUND_PER_SUBTITLE_MS;
  // One deadline for the whole call.
  const deadline = Date.now() + timeoutMs;

  // Wait for a download of this file already running.
  let running = inFlight.get(key);
  while (running && Date.now() < deadline) {
    try {
      await withTimeout(running, deadline - Date.now());
    } catch {
      // Failed or out of budget either way; the checks below decide.
    }
    running = inFlight.get(key);
  }
  // Cached already — by the warm, or a retry that landed since.
  if (destination.exists) {
    params.sub.DeliveryUrl = destination.uri;
    return destination.uri;
  }
  // Out of budget: a download now would go out beside the one still running.
  if (Date.now() >= deadline) return null;

  const pending = new File(cacheDir, stagingName(fileName));
  // The path, not the object: a File repoints at its destination once its
  // move succeeds, and a cleanup through it would delete the final file.
  const stagingUri = pending.uri;
  const proxyHeaders = getJellyfinHeadersForUrl(
    params.url,
    params.api.basePath,
  );
  const headers = params.sub.IsExternalUrl
    ? proxyHeaders
    : {
        ...proxyHeaders,
        ...(params.api.accessToken
          ? { Authorization: `MediaBrowser Token="${params.api.accessToken}"` }
          : {}),
      };
  const transfer = new AbortController();
  const task: Promise<void> = (async () => {
    try {
      await withTimeout(
        File.downloadFileAsync(
          params.url,
          pending,
          optionsWithOptionalHeaders({ signal: transfer.signal }, headers),
        ),
        deadline - Date.now(),
      );
    } catch (error) {
      transfer.abort();
      throw error;
    }
    // The move must be awaited: the URL below may only be exposed once the
    // final file exists at that path.
    await pending.move(destination);
  })();
  inFlight.set(key, task);
  void task
    .finally(() => {
      if (inFlight.get(key) === task) inFlight.delete(key);
    })
    .catch(() => {
      // Handled by the await below.
    });
  try {
    await withTimeout(task, deadline - Date.now());
    params.sub.DeliveryUrl = destination.uri;
    return destination.uri;
  } catch {
    transfer.abort();
    // Undelivered, so the matcher and the off-logic agree.
    params.sub.DeliveryUrl = undefined;
    removeStaging(new File(stagingUri));
    const sweep = setTimeout(
      () => removeStaging(new File(stagingUri)),
      SUBTITLE_PREFETCH_LATE_SWEEP_MS,
    );
    (sweep as { unref?: () => void }).unref?.();
    return null;
  }
};
