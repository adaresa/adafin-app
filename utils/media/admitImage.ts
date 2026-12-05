import { Image as ExpoImage } from "expo-image";
import type { CardImage } from "./cardModel";

const ADMISSIONS_KEPT = 500;

interface Admission {
  done: Promise<void>;
  /** Cards showing the address. */
  cards: number;
  settled: boolean;
  drop: AbortController;
}

const admissions = new Map<string, Admission>();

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
 * A miss still lets the image try on its own. Each card that asks calls
 * `leaveImage` when it goes.
 */
export const admitImage = (
  uri: string,
  headers: Record<string, string> | undefined,
  admit: NonNullable<CardImage["admit"]>,
): Promise<void> => {
  const known = admissions.get(uri);
  if (known) {
    known.cards += 1;
    return known.done;
  }
  const drop = new AbortController();
  const done = (async () => {
    if (await onDisk(uri)) return true;
    return Boolean(
      await admit(
        () =>
          ExpoImage.prefetch(uri, { cachePolicy: "disk", headers }).catch(
            () => false,
          ),
        drop.signal,
      ),
    );
  })()
    .catch(() => false)
    .then((loaded) => {
      admission.settled = true;
      if (!loaded && admissions.get(uri) === admission) admissions.delete(uri);
    });
  const admission: Admission = { done, cards: 1, settled: false, drop };
  admissions.set(uri, admission);
  if (admissions.size > ADMISSIONS_KEPT) {
    const oldest = admissions.keys().next().value;
    if (oldest !== undefined) admissions.delete(oldest);
  }
  return done;
};

/**
 * A card showing the address went. Once no card shows it, a load still
 * waiting for its slot is dropped, so the slot goes to covers on screen.
 */
export const leaveImage = (uri: string) => {
  const admission = admissions.get(uri);
  if (!admission || admission.settled) return;
  admission.cards -= 1;
  if (admission.cards > 0) return;
  admissions.delete(uri);
  admission.drop.abort();
};

/** For tests. */
export const forgetImageAdmissions = () => admissions.clear();
