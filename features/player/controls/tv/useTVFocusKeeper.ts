import { useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { TV_FOCUS_ATTEMPTS_MS } from "@/utils/tvFocusReturn";

/**
 * Moves the focus to `target` whenever that changes, and back to it whenever
 * nothing holds the focus. `focused` is what holds it now, by the same names.
 */
export function useTVFocusKeeper({
  target,
  view,
  focused,
}: {
  /** Null leaves the focus alone. */
  target: string | null;
  view: ViewInstance | null | undefined;
  focused: string | null;
}) {
  /** The last target the focus reached. */
  const reached = useRef<string | null>(null);
  const lost = focused === null;

  useEffect(() => {
    if (target === null) reached.current = null;
    else if (focused === target) reached.current = target;
  }, [target, focused]);

  useEffect(() => {
    if (target === null || !view) return;
    if (!lost && reached.current === target) return;
    const timers = TV_FOCUS_ATTEMPTS_MS.map((delay) =>
      setTimeout(() => requestTVFocus(view), delay),
    );
    return () => timers.forEach(clearTimeout);
    // `focused` itself, so that reaching the target ends the attempts.
  }, [target, view, focused, lost]);
}
