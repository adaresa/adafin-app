import { useIsFocused } from "expo-router";
import { useSetAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollViewInstance,
} from "react-native";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import {
  FOCUS_TV_NAV_BAR,
  TV_NAV_BAR_FOCUSED,
  tvHomeScrolledAtom,
} from "@/utils/atoms/tvNavBar";
import { eventBus } from "@/utils/eventBus";
import { scaleSize } from "@/utils/scaleSize";

/** From here on a row would run under the tab bar. */
const SCROLLED = scaleSize(60);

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

  useEffect(
    () =>
      eventBus.on(TV_NAV_BAR_FOCUSED, () =>
        scrollRef.current?.scrollTo({ y: 0, animated: true }),
      ),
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
