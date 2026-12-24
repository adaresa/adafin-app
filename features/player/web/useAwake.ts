import { useCallback, useEffect, useRef, useState } from "react";

const SLEEP_AFTER_MS = 3000;

/** The controls and the pointer leave a video that plays untouched; `held` keeps them. */
export const useAwake = (held: boolean) => {
  const [awake, setAwake] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wake = useCallback(() => {
    clearTimeout(timer.current);
    setAwake(true);
    timer.current = setTimeout(() => setAwake(false), SLEEP_AFTER_MS);
  }, []);
  const sleep = useCallback(() => {
    clearTimeout(timer.current);
    setAwake(false);
  }, []);
  // Let go of, they stay for one more turn.
  useEffect(() => {
    if (!held) wake();
    return () => clearTimeout(timer.current);
  }, [held, wake]);
  return { shown: awake || held, awake, wake, sleep };
};
