import { useNavigation } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

/**
 * Hides the iPhone's status bar with the reader's controls. iOS asks the screen on top, so
 * SystemBars does nothing there; Android's bars stay hidden by the reader's layout.
 */
export const useReaderStatusBar = (visible: boolean) => {
  const navigation = useNavigation();

  useEffect(() => {
    if (Platform.OS !== "ios" || Platform.isTV) return;
    navigation.setOptions({
      statusBarHidden: !visible,
      statusBarAnimation: "fade",
    });
  }, [navigation, visible]);

  // The loading and error screens share this route, and show their own back button.
  useEffect(() => {
    if (Platform.OS !== "ios" || Platform.isTV) return;
    return () => navigation.setOptions({ statusBarHidden: false });
  }, [navigation]);
};
