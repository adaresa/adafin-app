import { atom } from "jotai";
import type { TVSubtitleSearchRequest } from "@/features/player/tv/useTVSubtitleSearch";

/** What the player's subtitle panel opens on. */
export type TVSubtitleModalState =
  | {
      kind: "style";
      delay: number;
      onDelayChange?: (seconds: number) => void;
    }
  | ({ kind: "search" } & TVSubtitleSearchRequest)
  | null;

export const tvSubtitleModalAtom = atom<TVSubtitleModalState>(null);
