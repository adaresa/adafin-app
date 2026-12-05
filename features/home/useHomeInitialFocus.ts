import { useEffect, useRef } from "react";

let takenFor: string | null = null;

// Only the first Home of a sign-in may take the initial focus: Android TV's
// tab bar remounts Home on every press, and asking again pulls the focus off
// the tab bar. `sessionKey` changes with every sign-in, the same user's too.
export const useHomeInitialFocus = (
  sessionKey: string | undefined,
): boolean => {
  const mountedFor = useRef(sessionKey);
  // Claimed only once committed: a render that never commits keeps the turn.
  const decided = useRef<boolean | null>(null);
  if (decided.current === null) {
    decided.current = !!sessionKey && takenFor !== sessionKey;
  }
  // Lost for good once the sign-in changes: switching back can reuse it.
  const lost = useRef(false);
  if (sessionKey !== mountedFor.current) lost.current = true;
  const takes = decided.current && !lost.current;

  useEffect(() => {
    if (takes && sessionKey) takenFor = sessionKey;
  }, [takes, sessionKey]);

  return takes;
};

/** For tests. */
export const resetHomeInitialFocus = () => {
  takenFor = null;
};
