import {
  type ActionSheetProps,
  useActionSheet as useLibraryActionSheet,
} from "@expo/react-native-action-sheet";
import { useCallback, useEffect } from "react";
import {
  type EdgeInsets,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { sideInsetPadding } from "@/utils/sideInsetPadding";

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

/** The library's hook, padded clear of the Android navigation bar it ignores. */
export const useActionSheet = (): ActionSheetProps => {
  const { showActionSheetWithOptions } = useLibraryActionSheet();

  const show = useCallback<ActionSheetProps["showActionSheetWithOptions"]>(
    (options, callback) =>
      showActionSheetWithOptions(
        {
          ...options,
          containerStyle: {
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
