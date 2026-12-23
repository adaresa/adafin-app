import { useCallback, useRef } from "react";
import type { ViewInstance } from "react-native";
import { rememberTVFocus } from "@/utils/tvFocusReturn";

/** For a page's card or button: a panel opened from it gives the focus back to it. */
export const useRememberedFocus = (
  refSetter?: (ref: ViewInstance | null) => void,
  onFocus?: () => void,
) => {
  const view = useRef<ViewInstance | null>(null);
  const setView = useCallback(
    (instance: ViewInstance | null) => {
      view.current = instance;
      refSetter?.(instance);
    },
    [refSetter],
  );
  const reportFocus = useCallback(() => {
    rememberTVFocus(view.current);
    onFocus?.();
  }, [onFocus]);
  return { setView, reportFocus };
};
