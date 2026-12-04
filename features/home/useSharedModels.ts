import { replaceEqualDeep } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

// Hands back the last render's models where they are equal, so memoised rows
// skip the render. Plain objects and arrays compare by value, the rest by identity.
export const useSharedModels = <T>(next: T): T => {
  const last = useRef(next);
  const shared = useMemo(() => replaceEqualDeep(last.current, next), [next]);
  useEffect(() => {
    last.current = shared;
  }, [shared]);
  return shared;
};
