import { replaceEqualDeep } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";

/**
 * The last render's models where they equal the new ones, as React Query
 * shares unchanged answers: a refetch that brings the same data rebuilds
 * Home's cards and hero pages as new objects, and this hands back the old
 * ones, so memoised rows and cards skip the render. Plain objects and arrays
 * compare by value, functions and anything else by identity.
 */
export const useSharedModels = <T>(next: T): T => {
  const last = useRef(next);
  const shared = useMemo(() => replaceEqualDeep(last.current, next), [next]);
  useEffect(() => {
    last.current = shared;
  }, [shared]);
  return shared;
};
