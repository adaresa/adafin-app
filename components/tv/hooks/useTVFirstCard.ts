import { useCallback, useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";
import { bringTVFocus, tvFocusMoves } from "@/utils/tvFocusReturn";

/** The page's buttons take the focus while the cards load; more moves than that are the user's. */
const OWN_MOVES = 2;

/**
 * A grid opens on its first card, though its buttons are there before it. Only
 * once: a new order must leave the focus on the button that asked for it.
 * Answers with the first card's ref setter.
 */
export const useTVFirstCard = (ready: boolean) => {
  const first = useRef<ViewInstance | null>(null);
  const opened = useRef(false);
  const movesBefore = useRef(tvFocusMoves());
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    if (tvFocusMoves() - movesBefore.current > OWN_MOVES) return;
    return bringTVFocus(() => first.current);
  }, [ready]);
  return useCallback((view: ViewInstance | null) => {
    first.current = view;
  }, []);
};
