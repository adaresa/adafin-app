import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";

/** The page after `index`, the first again after the last; none with one page. */
export const nextHeroPage = (index: number, count: number): number | null =>
  count < 2 ? null : (index + 1) % count;

export interface HeroAdvanceState {
  count: number;
  /** A finger is on the hero or dragging it. */
  held: boolean;
  focused: boolean;
  /** The app is in the foreground. */
  active: boolean;
  reduceMotion: boolean;
}

export const heroMayAdvance = ({
  count,
  held,
  focused,
  active,
  reduceMotion,
}: HeroAdvanceState): boolean =>
  count > 1 && !held && focused && active && !reduceMotion;

const useAppActive = () => {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) =>
      setActive(state === "active"),
    );
    return () => subscription.remove();
  }, []);
  return active;
};

interface Options {
  count: number;
  pageWidth: number;
  /** Moves the list to a page; the hook keeps the index itself. */
  scrollTo: (index: number) => void;
  /** A new value means a new set of pages, which starts at the first. */
  resetKey: string;
}

/**
 * Moves a paging hero to its next page after `HOME_HERO_DWELL_MS`, wrapping
 * after the last. A touch or drag holds it and the wait starts again from the
 * page it is left on; it stays still while its screen is away, the app is in
 * the background, or Reduce Motion is on. Spread `handlers` on the list.
 */
export const useHeroAutoAdvance = ({
  count,
  pageWidth,
  scrollTo,
  resetKey,
}: Options) => {
  const focused = useIsFocused();
  const active = useAppActive();
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [pagesKey, setPagesKey] = useState(resetKey);
  if (pagesKey !== resetKey) {
    setPagesKey(resetKey);
    setIndex(0);
  }

  const scrollToRef = useRef(scrollTo);
  scrollToRef.current = scrollTo;

  const may = heroMayAdvance({
    count,
    held: touching || dragging,
    focused,
    active,
    reduceMotion,
  });

  useEffect(() => {
    if (!may) return;
    const next = nextHeroPage(index, count);
    if (next === null) return;
    const timer = setTimeout(() => {
      scrollToRef.current(next);
      // Android sends no momentum end for a scroll made from code.
      setIndex(next);
    }, HOME_HERO_DWELL_MS);
    return () => clearTimeout(timer);
    // The pages key restarts the wait on a new set of pages at the same index.
  }, [may, index, count, pagesKey]);

  const handlers = useMemo(
    () => ({
      onTouchStart: () => setTouching(true),
      onTouchEnd: () => setTouching(false),
      onTouchCancel: () => setTouching(false),
      onScrollBeginDrag: () => setDragging(true),
      onScrollEndDrag: () => setDragging(false),
      onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (pageWidth <= 0) return;
        const at = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
        setIndex(Math.max(0, Math.min(at, count - 1)));
      },
    }),
    [pageWidth, count],
  );

  return { index, handlers };
};
