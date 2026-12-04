import { resolveFinalPositionMs } from "./resolveFinalPositionMs";

export type TeardownSession = {
  committed: boolean;
  awaitingLoad: boolean;
  positionMs: number;
};

// Before its own onLoad, the native position is still the outgoing stream's: the
// tracked one is used, or the incoming item would stop where the previous one ended.
export function resolveTeardownReport(
  session: TeardownSession,
  finalPositionSec: number | undefined,
): number | null {
  if (!session.committed) return null;
  if (session.awaitingLoad) return session.positionMs;
  return resolveFinalPositionMs(session.positionMs, finalPositionSec);
}
