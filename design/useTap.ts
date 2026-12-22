import { useRef } from "react";
import type { GestureResponderEvent } from "react-native";

/** How far a finger may travel between down and up and still have tapped. */
const TAP_REACH = 24;

/**
 * For presses inside a list that slides: Android can miss that a quick flick
 * was a swipe, and the view that fills the page then takes it as a press.
 * Spread `area` on the view around them and wrap each press in `tap`.
 */
export const useTap = () => {
  const from = useRef<{ x: number; y: number } | null>(null);
  const tap =
    (onPress: () => void) =>
    (event?: GestureResponderEvent): void => {
      const start = from.current;
      const end = event?.nativeEvent;
      // A screen reader's press has no touch behind it.
      const moved =
        start && end?.pageX !== undefined
          ? Math.hypot(end.pageX - start.x, end.pageY - start.y)
          : 0;
      if (moved <= TAP_REACH) onPress();
    };
  const area = {
    onTouchStart: ({ nativeEvent }: GestureResponderEvent) => {
      from.current = { x: nativeEvent.pageX, y: nativeEvent.pageY };
    },
  };
  return { area, tap };
};
