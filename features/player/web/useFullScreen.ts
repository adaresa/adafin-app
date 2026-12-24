import { type RefObject, useCallback, useEffect, useState } from "react";

/** Undefined `toggle` where the browser has no full screen for a page (an iPhone). */
export const useFullScreen = (frame: RefObject<HTMLElement | null>) => {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const read = () => setActive(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", read);
    return () => {
      document.removeEventListener("fullscreenchange", read);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void frame.current?.requestFullscreen().catch(() => {});
  }, [frame]);
  return { active, toggle: document.fullscreenEnabled ? toggle : undefined };
};
