import type { ViewInstance } from "react-native";

// react-native-tvos adds requestTVFocus() to every View at runtime; its type lacks it.
type TVFocusableInstance = ViewInstance & { requestTVFocus?: () => void };

/** Not `focus()`, which react-native-tvos only dispatches for text inputs. No-op off TV. */
export const requestTVFocus = (view: ViewInstance | null | undefined) => {
  (view as TVFocusableInstance | null | undefined)?.requestTVFocus?.();
};
