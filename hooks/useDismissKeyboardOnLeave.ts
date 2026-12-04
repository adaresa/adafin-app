import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Keyboard } from "react-native";

/**
 * Dismisses the keyboard when the screen loses focus, which covers every way
 * out (back button, swipe, hardware back, a screen on top); it would linger
 * otherwise. For pushed screens with a text input.
 */
export function useDismissKeyboardOnLeave() {
  useFocusEffect(useCallback(() => () => Keyboard.dismiss(), []));
}
