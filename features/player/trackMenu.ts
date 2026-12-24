// One builder for every audio/subtitle menu, so all surfaces agree.
import type {
  MediaSourceInfo,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import type { DownloadedTrackIndexes } from "@/features/downloads/recordedTracks";
import {
  compareTracksForMenu,
  isBurnedInSubtitle,
  isImageBasedSubtitle,
} from "@/utils/jellyfin/subtitleUtils";
import {
  streamLanguageName,
  tagOriginalAudioTrack,
} from "@/utils/jellyfin/trackLabel";
import {
  isLocalSubtitleIndex,
  localSubtitleIndex,
  SUBTITLES_OFF,
} from "./subtitleIndex";

export type TrackRowKind = "off" | "server" | "sidecar" | "burnedIn";

export interface TrackMenuRow {
  index: number;
  label: string;
  selected: boolean;
  kind: TrackRowKind;
  language?: string;
  forced?: boolean;
  requiresReload: boolean;
  localPath?: string;
}

export interface LocalSubtitleFile {
  name: string;
  filePath: string;
}

const defaultLabel = (stream: MediaStream): string =>
  stream.DisplayTitle || streamLanguageName(stream) || `Track ${stream.Index}`;

// Checks Encode too: a text sub the server burns in fails a cheap switch.
const needsReprocessing = (stream: MediaStream | undefined): boolean =>
  !!stream && (isImageBasedSubtitle(stream) || isBurnedInSubtitle(stream));

export interface SubtitleMenuOptions {
  selectedIndex: number;
  offLabel: string;
  isTranscoding: boolean;
  localSubs?: LocalSubtitleFile[];
  // Lists only what a download holds: the file's own subtitles and the files beside it.
  offline?: boolean;
  // A transcoded download burned any image sub in.
  offlineTranscoded?: { burnedInIndex?: number };
  formatLabel?: (stream: MediaStream) => string;
  burnedInLabel?: (subtitle: string) => string;
}

/**
 * Not when the server would burn it in (a track the download left out), or when its file kept a
 * server URL (a failed fetch). Older records name no method: those are kept.
 */
const isHeldByDownload = (stream: MediaStream): boolean => {
  if (stream.DeliveryMethod === "Encode") return false;
  if (stream.DeliveryMethod === "External") {
    return stream.DeliveryUrl?.startsWith("file://") === true;
  }
  return true;
};

const burnedInStream = (
  streams: MediaStream[] | null | undefined,
  burnedInIndex: number | undefined,
): (MediaStream & { Index: number }) | undefined => {
  if (burnedInIndex === undefined) return undefined;
  const burned = streams?.find(
    (s): s is MediaStream & { Index: number } =>
      s.Type === "Subtitle" && s.Index === burnedInIndex,
  );
  return needsReprocessing(burned) ? burned : undefined;
};

/** The subtitle a transcoded download has in its picture: picking it changes nothing. */
export const burnedInDownloadSubtitle = (
  download:
    | {
        mediaSource?: MediaSourceInfo | null;
        userData?: DownloadedTrackIndexes | null;
      }
    | null
    | undefined,
) =>
  download?.userData?.isTranscoded
    ? burnedInStream(
        download.mediaSource?.MediaStreams,
        download.userData.subtitleStreamIndex,
      )
    : undefined;

export const buildSubtitleMenu = (
  streams: MediaStream[] | null | undefined,
  options: SubtitleMenuOptions,
): TrackMenuRow[] => {
  const {
    selectedIndex,
    offLabel,
    isTranscoding,
    localSubs,
    offline,
    offlineTranscoded,
    formatLabel = defaultLabel,
    burnedInLabel = (subtitle: string) => subtitle,
  } = options;

  // Aliased to -1, an unindexed stream would persist "off" as the series preference.
  const subtitleStreams = (streams ?? []).filter(
    (s): s is MediaStream & { Index: number } =>
      s.Type === "Subtitle" && typeof s.Index === "number",
  );

  const burned = burnedInStream(
    subtitleStreams,
    offlineTranscoded?.burnedInIndex,
  );
  if (burned) {
    return [
      {
        index: burned.Index,
        label: burnedInLabel(formatLabel(burned)),
        selected: true,
        kind: "burnedIn",
        language: burned.Language ?? undefined,
        requiresReload: false,
      },
    ];
  }

  const listed = subtitleStreams.filter(
    (stream) =>
      !(offlineTranscoded && isImageBasedSubtitle(stream)) &&
      (!offline || isHeldByDownload(stream)),
  );
  const current = listed.find((s) => s.Index === selectedIndex);

  const rows: TrackMenuRow[] = [
    {
      index: SUBTITLES_OFF,
      label: offLabel,
      selected:
        selectedIndex === SUBTITLES_OFF ||
        // The one picked for the download never reached the device: nothing shows.
        (offline === true && !current && !isLocalSubtitleIndex(selectedIndex)),
      kind: "off",
      requiresReload: isTranscoding && needsReprocessing(current),
    },
  ];

  for (const stream of listed.sort(compareTracksForMenu)) {
    rows.push({
      index: stream.Index,
      label: formatLabel(stream),
      selected: stream.Index === selectedIndex,
      kind: "server",
      language: stream.Language ?? undefined,
      forced: stream.IsForced === true,
      requiresReload:
        isTranscoding &&
        (needsReprocessing(stream) || needsReprocessing(current)),
    });
  }

  localSubs?.forEach((local, position) => {
    rows.push({
      index: localSubtitleIndex(position),
      label: local.name,
      selected: localSubtitleIndex(position) === selectedIndex,
      kind: "sidecar",
      requiresReload: false,
      localPath: local.filePath,
    });
  });

  return rows;
};

export interface AudioMenuOptions {
  selectedIndex?: number;
  isTranscoding: boolean;
  offlineTranscoded?: boolean;
  formatLabel?: (stream: MediaStream) => string;
  originalLabel: string;
}

export const buildAudioMenu = (
  streams: MediaStream[] | null | undefined,
  options: AudioMenuOptions,
): TrackMenuRow[] => {
  const {
    selectedIndex,
    isTranscoding,
    offlineTranscoded,
    formatLabel = defaultLabel,
    originalLabel,
  } = options;

  return (streams ?? [])
    .filter(
      (s): s is MediaStream & { Index: number } =>
        s.Type === "Audio" && typeof s.Index === "number",
    )
    .filter((s) => !offlineTranscoded || s.Index === selectedIndex)
    .map((stream) => ({
      index: stream.Index,
      label: tagOriginalAudioTrack(formatLabel(stream), stream, originalLabel),
      selected: stream.Index === selectedIndex,
      kind: "server" as const,
      language: stream.Language ?? undefined,
      // A transcode carries one track, a direct stream no external audio file.
      requiresReload: isTranscoding || stream.IsExternal === true,
    }));
};
