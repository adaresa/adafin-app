import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { HOME_HERO_DWELL_MS } from "@/constants/Home";
import { useAppActive } from "@/hooks/useAppActive";

/** How long a drag's end waits for momentum before it counts as rest. */
export const HERO_END_SETTLE_MS = 120;

/** The page after `index`, the first again after the last; none with one page. */
export const nextHeroPage = (index: number, count: number): number | null =>
  count < 2 ? null : (index + 1) % count;

/*
 * A looping hero's list carries a copy of the last page before the first and
 * a copy of the first after the last. Page `p` sits in slot `p + 1`.
 *
 * A move made from code never ends on a copy: across the seam it first jumps,
 * unseen, to the copy of the page it is on, then slides on to a page of its
 * own. Only a finger leaves the list on a copy, and the list jumps from there
 * on the UI thread once it rests (`heroRest`): at the momentum's end, or
 * when a drag ends with nothing left to slide (iOS sends no momentum then).
 */

/** How a hero gets from page `from` to page `to`: the slot it slides to, and the slot it first jumps to across a looping hero's seam, so it keeps its direction. */
export const heroMove = (
  from: number,
  to: number,
  count: number,
  looped: boolean,
): { via: number | null; slot: number } => {
  if (!looped) return { via: null, slot: to };
  // With two pages either way is across the seam: it goes forward.
  if (from === count - 1 && to === 0) return { via: 0, slot: 1 };
  if (count > 2 && from === 0 && to === count - 1) {
    return { via: count + 1, slot: count };
  }
  return { via: null, slot: to + 1 };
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

/**
 * What a list resting at `offset` still has to do: `jump` there unseen, from
 * a copy to the page it shows, then `slide` to a page it stopped short of
 * (Android can leave a paging list between two pages when a quick flick
 * catches it mid-slide). None when it rests on a page's own slot.
 */
export const heroRest = (
  offset: number,
  pageWidth: number,
  count: number,
  looped: boolean,
): { jump: number | null; slide: number | null } | null => {
  "worklet";
  if (pageWidth <= 0 || count < 1) return null;
  const slot = Math.round(offset / pageWidth);
  const off = offset - slot * pageWidth;
  const between = Math.abs(off) >= 1;
  let own = slot;
  if (looped) {
    if (slot <= 0) own = count;
    else if (slot > count) own = 1;
  } else {
    own = Math.max(0, Math.min(slot, count - 1));
  }
  if (own === slot && !between) return null;
  const target = own * pageWidth;
  return {
    jump: looped && own !== slot ? target + (between ? off : 0) : null,
    slide: between ? target : null,
  };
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
  /** Moves the list to a slot; the hook keeps the index itself. */
  scrollTo: (slot: number, animated: boolean) => void;
  /**
   * Counts the moves made from code. The list hands the count it saw back
   * with each drag and momentum end, so an end that a later move overtook
   * is dropped.
   */
  onMove?: (move: number) => void;
  /**
   * A drag ended and no momentum followed: the list takes itself off a copy
   * if it rests on one, then calls `scroll.settled` with where it rests.
   * Without it the hook takes the drag's end as the rest.
   */
  rest?: (move: number) => void;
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
 * `handlers` on the list, call `scroll`'s from its drag and momentum events,
 * and key it with `listKey`: a new set of pages, or the loop turning on or
 * off, starts it again at the first page.
 */
export const useHeroAutoAdvance = ({
  count,
  pageWidth,
  scrollTo,
  onMove,
  rest,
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
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const restRef = useRef(rest);
  restRef.current = rest;

  const moves = useRef(0);
  const countMove = () => {
    moves.current += 1;
    onMoveRef.current?.(moves.current);
  };
  const draggingNow = useRef(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dropEnd = () => {
    if (endTimer.current !== null) clearTimeout(endTimer.current);
    endTimer.current = null;
  };
  useEffect(() => dropEnd, []);
  // Ends from the old list are about pages it no longer shows.
  useEffect(() => {
    dropEnd();
    countMove();
  }, [pagesKey]);

  /** Moves from page `from` to page `to` from code, and rests there. */
  const go = (from: number, to: number, animated: boolean) => {
    dropEnd();
    countMove();
    const { via, slot } = heroMove(from, to, count, looped);
    if (animated && via !== null) scrollToRef.current(via, false);
    scrollToRef.current(slot, animated);
    setIndex(to);
  };
  const goRef = useRef(go);
  goRef.current = go;

  /** The list came to rest at `offset`, off any copy: its page is the index. */
  const settle = (offset: number, move: number) => {
    dropEnd();
    if (move !== moves.current || pageWidth <= 0) return;
    setIndex(heroPageAt(offset, pageWidth, count, looped));
  };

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
    const timer = setTimeout(
      () => goRef.current(index, next, true),
      HOME_HERO_DWELL_MS,
    );
    return () => clearTimeout(timer);
    // The pages key restarts the wait on a new set of pages at the same index.
  }, [may, index, count, pagesKey]);

  const handlers = useMemo(
    () => ({
      onTouchStart: () => setTouching(true),
      onTouchEnd: () => setTouching(false),
      onTouchCancel: () => setTouching(false),
    }),
    [],
  );

  /** The list's drag and momentum events; `move` is the count the list saw. */
  const scroll = {
    began: () => {
      dropEnd();
      draggingNow.current = true;
      setDragging(true);
    },
    ended: (offset: number, move: number) => {
      draggingNow.current = false;
      setDragging(false);
      // Momentum follows within a frame or two, unless nothing is left to
      // slide; then the list already rests here.
      dropEnd();
      endTimer.current = setTimeout(() => {
        endTimer.current = null;
        if (draggingNow.current) return;
        if (restRef.current) restRef.current(move);
        else settle(offset, move);
      }, HERO_END_SETTLE_MS);
    },
    momentumBegan: dropEnd,
    settled: settle,
  };

  /** Moves to a page someone picked (a dot); the wait starts again there. */
  const select = (page: number) => {
    if (page === index || page < 0 || page >= count) return;
    go(index, page, !reduceMotion);
  };

  return {
    index,
    handlers,
    scroll,
    select,
    looped,
    listKey,
    held: touching || dragging,
  };
};
