import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform } from "react-native";
import { useActionSheet } from "@/hooks/useActionSheet";

interface ConfirmDeleteOptions {
  title?: string;
  message?: string;
  /** Defaults to `common.delete`. */
  confirmLabel?: string;
  onConfirm: () => void;
}

/**
 * The "are you sure?" prompt for every delete: an action sheet on phones, an
 * Alert on TV (a remote can't navigate sheets). Feedback is the caller's.
 */
export const useConfirmDelete = () => {
  const { t } = useTranslation();
  const { showActionSheetWithOptions } = useActionSheet();

  return useCallback(
    ({ title, message, confirmLabel, onConfirm }: ConfirmDeleteOptions) => {
      const confirmText = confirmLabel ?? t("common.delete");
      const cancelText = t("common.cancel");

      if (Platform.isTV) {
        Alert.alert(title ?? confirmText, message, [
          { text: cancelText, style: "cancel" },
          { text: confirmText, style: "destructive", onPress: onConfirm },
        ]);
        return;
      }

      showActionSheetWithOptions(
        {
          title,
          message,
          options: [confirmText, cancelText],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (selectedIndex) => {
          if (selectedIndex === 0) onConfirm();
        },
      );
    },
    [t, showActionSheetWithOptions],
  );
};
