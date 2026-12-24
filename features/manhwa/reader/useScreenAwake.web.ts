import { useEffect } from "react";

/**
 * expo-keep-awake asks once, and a browser takes the lock back whenever its
 * tab is hidden: after a look at another tab the screen would go dark.
 */
export const useScreenAwake = () => {
  useEffect(() => {
    let left = false;
    let lock: WakeLockSentinel | undefined;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      // Refused on a low battery, and missing outside a secure page.
      const given = await navigator.wakeLock
        ?.request("screen")
        .catch(() => undefined);
      if (left) void given?.release();
      else lock = given;
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      left = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
};
