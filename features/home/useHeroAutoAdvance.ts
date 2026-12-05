import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { useAppActive } from "@/hooks/useAppActive";

/** The page after `index`, the first again after the last; none with one page. */
export const nextHeroPage = (index: number, count: number): number | null =>
  count < 2 ? null : (index + 1) % count;

/*
 * A looping hero's list carries a copy of the last page before the first and
 * a copy of the first after the last, so a swipe or an advance past either
 * end slides on to artwork; once it rests on a copy, the list jumps, unseen,
 * to the page the copy shows. Page `p` sits in slot `p + 1`.
 */

/** The slot a hero moves to for page `to`, from page `from`: across the seam it goes on to the copy, so it keeps its direction. */
export const heroSlot = (
  from: number,
  to: number,
  count: number,
  looped: boolean,
): number => {
  if (!looped) return to;
  // With two pages either way is across the seam: it goes forward.
  if (from === count - 1 && to === 0) return count + 1;
  if (count > 2 && from === 0 && to === count - 1) return 0;
  return to + 1;
};

/** The page a hero's list rests on at `offset`. */
export const heroPageAt = (
  offset: number,
  pageWidth: number,
  count: number,
  looped: boolean,
): number => {
  if (pageWidth <= 0 || count < 1) return 0;
  const slot = Math.round(offset / pageWidth);
  if (!looped) return Math.max(0, Math.min(slot, count - 1));
  return (((slot - 1) % count) + count) % count;
};

/** The slot a looping hero jumps to from `slot`: the page a copy shows; none for a page's own slot. */
export const heroLoopJump = (slot: number, count: number): number | null => {
  "worklet";
  if (slot <= 0) return count;
  if (slot >= count + 1) return 1;
  return null;
};

export interface HeroAdvanceState {
  count: number;
  /** A finger is on the hero or dragging it. */
  held: boolean;
  focused: boolean;
  /** The app is in the foreground. */
  active: boolean;
  reduceMotion: boolean;
  /** VoiceOver or TalkBack: it never touches the hero, so nothing would hold it. */
  screenReader: boolean;
}

export const heroMayAdvance = ({
  count,
  held,
  focused,
  active,
  reduceMotion,
  screenReader,
}: HeroAdvanceState): boolean =>
  count > 1 && !held && focused && active && !reduceMotion && !screenReader;

/**
 * A system setting that can change while the app runs. Reanimated's
 * `useReducedMotion` reads Reduce Motion once at startup, so it is not used.
 */
const useAccessibilitySetting = (
  read: () => Promise<boolean>,
  event: "reduceMotionChanged" | "screenReaderChanged",
) => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    read()
      .then((value) => {
        if (live) setOn(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(event, setOn);
    return () => {
      live = false;
      subscription.remove();
    };
  }, [read, event]);
  return on;
};

const readReduceMotion = () => AccessibilityInfo.isReduceMotionEnabled();
const readScreenReader = () => AccessibilityInfo.isScreenReaderEnabled();

interface Options {
  count: number;
  pageWidth: number;
  /** Moves the list to a slot (`heroSlot`); the hook keeps the index itself. */
  scrollTo: (slot: number, animated: boolean) => void;
  /** A new value means a new set of pages, which starts at the first. */
  resetKey: string;
  /**
   * Loops past either end. Not with one page, and not while a screen reader
   * runs: it reads the pages in order, and the copies would read twice.
   */
  loop?: boolean;
}

/**
 * Moves a paging hero to its next page after `HOME_HERO_DWELL_MS`, always
 * forward: a looping hero goes on from the last to the first, a plain one
 * wraps back. A touch or drag holds it and the wait starts again from the
 * page it is left on; it stays still while its screen is away, the app is in
 * the background, Reduce Motion is on or a screen reader runs. Spread
 * `handlers` on the list and key it with `listKey`: a new set of pages, or
 * the loop turning on or off, starts it again at the first page.
 */
export const useHeroAutoAdvance = ({
  count,
  pageWidth,
  scrollTo,
  resetKey,
  loop = false,
}: Options) => {
  const focused = useIsFocused();
  const active = useAppActive();
  const reduceMotion = useAccessibilitySetting(
    readReduceMotion,
    "reduceMotionChanged",
  );
  const screenReader = useAccessibilitySetting(
    readScreenReader,
    "screenReaderChanged",
  );
  const looped = loop && count > 1 && !screenReader;
  const listKey = `${resetKey}${looped ? "#loop" : ""}`;
  const [index, setIndex] = useState(0);
  const [touching, setTouching] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [pagesKey, setPagesKey] = useState(listKey);
  if (pagesKey !== listKey) {
    setPagesKey(listKey);
    setIndex(0);
    // The list remounts on new pages, so a finger that was down sends no end.
    setTouching(false);
    setDragging(false);
  }

  const scrollToRef = useRef(scrollTo);
  scrollToRef.current = scrollTo;

  const may = heroMayAdvance({
    count,
    held: touching || dragging,
    focused,
    active,
    reduceMotion,
    screenReader,
  });

  useEffect(() => {
    if (!may) return;
    const next = nextHeroPage(index, count);
    if (next === null) return;
    const timer = setTimeout(() => {
      scrollToRef.current(heroSlot(index, next, count, looped), true);
      // Android sends no momentum end for a scroll made from code.
      setIndex(next);
    }, HOME_HERO_DWELL_MS);
    return () => clearTimeout(timer);
    // The pages key restarts the wait on a new set of pages at the same index.
  }, [may, index, count, looped, pagesKey]);

  const handlers = useMemo(
    () => ({
      onTouchStart: () => setTouching(true),
      onTouchEnd: () => setTouching(false),
      onTouchCancel: () => setTouching(false),
      onScrollBeginDrag: () => setDragging(true),
      onScrollEndDrag: () => setDragging(false),
      onMomentumScrollEnd: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (pageWidth <= 0) return;
        setIndex(
          heroPageAt(
            event.nativeEvent.contentOffset.x,
            pageWidth,
            count,
            looped,
          ),
        );
      },
    }),
    [pageWidth, count, looped],
  );

  /** Moves to a page someone picked (a dot); the wait starts again there. */
  const select = (page: number) => {
    if (page === index || page < 0 || page >= count) return;
    scrollToRef.current(heroSlot(index, page, count, looped), !reduceMotion);
    setIndex(page);
  };

  return {
    index,
    handlers,
    select,
    looped,
    listKey,
    held: touching || dragging,
  };
};
