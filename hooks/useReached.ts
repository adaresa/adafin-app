import { useEffect, useRef } from "react";

/**
 * In a browser: a ref for an element at the end of a list, and `onReach` runs
 * when that element is about to be scrolled into view. Without `onReach`
 * nothing is watched.
 */
export const useReached = (onReach: (() => void) | undefined) => {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current || !onReach) return;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) onReach();
      },
      { rootMargin: "600px" },
    );
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [onReach]);
  return end;
};
