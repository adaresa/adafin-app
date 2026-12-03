import { Image as ExpoImage } from "expo-image";
import type { CardImage } from "./cardModel";

/** Covers remembered as admitted; past this the oldest are forgotten. */
const ADMISSIONS_KEPT = 500;

/** Each cover's admission, by address, shared by every card that shows it. */
const admissions = new Map<string, Promise<void>>();

const onDisk = async (uri: string): Promise<boolean> => {
  try {
    return Boolean(await ExpoImage.getCachePathAsync(uri));
  } catch {
    return false;
  }
};

/**
 * Waits until an image with a request budget may load: a manhwa cover takes a
 * slot of the bridge's `maxConcurrentRequests`, which the reader's pages need.
 *
 * Each address is admitted once, however many cards show it: a series page's
 * chapter rows all show the series cover, and each used to fetch it in a slot
 * of its own. A cover already in the disk cache takes no slot at all. An
 * admission whose fetch failed is forgotten, so the next card tries again.
 *
 * The prefetch is used for its place in the queue: a miss still lets the
 * image try on its own, so a picture never depends on it.
 */
export const admitImage = (
  uri: string,
  headers: Record<string, string> | undefined,
  admit: NonNullable<CardImage["admit"]>,
): Promise<void> => {
  const known = admissions.get(uri);
  if (known) return known;
  const admission = (async () => {
    if (await onDisk(uri)) return true;
    return Boolean(
      await admit(() =>
        ExpoImage.prefetch(uri, { cachePolicy: "disk", headers }).catch(
          () => false,
        ),
      ),
    );
  })()
    .catch(() => false)
    .then((loaded) => {
      if (!loaded && admissions.get(uri) === admission) admissions.delete(uri);
    });
  admissions.set(uri, admission);
  if (admissions.size > ADMISSIONS_KEPT) {
    const oldest = admissions.keys().next().value;
    if (oldest !== undefined) admissions.delete(oldest);
  }
  return admission;
};

/** Forgets every admission; for tests. */
export const forgetImageAdmissions = () => admissions.clear();
