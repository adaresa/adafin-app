import { atom } from "jotai";
import type { TideIconName } from "@/design/components/TideIcon";

export type TVOptionItem<T = any> = {
  label: string;
  sublabel?: string;
  icon?: TideIconName;
  /** What is chosen now, at the end of the row. */
  detail?: string;
  value: T;
  selected: boolean;
  /** A heading over this row. */
  section?: string;
  /** Opens here, in the same panel, instead of choosing the row. */
  page?: TVOptionPage;
};

export type TVOptionPage<T = any> = {
  title: string;
  options: TVOptionItem<T>[];
  onSelect: (value: T) => void;
};

export type TVOptionModalState =
  | (TVOptionPage & {
      /**
       * Run onSelect after the modal is dismissed: only when it navigates, which the
       * open modal route would swallow. State-only callers would lose TV focus.
       */
      deferApplyUntilDismissed?: boolean;
    })
  | null;

export const tvOptionModalAtom = atom<TVOptionModalState>(null);
