import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { atom } from "jotai";
import type { Track } from "@/features/player/controls/types";
import type { TVSubtitleTab } from "@/features/player/subtitleModal/useTVSubtitleDownload";

export type TVSubtitleModalState = {
  item: BaseItemDto;
  mediaSourceId?: string | null;
  subtitleTracks: Track[];
  currentSubtitleIndex: number;
  subtitleDelay?: number;
  /** The tab it opens on: the tracks unless told otherwise. */
  initialTab?: TVSubtitleTab;
  onSubtitleDelayChange?: (seconds: number) => void;
  onDisableSubtitles?: () => void;
  onServerSubtitleDownloaded?: () => void;
  onLocalSubtitleDownloaded?: (path: string) => void;
  refreshSubtitleTracks?: () => Promise<Track[]>;
  /**
   * Run after the modal is dismissed: only when `setTrack` navigates (burn-in
   * switch), which the open modal route would swallow. State-only callers would
   * lose focus.
   */
  deferApplyUntilDismissed?: boolean;
} | null;

export const tvSubtitleModalAtom = atom<TVSubtitleModalState>(null);
