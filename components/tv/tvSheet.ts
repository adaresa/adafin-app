import { Animated, Easing, StyleSheet } from "react-native";
import { TVSheetTiming } from "@/constants/TVSheet";

/** Fades a TV sheet's backdrop in and slides the sheet up from below. */
export const animateTVSheetIn = (
  overlayOpacity: Animated.Value,
  sheetTranslateY: Animated.Value,
) =>
  Animated.parallel([
    Animated.timing(overlayOpacity, {
      toValue: 1,
      duration: TVSheetTiming.fadeInMs,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }),
    Animated.timing(sheetTranslateY, {
      toValue: 0,
      duration: TVSheetTiming.slideInMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }),
  ]).start();

/** The dimmed backdrop and the bottom sheet with rounded top corners. */
export const tvSheetStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    width: "100%",
  },
  blurContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: "hidden",
  },
});
