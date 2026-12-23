import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";
import { TV_NAV_BAR_FOCUSED } from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { TV_FOCUS_ATTEMPTS_MS, tvFocusMoves } from "@/utils/tvFocusReturn";

/**
 * A cold start is still busy after the usual attempts and has taken none of
 * them. These come only while nothing at all has the focus.
 */
const LATE_ATTEMPTS_MS = [1200, 1800, 2600, 3600];

/** The row's new order arrives about this long after the player closes. */
const RETURN_MS = 2500;

/**
 * Which card holds the focus when Android would choose another: at the start
 * the tab bar asks for it too, and after watching something its card moves to
 * the front while the focus stays on the place it had.
 */
export const useTVHeroFocus = (
  ids: readonly string[],
  takesInitialFocus: boolean,
) => {
  const views = useRef(new Map<string, ViewInstance>());
  const focusedId = useRef<string | null>(null);
  const played = useRef<string | null>(null);
  const onScreen = useIsFocused();

  // One per card, or every render would re-render every card.
  const setters = useRef(
    new Map<string, (view: ViewInstance | null) => void>(),
  );
  const refSetterOf = useCallback((id: string) => {
    const known = setters.current.get(id);
    if (known) return known;
    const setter = (view: ViewInstance | null) => {
      if (view) views.current.set(id, view);
      else views.current.delete(id);
    };
    setters.current.set(id, setter);
    return setter;
  }, []);

  const send = useCallback((id: string, late: number[] = []) => {
    let done = false;
    const before = tvFocusMoves();
    let barReached = false;
    const stopListening = eventBus.on(TV_NAV_BAR_FOCUSED, () => {
      barReached = true;
    });
    const timers = TV_FOCUS_ATTEMPTS_MS.map((delay) =>
      setTimeout(() => {
        done ||= focusedId.current === id;
        if (!done) requestTVFocus(views.current.get(id));
      }, delay),
    );
    const lateTimers = late.map((delay) =>
      setTimeout(() => {
        if (done || barReached || tvFocusMoves() !== before) return;
        requestTVFocus(views.current.get(id));
      }, delay),
    );
    return () => {
      stopListening();
      timers.concat(lateTimers).forEach(clearTimeout);
    };
  }, []);

  const first = ids[0];
  // A link can open its page over Home before Home was ever seen.
  const starts = useRef(takesInitialFocus);
  useEffect(() => {
    if (!starts.current || !first || !onScreen) return;
    starts.current = false;
    return send(first, LATE_ATTEMPTS_MS);
  }, [first, onScreen, send]);

  // Finished and gone from the row: its first card is the next best.
  const back = played.current;
  const target = back && ids.includes(back) ? back : first;
  const place = target ? ids.indexOf(target) : -1;
  useEffect(() => {
    if (!onScreen || !played.current || !target) return;
    return send(target);
  }, [onScreen, target, place, send]);
  useEffect(() => {
    if (!onScreen || !played.current) return;
    const timer = setTimeout(() => {
      played.current = null;
    }, RETURN_MS);
    return () => clearTimeout(timer);
  }, [onScreen]);

  return {
    refSetterOf,
    onCardFocus: useCallback((id: string) => {
      focusedId.current = id;
    }, []),
    onCardBlur: useCallback((id: string) => {
      if (focusedId.current === id) focusedId.current = null;
    }, []),
    onCardPlay: useCallback((id: string) => {
      played.current = id;
    }, []),
  };
};
