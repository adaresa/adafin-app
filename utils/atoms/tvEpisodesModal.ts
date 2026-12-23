import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { atom } from "jotai";

export type TVEpisodesModalState = {
  /** The episode that is playing. */
  item: BaseItemDto;
  onPick: (episode: BaseItemDto) => void;
} | null;

export const tvEpisodesModalAtom = atom<TVEpisodesModalState>(null);
