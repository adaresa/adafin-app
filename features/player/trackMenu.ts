// One builder for every audio/subtitle menu, so all surfaces agree.
import type { MediaStream } from "@jellyfin/sdk/lib/generated-client";
import {
  compareTracksForMenu,
  isBurnedInSubtitle,
  isImageBasedSubtitle,
} from "@/utils/jellyfin/subtitleUtils";
import {
  streamLanguageName,
  tagOriginalAudioTrack,
} from "@/utils/jellyfin/trackLabel";
import { localSubtitleIndex, SUBTITLES_OFF } from "./subtitleIndex";

export type TrackRowKind = "off" | "server" | "sidecar" | "burnedIn";

export interface TrackMenuRow {
  index: number;
  label: string;
  selected: boolean;
  kind: TrackRowKind;
  language?: string;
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
  // A transcoded download burned any image sub in.
  offlineTranscoded?: { burnedInIndex?: number };
  formatLabel?: (stream: MediaStream) => string;
  burnedInSuffix?: string;
}

export const buildSubtitleMenu = (
  streams: MediaStream[] | null | undefined,
  options: SubtitleMenuOptions,
): TrackMenuRow[] => {
  const {
    selectedIndex,
    offLabel,
    isTranscoding,
    localSubs,
    offlineTranscoded,
    formatLabel = defaultLabel,
    burnedInSuffix = "(burned in)",
  } = options;

  // Aliased to -1, an unindexed stream would persist "off" as the series preference.
  const subtitleStreams = (streams ?? []).filter(
    (s): s is MediaStream & { Index: number } =>
      s.Type === "Subtitle" && typeof s.Index === "number",
  );

  if (offlineTranscoded?.burnedInIndex !== undefined) {
    const burned = subtitleStreams.find(
      (s) => s.Index === offlineTranscoded.burnedInIndex,
    );
    if (burned && isImageBasedSubtitle(burned)) {
      return [
        {
          index: burned.Index,
          label: `${formatLabel(burned)} ${burnedInSuffix}`.trim(),
          selected: true,
          kind: "burnedIn",
          language: burned.Language ?? undefined,
          requiresReload: false,
        },
      ];
    }
  }

  const current = subtitleStreams.find((s) => s.Index === selectedIndex);

  const rows: TrackMenuRow[] = [
    {
      index: SUBTITLES_OFF,
      label: offLabel,
      selected: selectedIndex === SUBTITLES_OFF,
      kind: "off",
      requiresReload: isTranscoding && needsReprocessing(current),
    },
  ];

  for (const stream of [...subtitleStreams].sort(compareTracksForMenu)) {
    if (offlineTranscoded && isImageBasedSubtitle(stream)) continue;

    rows.push({
      index: stream.Index,
      label: formatLabel(stream),
      selected: stream.Index === selectedIndex,
      kind: "server",
      language: stream.Language ?? undefined,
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
