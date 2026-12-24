import { useEffect, useRef } from "react";

/**
 * In a browser: a ref for an element at the end of a list, and `onReach` runs
 * when that element is about to be scrolled into view. Without `onReach`
 * nothing is watched. It runs once per approach: a caller whose new items may not
 * push the end away again passes a new `onReach`, or none while it loads.
 */
export const useReached = (onReach: (() => void) | undefined) => {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current || !onReach) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onReach();
      },
      // The page's own scrolling, and a strip's inside it.
      { rootMargin: "600px", scrollMargin: "600px" },
    );
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [onReach]);
  return end;
};
