import { useNavigation } from "expo-router";
import { type ReactNode, useLayoutEffect } from "react";
import { useSharedValue } from "react-native-reanimated";

const nothing = () => {};

/** A title page has no bar of its own in a browser: the frame's stays, and Back is the browser's. */
export function useDetailHeader(
  _title: string | null | undefined,
  _headerRight?: (() => ReactNode) | null,
  _buttons = 0,
) {
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);
  const titleBottom = useSharedValue(0);
  return { onScroll: nothing, onTitleLayout: nothing, titleBottom };
}
