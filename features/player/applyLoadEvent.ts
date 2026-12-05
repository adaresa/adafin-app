export type LoadEventSession = {
  stream: { url: string };
  awaitingLoad: boolean;
  isMuted: boolean;
  isPlaying: boolean;
  hasPlaybackStarted: boolean;
};

export type LoadEvent = { url?: string; muted?: boolean; isPlaying?: boolean };

// An in-place swap can deliver the outgoing stream's onLoad late; both platforms
// echo the requested URL exactly. The play state rides along: a stream swapped in
// while playing never pauses or resumes, and would never count as started.
export function applyLoadEvent(
  session: LoadEventSession,
  event: LoadEvent,
): boolean {
  if (event.url && event.url !== session.stream.url) return false;
  session.awaitingLoad = false;
  if (typeof event.muted === "boolean") session.isMuted = event.muted;
  if (typeof event.isPlaying === "boolean") {
    session.isPlaying = event.isPlaying;
    if (event.isPlaying) session.hasPlaybackStarted = true;
  }
  return true;
}
