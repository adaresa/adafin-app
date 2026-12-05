// Request covers' share of the manhwa request budget. A results list isn't
// virtualized, so every row's cover asks at once; without a cap of their own
// they would fill manhwaLimiter's queue, and the next poll, a details fetch
// or Request would wait behind all of them.
import { MANHWA_REQUEST_COVERS_AT_ONCE } from "@/constants/Manhwa";
import { Limiter } from "@/features/manhwa/session/limiter";
import { manhwaLimiter } from "@/features/manhwa/session/state";

const coverLimiter = new Limiter(MANHWA_REQUEST_COVERS_AT_ONCE);

/**
 * A cover's first load: one of a few cover places, then a request slot at
 * low priority, so JSON calls waiting for a slot go first. `drop` (no card
 * shows the cover any more, as when the search changes) gives up its place.
 */
export const admitRequestCover = (
  load: () => Promise<unknown>,
  drop?: AbortSignal,
) =>
  coverLimiter.run(
    () => manhwaLimiter.run(load, { priority: "low", signal: drop }),
    { signal: drop },
  );
