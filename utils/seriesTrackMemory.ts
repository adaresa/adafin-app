import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { TrackMenuRow } from "@/features/player/trackMenu";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";

/** By language, not stream index: indexes differ between episode files. */
export interface SeriesTrackMemory {
  audioLang?: string;
  /** ISO 639-2, or "off". */
  subtitleLang?: string;
  /** A forced and a full track often share a language. */
  subtitleForced?: boolean;
  updatedAt: number;
}

const STORAGE_KEY = "seriesTrackMemory.v1";
const MAX_SERIES = 100;

/** One log line per launch is enough. */
let saveFailureLogged = false;

type MemoryMap = Record<string, SeriesTrackMemory>;

function readAll(): MemoryMap {
  const raw = storage.getString(STORAGE_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as MemoryMap;
  } catch {
    return {};
  }
}

export function getSeriesTrackMemory(
  seriesId: string,
): SeriesTrackMemory | undefined {
  return readAll()[seriesId];
}

export interface RememberTrackSettings {
  rememberAudioSelections?: boolean;
  rememberSubtitleSelections?: boolean;
}

/**
 * Takes the pressed row, not an index into a stream list that may have been refetched
 * since the menu was built. Every track picker must call it, or the memory can't be trusted.
 */
export function rememberSeriesTrackFromRow(options: {
  item: BaseItemDto | null | undefined;
  kind: "audio" | "subtitle";
  row: Pick<TrackMenuRow, "kind" | "language" | "forced">;
  settings: RememberTrackSettings | null | undefined;
}): void {
  const { item, kind, row, settings } = options;
  if (item?.Type !== "Episode" || !item.SeriesId) return;

  const enabled =
    kind === "audio"
      ? settings?.rememberAudioSelections
      : settings?.rememberSubtitleSelections;
  if (!enabled) return;

  // Nothing about a sidecar or burned-in row carries over to the next episode.
  if (row.kind === "sidecar" || row.kind === "burnedIn") return;

  if (kind === "subtitle" && row.kind === "off") {
    rememberSeriesTrack(item.SeriesId, { subtitleLang: "off" });
    return;
  }
  if (row.kind !== "server") return;

  if (!row.language) {
    // Unmatchable next episode; logged since it looks like "not saved".
    writeInfoLog("Series track memory: stream has no language, not stored", {
      seriesId: item.SeriesId,
      kind,
    });
    return;
  }

  rememberSeriesTrack(
    item.SeriesId,
    kind === "audio"
      ? { audioLang: row.language }
      : { subtitleLang: row.language, subtitleForced: row.forced === true },
  );
}

/** Never throws: the pickers call it before they change the track, and a full disk refuses it. */
export function rememberSeriesTrack(
  seriesId: string,
  patch: Partial<Omit<SeriesTrackMemory, "updatedAt">>,
): void {
  const all = readAll();
  all[seriesId] = { ...all[seriesId], ...patch, updatedAt: Date.now() };
  const ids = Object.keys(all);
  if (ids.length > MAX_SERIES) {
    const oldest = ids
      .sort((a, b) => (all[a].updatedAt ?? 0) - (all[b].updatedAt ?? 0))
      .slice(0, ids.length - MAX_SERIES);
    for (const id of oldest) {
      delete all[id];
    }
  }
  try {
    storage.set(STORAGE_KEY, JSON.stringify(all));
  } catch (error) {
    if (saveFailureLogged) return;
    saveFailureLogged = true;
    writeErrorLog("Could not remember a track pick", error);
  }
}
