import { atom } from "jotai";

export type TVOptionItem<T = any> = {
  label: string;
  sublabel?: string;
  value: T;
  selected: boolean;
};

export type TVOptionModalState = {
  title: string;
  options: TVOptionItem[];
  onSelect: (value: any) => void;
  cardWidth?: number;
  cardHeight?: number;
  /**
   * Run onSelect after the modal is dismissed: only when it navigates, which the
   * open modal route would swallow. State-only callers would lose TV focus.
   */
  deferApplyUntilDismissed?: boolean;
} | null;

export const tvOptionModalAtom = atom<TVOptionModalState>(null);
