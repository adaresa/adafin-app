import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { type RefObject, useCallback, useEffect, useRef } from "react";

/**
 * Presents a BottomSheetModal while `open` and dismisses it when it goes false;
 * returns the modal's `onDismiss`. Dismisses only while the sheet is up: told
 * to dismiss with nothing on screen, the modal stays "dismissing" and ignores
 * every later present().
 */
export const useSheetOpenState = (
  sheetRef: RefObject<BottomSheetModal | null>,
  open: boolean,
) => {
  const presented = useRef(false);

  useEffect(() => {
    if (open) {
      if (!sheetRef.current) return;
      sheetRef.current.present();
      presented.current = true;
    } else if (presented.current) {
      sheetRef.current?.dismiss();
      presented.current = false;
    }
  }, [open, sheetRef]);

  // Every dismissal lands here, the modal's own included: not asked again.
  return useCallback(() => {
    presented.current = false;
  }, []);
};
