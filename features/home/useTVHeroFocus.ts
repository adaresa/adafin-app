import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { TV_FOCUS_ATTEMPTS_MS } from "@/utils/tvFocusReturn";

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

  const send = useCallback((id: string) => {
    let done = false;
    const timers = TV_FOCUS_ATTEMPTS_MS.map((delay) =>
      setTimeout(() => {
        done ||= focusedId.current === id;
        if (!done) requestTVFocus(views.current.get(id));
      }, delay),
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  const first = ids[0];
  const starts = useRef(takesInitialFocus);
  useEffect(() => {
    if (!starts.current || !first) return;
    starts.current = false;
    return send(first);
  }, [first, send]);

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
