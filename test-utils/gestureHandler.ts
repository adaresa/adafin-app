import { View } from "react-native";

type Handler = (event: object, success: boolean) => void;

/** The last tap gesture's end, for a spec to call. */
export const lastTap: { end?: Handler } = {};

const chain = (own: object = {}) => {
  const gesture: Record<string, unknown> = {};
  for (const method of [
    "activeOffsetX",
    "hitSlop",
    "activeOffsetY",
    "minDistance",
    "maxDuration",
    "onBegin",
    "onStart",
    "onUpdate",
    "onEnd",
    "onFinalize",
  ]) {
    gesture[method] = () => gesture;
  }
  return Object.assign(gesture, own);
};

/** `react-native-gesture-handler`, with gestures that never fire by themselves. */
export const gestureHandlerModule = {
  GestureDetector: ({ children }: { children: unknown }) => children,
  Gesture: {
    Pan: () => chain(),
    Tap: () => {
      const tap = chain({
        onEnd: (handler: Handler) => {
          lastTap.end = handler;
          return tap;
        },
      });
      return tap;
    },
    Race: () => chain(),
  },
  Pressable: View,
  // RoundButton presses through the legacy component since gesture handler 3.
  LegacyPressable: View,
};
