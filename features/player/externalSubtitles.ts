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

// ExoPlayer gets sidecars as local files: one it fetches itself over a slow path
// wedges its whole pipeline.

// Unique per attempt and per run: an abandoned transfer keeps writing its `.part`.
export const stagingName = (fileName: string): string =>
  `${fileName}.${Date.now()}-${Math.random().toString(36).slice(2, 8)}.part`;

// The engines sniff the MIME from the extension.
const extensionFromUrl = (url: string, codec?: string | null): string => {
  const path = url.split("?")[0] ?? "";
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (/^[a-z0-9]{2,5}$/.test(ext)) return ext;
  const fromCodec = codec === "subrip" ? "srt" : (codec ?? "").toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(fromCodec) ? fromCodec : "srt";
};

// FNV-1a, 32 bits.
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
  // Adding a sidecar shifts every index: a row must not get another language's old file.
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

// Per new player: a sidecar re-synced in place keeps its name.
export const clearSubtitlePrefetchCache = (): void => {
  try {
    const dir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (dir.exists) dir.delete();
  } catch {}
};

export type SubtitlePrefetchOutcome = {
  onDisk: number[];
  keptRemote: number[];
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

// The warm and the swap race for the same file.
const inFlight = new Map<string, Promise<void>>();

const removeStaging = (file: File) => {
  try {
    file.delete();
  } catch {}
};

const prefetchCacheDir = (): Directory | null => {
  try {
    const dir = new Directory(Paths.cache, SUBTITLE_PREFETCH_CACHE_DIR);
    if (!dir.exists) dir.create();
    return dir;
  } catch {
    return null;
  }
};

/** The cached file, null when the download failed, "late" when out of time before it began. */
const downloadToCache = async (params: {
  cacheDir: Directory;
  fileName: string;
  sub: MediaStream;
  url: string;
  api: Api;
  deadline: number;
  transferMs: number;
}): Promise<File | "late" | null> => {
  const { cacheDir, fileName, url, deadline } = params;
  const destination = new File(cacheDir, fileName);
  const key = destination.uri;

  // Re-read after each wait: another waiter may have restarted a failed one.
  let running = inFlight.get(key);
  while (running && Date.now() < deadline) {
    try {
      await withTimeout(running, deadline - Date.now());
    } catch {}
    running = inFlight.get(key);
  }
  if (destination.exists) return destination;
  // A download now would go out beside the one still running.
  if (Date.now() >= deadline) return "late";

  const pending = new File(cacheDir, stagingName(fileName));
  // The path: a File repoints at its destination once moved, and a cleanup through it would delete it.
  const stagingUri = pending.uri;
  // No Jellyfin credentials on a URL the server does not host.
  const proxyHeaders = getJellyfinHeadersForUrl(url, params.api.basePath);
  const headers = params.sub.IsExternalUrl
    ? proxyHeaders
    : {
        ...proxyHeaders,
        ...(params.api.accessToken
          ? { Authorization: `MediaBrowser Token="${params.api.accessToken}"` }
          : {}),
      };
  // Out of time, the transfer is cancelled, not left to compete with the next request.
  const transfer = new AbortController();
  const task: Promise<void> = (async () => {
    try {
      await withTimeout(
        File.downloadFileAsync(
          url,
          pending,
          optionsWithOptionalHeaders({ signal: transfer.signal }, headers),
        ),
        Math.min(deadline - Date.now(), params.transferMs),
      );
    } catch (error) {
      transfer.abort();
      throw error;
    }
    // Awaited: the URL may only be exposed once the final file exists.
    await pending.move(destination);
  })();
  inFlight.set(key, task);
  void task
    .finally(() => {
      // A later caller may have taken the key.
      if (inFlight.get(key) === task) inFlight.delete(key);
    })
    .catch(() => {});
  try {
    await withTimeout(task, deadline - Date.now());
    return destination;
  } catch {
    transfer.abort();
    // The late sweep removes what a cancelled transfer still wrote.
    removeStaging(new File(stagingUri));
    const sweep = setTimeout(
      () => removeStaging(new File(stagingUri)),
      SUBTITLE_PREFETCH_LATE_SWEEP_MS,
    );
    // A Node timer (Jest) keeps the process alive; React Native's has no unref.
    (sweep as { unref?: () => void }).unref?.();
    return null;
  }
};

// Sequential: concurrent requests make Jellyfin's first extraction race itself into corrupt files.
export const prefetchExternalSubtitles = async (params: {
  mediaSource: MediaSourceInfo;
  item: BaseItemDto;
  api: Api;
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
  const ordered = [
    ...externals.filter(isPreferred),
    ...externals.filter((sub) => !isPreferred(sub)),
  ];

  const cacheDir = prefetchCacheDir();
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
    const result = await downloadToCache({
      cacheDir,
      fileName,
      sub,
      url,
      api: params.api,
      deadline,
      transferMs: perSubtitleMs,
    });
    if (result === "late") break;
    if (result) sub.DeliveryUrl = result.uri;
  }

  // Misses are left out, or the engine would fetch them itself.
  for (const sub of externals) {
    if (
      !isPreferred(sub) &&
      sub.DeliveryUrl &&
      !sub.DeliveryUrl.startsWith("file://")
    ) {
      sub.DeliveryUrl = undefined;
    }
  }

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

// Returns stream index → remote URL, for the provider to fetch once the player is up.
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

  const cacheDir = prefetchCacheDir();

  for (const sub of externals) {
    const url = getExternalSubtitleUrl(sub, {
      offline: false,
      basePath: params.api.basePath,
    });
    if (!url || url.startsWith("file://")) continue;

    // No plan key (-1 is SUBTITLES_OFF); still stripped.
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

export const fetchExternalSubtitle = async (params: {
  sub: MediaStream;
  item: BaseItemDto;
  api: Api;
  mediaSourceId: string | null | undefined;
  url: string;
  timeoutMs?: number;
}): Promise<string | null> => {
  const cacheDir = prefetchCacheDir();
  if (!cacheDir) return null;
  const timeoutMs = params.timeoutMs ?? SUBTITLE_BACKGROUND_PER_SUBTITLE_MS;
  const result = await downloadToCache({
    cacheDir,
    fileName: localSubtitleFileName(
      params.item,
      params.mediaSourceId,
      params.sub,
      params.url,
      params.api.basePath,
    ),
    sub: params.sub,
    url: params.url,
    api: params.api,
    deadline: Date.now() + timeoutMs,
    transferMs: timeoutMs,
  });
  if (result === "late") return null;
  params.sub.DeliveryUrl = result?.uri;
  return result?.uri ?? null;
};
