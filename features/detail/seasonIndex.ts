import { atom } from "jotai";

export type SeasonIndexState = {
  [seriesId: string]: number | string | null | undefined;
};

/** The season open on each show's page: its index number, or its name when it has none. */
export const seasonIndexAtom = atom<SeasonIndexState>({});
