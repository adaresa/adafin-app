import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether VoiceOver or TalkBack is running: nothing may go away by itself then. */
const useScreenReader = (): boolean => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (live) setOn(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "screenReaderChanged",
      setOn,
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return on;
};

/**
 * Hides the controls once nobody has touched them for a while. `active` says
 * when that is wanted: the video runs and nothing is open or being dragged.
 * Returns what a touch calls to start the wait again.
 */
export const useAutoHide = ({
  active,
  timeout,
  onHide,
}: {
  active: boolean;
  timeout: number;
  onHide: () => void;
}) => {
  const screenReader = useScreenReader();
  const armed = active && !screenReader;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latestHide = useRef(onHide);
  latestHide.current = onHide;

  const restart = useCallback(() => {
    clearTimeout(timer.current);
    if (!armed) return;
    timer.current = setTimeout(() => latestHide.current(), timeout);
  }, [armed, timeout]);

  useEffect(() => {
    restart();
    return () => clearTimeout(timer.current);
  }, [restart]);

  return restart;
};
