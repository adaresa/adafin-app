import {
  type DownloadedTrackIndexes,
  recordedTracks,
} from "@/features/downloads/recordedTracks";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";

const asIndex = (raw: string | undefined): number | undefined => {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) ? parsed : undefined;
};

interface RouteTracks {
  audioIndex: string | undefined;
  subtitleIndex: string | undefined;
  offline: boolean;
  downloaded?: DownloadedTrackIndexes | null;
}

export const routeTrackSelection = ({
  audioIndex,
  subtitleIndex,
  offline,
  downloaded,
}: RouteTracks): { audioIndex?: number; subtitleIndex?: number } => {
  const record = offline ? recordedTracks(downloaded) : undefined;
  return {
    audioIndex: asIndex(audioIndex) ?? record?.audioStreamIndex,
    subtitleIndex: asIndex(subtitleIndex) ?? record?.subtitleStreamIndex,
  };
};

// The player and its menus must all read this, or they disagree on what is selected.
export const resolveRouteTrackIndexes = (
  route: RouteTracks,
): { audioIndex: number | undefined; subtitleIndex: number } => {
  const { audioIndex, subtitleIndex } = routeTrackSelection(route);
  return { audioIndex, subtitleIndex: subtitleIndex ?? SUBTITLES_OFF };
};
