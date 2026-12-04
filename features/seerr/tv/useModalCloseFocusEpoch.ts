import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { tvIssueModalAtom } from "@/utils/atoms/tvIssueModal";
import { tvRequestModalAtom } from "@/utils/atoms/tvRequestModal";
import { tvSeasonSelectModalAtom } from "@/utils/atoms/tvSeasonSelectModal";

/**
 * A number that goes up once a Seerr modal has closed and the screen has its
 * focus back, to key the row that should take the focus again.
 *
 * Android TV restores focus to nothing when a modal route closes. The row
 * remounts once the modal is gone: hasTVPreferredFocus is only reliably
 * honored at mount, so a remount pulls the focus where a requestTVFocus on
 * an existing view is refused. The atom is the open→closed signal, but a
 * modal's close() nulls it before router.back(), while its focus trap is
 * still mounted, so the remount also waits for the screen's focus, which
 * only lands once the pop has finished.
 */
export function useModalCloseFocusEpoch(isFocused: boolean) {
  const seasonModalOpen = useAtomValue(tvSeasonSelectModalAtom) !== null;
  const requestModalOpen = useAtomValue(tvRequestModalAtom) !== null;
  const issueModalOpen = useAtomValue(tvIssueModalAtom) !== null;
  const modalOpen = seasonModalOpen || requestModalOpen || issueModalOpen;
  const modalWasOpenRef = useRef(false);
  const [focusEpoch, setFocusEpoch] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (modalOpen) {
      modalWasOpenRef.current = true;
      return;
    }
    if (!modalWasOpenRef.current || !isFocused) return;
    // Not before the idle task runs: a blur in between cancels it, and the
    // focus that comes back must schedule one again.
    const task = requestIdleCallback(() => {
      modalWasOpenRef.current = false;
      setFocusEpoch((epoch) => epoch + 1);
    });
    return () => cancelIdleCallback(task);
  }, [isFocused, modalOpen]);

  return focusEpoch;
}
