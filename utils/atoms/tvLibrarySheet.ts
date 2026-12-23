import { atom } from "jotai";

export type TVLibrarySheetOption = {
  label: string;
  value: string;
  selected: boolean;
  /** A heading over this row. */
  section?: string;
};

/** One thing a sheet lets the viewer set: a filter, the sort field, a letter. */
export type TVLibrarySheetGroup = {
  key: string;
  label: string;
  summary: string;
  options: TVLibrarySheetOption[];
  onSelect: (value: string) => void;
  /** Multi-select: the options stay up after a pick. */
  multi?: boolean;
  /** Short labels (letters), drawn as a grid of small cards. */
  compact?: boolean;
  /** The option to start on, where that is not the last chosen one. */
  startAt?: number;
};

export type TVLibrarySheetState = {
  title: string;
  groups: TVLibrarySheetGroup[];
  /** Clears every group. Only offered while something is set. */
  onReset?: () => void;
  onClose?: () => void;
} | null;

// The page keeps this current while open, so a pick shows without closing.
export const tvLibrarySheetAtom = atom<TVLibrarySheetState>(null);
