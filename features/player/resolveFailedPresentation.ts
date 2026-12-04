export type FailedPresentationOutcome =
  | "closed"
  | "restore"
  | "player-gone"
  | "unpresented";

// "player-gone": dismiss() with nothing presented resolves silently, so the ref is
// cleared by the caller, or every later play takes the replace path against no player.
export function resolveFailedPresentation(input: {
  sessionIsCurrent: boolean;
  swapped: boolean;
  playerPresented: boolean;
}): FailedPresentationOutcome {
  if (!input.sessionIsCurrent) return "closed";
  if (!input.swapped) return "unpresented";
  return input.playerPresented ? "restore" : "player-gone";
}
