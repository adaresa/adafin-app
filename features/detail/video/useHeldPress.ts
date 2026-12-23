import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useState } from "react";

/**
 * A press that waits: made before `ready`, it runs as soon as `ready` is true.
 * Leaving the screen forgets it, so nothing starts over another page.
 */
export function useHeldPress(press: () => void, ready: boolean): () => void {
  const focused = useIsFocused();
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!held || (focused && !ready)) return;
    setHeld(false);
    if (focused) press();
  }, [held, focused, ready, press]);

  return useCallback(() => {
    if (ready) press();
    else setHeld(true);
  }, [ready, press]);
}
