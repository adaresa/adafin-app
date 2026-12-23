import { useIsFocused } from "expo-router";
import { useSetAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import {
  FOCUS_TV_NAV_BAR,
  TV_NAV_BAR_FOCUSED,
  tvHomeScrolledAtom,
} from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { scaleSize } from "@/utils/scaleSize";
import {
  bringTVFocus,
  tvFocusHolder,
  tvFocusMoves,
} from "@/utils/tvFocusReturn";

/** From here on a row would run under the tab bar. */
const SCROLLED = scaleSize(60);

/** For so long after a page over Home closes, the bar holds the focus only because Android put it there. */
const RETURN_MS = 1000;

/** Home scrolls under the tab bar: it hides the bar on the way down, and Back brings both back. */
export const useTVHomeScroll = () => {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const setScrolled = useSetAtom(tvHomeScrolledAtom);
  const scrolled = useRef(false);
  const onScreen = useIsFocused();

  const onScroll = useCallback(
    ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrolled.current = nativeEvent.contentOffset.y > SCROLLED;
      setScrolled(scrolled.current);
    },
    [setScrolled],
  );
  useEffect(() => () => setScrolled(false), [setScrolled]);

  // Back from a page opened here, the focus belongs to the card that opened it,
  // and the page stays where it was.
  const away = useRef(false);
  const returnedAt = useRef(Number.NEGATIVE_INFINITY);
  const movesBefore = useRef(tvFocusMoves());
  const opener = useRef<ViewInstance | null>(null);
  useEffect(() => {
    if (!onScreen) {
      away.current = true;
      opener.current =
        tvFocusMoves() === movesBefore.current ? null : tvFocusHolder();
      return;
    }
    if (!away.current) return;
    away.current = false;
    returnedAt.current = Date.now();
    if (opener.current) return bringTVFocus(() => opener.current);
  }, [onScreen]);

  useEffect(
    () =>
      eventBus.on(TV_NAV_BAR_FOCUSED, () => {
        if (away.current || Date.now() - returnedAt.current < RETURN_MS) return;
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }),
    [],
  );

  useTVBackPress(() => {
    if (Platform.OS !== "android" || !onScreen || !scrolled.current)
      return false;
    eventBus.emit(FOCUS_TV_NAV_BAR);
    return true;
  }, [onScreen]);

  return { scrollRef, onScroll };
};
