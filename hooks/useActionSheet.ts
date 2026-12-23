import {
  type ActionSheetOptions,
  type ActionSheetProps,
  useActionSheet as useLibraryActionSheet,
} from "@expo/react-native-action-sheet";
import { useCallback } from "react";
import { Platform } from "react-native";
import { tide } from "@/design/colors";
import { useTVOptionModal } from "./useTVOptionModal";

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

export interface AppActionSheetOptions extends ActionSheetOptions {
  /** The choice in use, for a sheet of choices. Android marks it; the system's sheet can't. */
  checkedButtonIndex?: number;
}

type Callback = Parameters<ActionSheetProps["showActionSheetWithOptions"]>[1];

type Presenter = (options: AppActionSheetOptions, callback: Callback) => void;

// Read when a sheet opens. From the modal's context, every poster with an item
// menu would render again each time any sheet opens or closes.
let presenter: Presenter | null = null;

/** `ActionSheetHost`'s: draws the sheets on Android phones. */
export const setActionSheetPresenter = (next: Presenter | null) => {
  presenter = next;
};

/** On a TV the sheet's choices are the side panel's rows; Back cancels. */
const useTVActionSheet = () => {
  const { showOptions } = useTVOptionModal();
  const show = useCallback(
    (sheet: AppActionSheetOptions, callback: Callback) =>
      showOptions({
        title: sheet.title ?? "",
        options: sheet.options.flatMap((label, index) =>
          index === sheet.cancelButtonIndex ||
          (Array.isArray(sheet.disabledButtonIndices) &&
            sheet.disabledButtonIndices.includes(index))
            ? []
            : [
                {
                  label,
                  value: index,
                  selected: index === sheet.checkedButtonIndex,
                },
              ],
        ),
        onSelect: callback,
        // A choice may open a page, which the panel's own route would swallow.
        deferApplyUntilDismissed: true,
      }),
    [showOptions],
  );
  return { showActionSheetWithOptions: show };
};

/** The library's hook, in the app's dark look; on an Android phone, the app's own menu sheet. */
const usePhoneActionSheet = () => {
  const { showActionSheetWithOptions } = useLibraryActionSheet();

  const show = useCallback(
    (sheet: AppActionSheetOptions, callback: Callback) => {
      if (presenter) {
        presenter(sheet, callback);
        return;
      }
      const { checkedButtonIndex: _, ...options } = sheet;
      showActionSheetWithOptions(
        {
          ...DARK_SHEET,
          ...options,
          containerStyle: {
            backgroundColor: tide.surface2,
            ...options.containerStyle,
          },
        },
        callback,
      );
    },
    [showActionSheetWithOptions],
  );

  return { showActionSheetWithOptions: show };
};

export const useActionSheet = Platform.isTV
  ? useTVActionSheet
  : usePhoneActionSheet;
