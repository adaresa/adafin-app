/**
 * One builder for every audio/subtitle menu, so all surfaces agree. Rows are
 * neutral (no callbacks, no React); each surface attaches its own selection.
 */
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

export type TrackRowKind =
  /** "No subtitles" — Jellyfin index -1. */
  | "off"
  | "server"
  /** A client-side downloaded file that exists only on the player handle. */
  | "sidecar"
  /** Pixels in the video: only a stream re-process can show or hide it. */
  | "burnedIn";

export interface TrackMenuRow {
  /** Identity in the unified index space (see subtitleIndex.ts). */
  index: number;
  label: string;
  selected: boolean;
  kind: TrackRowKind;
  /** Carried so series memory needn't re-read a possibly refetched list. */
  language?: string;
  /** Needs a server re-process rather than an in-player track switch. */
  requiresReload: boolean;
  /** `kind: "sidecar"` only — the local file to load into the player. */
  localPath?: string;
}

export interface LocalSubtitleFile {
  name: string;
  filePath: string;
}

const defaultLabel = (stream: MediaStream): string =>
  stream.DisplayTitle || streamLanguageName(stream) || `Track ${stream.Index}`;

/**
 * Burned in under transcoding, so switching to or away from one re-processes.
 * Checks Encode too: a text sub the server burns in fails a cheap switch.
 */
const needsReprocessing = (stream: MediaStream | undefined): boolean =>
  !!stream && (isImageBasedSubtitle(stream) || isBurnedInSubtitle(stream));

export interface SubtitleMenuOptions {
  selectedIndex: number;
  offLabel: string;
  isTranscoding: boolean;
  /** Client-side downloads, listed after the server tracks. */
  localSubs?: LocalSubtitleFile[];
  /** Transcoded download: a subset of streams; any image sub was burned in. */
  offlineTranscoded?: { burnedInIndex?: number };
  /** Override the default label format (DisplayTitle → Language → "Track N"). */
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

  // Drop streams with no Index: aliasing them to -1 ("off") would persist "off"
  // as the series preference for a track the user picked.
  const subtitleStreams = (streams ?? []).filter(
    (s): s is MediaStream & { Index: number } =>
      s.Type === "Subtitle" && typeof s.Index === "number",
  );

  // A burned-in image sub can't be turned off or swapped: list it alone.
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
    // Image subs aren't in a transcoded download, except the burned-in one.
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
  /** A transcoded download contains only the audio track it was encoded with. */
  offlineTranscoded?: boolean;
  formatLabel?: (stream: MediaStream) => string;
  /** Original-language tag; required so no surface forgets it. */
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
      // A transcode carries only the encoded track, a direct stream no external
      // audio file: either switch is re-negotiated.
      requiresReload: isTranscoding || stream.IsExternal === true,
    }));
};
