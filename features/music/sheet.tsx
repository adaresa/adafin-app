import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useCallback } from "react";

export const renderSheetBackdrop = (props: BottomSheetBackdropProps) => (
  <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} />
);

/** The sheet's `onChange`: closed by a swipe, it reports index -1. */
export const useCloseOnSheetDismiss = (setOpen: (open: boolean) => void) =>
  useCallback(
    (index: number) => {
      if (index === -1) setOpen(false);
    },
    [setOpen],
  );
