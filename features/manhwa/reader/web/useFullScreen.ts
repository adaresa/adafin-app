import { useCallback, useEffect, useState } from "react";

const leave = () => {
  if (document.fullscreenElement) void document.exitFullscreen();
};

/** The whole page goes full screen, so the next chapter stays in it. */
export const useFullScreen = () => {
  const [on, setOn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const look = () => setOn(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", look);
    return () => {
      document.removeEventListener("fullscreenchange", look);
      // The browser's Back; between chapters the address is still a reader's.
      if (!window.location.pathname.includes("/manhwa-reader/")) leave();
    };
  }, []);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) leave();
    else void document.documentElement.requestFullscreen().catch(() => {});
  }, []);
  // An iPhone's browser has none.
  return { on, toggle: document.fullscreenEnabled ? toggle : undefined, leave };
};
