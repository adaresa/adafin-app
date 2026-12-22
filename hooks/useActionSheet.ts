import {
  type ActionSheetProps,
  useActionSheet as useLibraryActionSheet,
} from "@expo/react-native-action-sheet";
import { useCallback, useEffect } from "react";
import {
  type EdgeInsets,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { sideInsetPadding } from "@/utils/sideInsetPadding";

// The app is dark whatever mode the phone is in, and the library's own colours
// are a white sheet. iOS draws the system sheet: it reads only the first line.
const DARK_SHEET = {
  userInterfaceStyle: "dark",
  textStyle: { color: tide.text },
  titleTextStyle: { color: tide.text2 },
  messageTextStyle: { color: tide.text2 },
  separatorStyle: { backgroundColor: tide.surface3 },
  destructiveColor: tide.danger,
} as const;

// Read when a sheet opens. Subscribed in the hook, every poster with an item
// menu re-rendered each time the player toggled the system bars.
let currentInsets: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Rendered once in the root layout, under expo-router's safe area provider. */
export const ActionSheetInsets = () => {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    currentInsets = insets;
  }, [insets]);
  return null;
};

/** The library's hook, in the app's dark look and padded clear of the Android navigation bar it ignores. */
export const useActionSheet = (): ActionSheetProps => {
  const { showActionSheetWithOptions } = useLibraryActionSheet();

  const show = useCallback<ActionSheetProps["showActionSheetWithOptions"]>(
    (options, callback) =>
      showActionSheetWithOptions(
        {
          ...DARK_SHEET,
          ...options,
          containerStyle: {
            backgroundColor: tide.surface2,
            paddingBottom: currentInsets.bottom,
            ...sideInsetPadding(currentInsets),
            ...options.containerStyle,
          },
        },
        callback,
      ),
    [showActionSheetWithOptions],
  );

  return { showActionSheetWithOptions: show };
};
