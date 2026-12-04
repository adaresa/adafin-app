import { atom } from "jotai";

export type TVIssueModalState = {
  title: string;
  /** Seerr's media id for the title (its mediaInfo), not TMDB's. */
  mediaId: number;
} | null;

export const tvIssueModalAtom = atom<TVIssueModalState>(null);
