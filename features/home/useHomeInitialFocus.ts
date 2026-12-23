import { useEffect, useRef } from "react";
import { TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { onTVFocusMove } from "@/utils/tvFocusReturn";

let takenFor: string | null = null;

// Only the first Home of a sign-in may take the initial focus: Android TV's
// tab bar remounts Home on every press, and asking again pulls the focus off
// the tab bar. `sessionKey` changes with every sign-in, the same user's too.
export const useHomeInitialFocus = (
  sessionKey: string | undefined,
): boolean => {
  const mountedFor = useRef(sessionKey);
  // Used up only once something has the focus: a cold start can mount Home
  // twice, and the first one goes before it could ask.
  const decided = useRef<boolean | null>(null);
  if (decided.current === null) {
    decided.current = !!sessionKey && takenFor !== sessionKey;
  }
  // Lost for good once the sign-in changes: switching back can reuse it.
  const lost = useRef(false);
  if (sessionKey !== mountedFor.current) lost.current = true;
  const takes = decided.current && !lost.current;

  useEffect(() => {
    if (!takes || !sessionKey) return;
    const use = () => {
      takenFor = sessionKey;
    };
    const stopCards = onTVFocusMove(use);
    const stopBar = eventBus.on(TV_NAV_BAR_FOCUSED, use);
    return () => {
      stopCards();
      stopBar();
    };
  }, [takes, sessionKey]);

  return takes;
};

/** The sign-in page calls it: a saved account can come back with the same key. */
export const resetHomeInitialFocus = () => {
  takenFor = null;
};
