import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { tvIssueModalAtom } from "@/utils/atoms/tvIssueModal";
import { tvRequestModalAtom } from "@/utils/atoms/tvRequestModal";
import { tvSeasonSelectModalAtom } from "@/utils/atoms/tvSeasonSelectModal";

// Keys the row to remount after a Seerr modal closes: Android TV restores
// focus to nothing, and hasTVPreferredFocus is only honored at mount. Waits
// for the screen's focus too, as close() clears the atom before the pop ends.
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
