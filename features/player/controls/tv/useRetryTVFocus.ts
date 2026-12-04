import { type RefObject, useEffect } from "react";
import type { ViewInstance } from "react-native";
import { requestTVFocus } from "@/utils/requestTVFocus";

const FOCUS_DELAY_MS = 50;
const FOCUS_ATTEMPTS = 5;

/**
 * Moves the focus to `target` while `active`. One call races the fade and the
 * native focus engine and sometimes does nothing, so it retries for a few frames.
 */
export function useRetryTVFocus(
  active: boolean,
  target: RefObject<ViewInstance | null> | ViewInstance | null,
) {
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let attempts = 0;
    const tryFocus = () => {
      requestTVFocus(
        target && "current" in target
          ? target.current
          : (target as ViewInstance | null),
      );
      attempts += 1;
      if (attempts < FOCUS_ATTEMPTS) {
        raf = requestAnimationFrame(tryFocus);
      }
    };
    const timeout = setTimeout(tryFocus, FOCUS_DELAY_MS);
    return () => {
      clearTimeout(timeout);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [active, target]);
}
