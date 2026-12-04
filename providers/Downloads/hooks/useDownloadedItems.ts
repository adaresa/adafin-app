import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { getAllDownloadedItems } from "../database";
import type { DownloadedItem } from "../types";

const NO_ITEMS: DownloadedItem[] = [];

/**
 * Reads the downloaded items again whenever `refreshKey` changes. Only the first read waits a
 * tick after mount (consumers get `[]` until then); later reads run in the render that brings
 * the key, so the key and list commit together. TV never reads.
 */
export const useDownloadedItems = (refreshKey: number): DownloadedItem[] => {
  const [firstReadDue, setFirstReadDue] = useState(false);

  useEffect(() => {
    if (Platform.isTV) return;
    const timer = setTimeout(() => setFirstReadDue(true), 0);
    return () => clearTimeout(timer);
  }, []);

  // Read in render, a damaged index throws to the nearest error boundary.
  return useMemo(
    () => (firstReadDue ? getAllDownloadedItems() : NO_ITEMS),
    [firstReadDue, refreshKey],
  );
};
