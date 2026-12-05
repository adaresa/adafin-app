import { Image as ExpoImage } from "expo-image";
import type { CardImage } from "./cardModel";

const ADMISSIONS_KEPT = 500;

const admissions = new Map<string, Promise<void>>();

const onDisk = async (uri: string): Promise<boolean> => {
  try {
    return Boolean(await ExpoImage.getCachePathAsync(uri));
  } catch {
    return false;
  }
};

/**
 * A manhwa cover takes a slot of the bridge's `maxConcurrentRequests`, which
 * the reader's pages need. Each address is admitted once, however many cards
 * show it; a cover on disk takes no slot, and a failed admission is forgotten.
 * A miss still lets the image try on its own.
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

/** For tests. */
export const forgetImageAdmissions = () => admissions.clear();
