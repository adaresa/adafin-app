import { useIsFocused } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import type { ViewInstance } from "react-native";
import { bringTVFocus, tvFocusMoves } from "@/utils/tvFocusReturn";

/** By then the page's own buttons have the focus; a move after it is the user's. */
const SETTLED_MS = 800;

/**
 * A grid opens on its first card, though its buttons are there before it. Only
 * once, and only for someone who has done nothing yet: not after a step along
 * the buttons, nor with a panel open. Answers with the first card's ref setter.
 */
export const useTVFirstCard = (ready: boolean) => {
  const first = useRef<ViewInstance | null>(null);
  const opened = useRef(false);
  const onScreen = useIsFocused();
  const left = useRef(false);
  left.current ||= !onScreen;

  const settledAt = useRef<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      settledAt.current = tvFocusMoves();
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    const moved =
      settledAt.current !== null && tvFocusMoves() !== settledAt.current;
    if (moved || left.current) return;
    return bringTVFocus(() => first.current);
  }, [ready]);
  return useCallback((view: ViewInstance | null) => {
    first.current = view;
  }, []);
};
