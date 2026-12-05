import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";

/**
 * Whether a confirmed single-item download has no media source to download. The server lists
 * sources only for playable items, but a folder, photo or book still gets a download button, so
 * the user is told rather than an error reported. Several items resolve their sources later.
 */
export const lacksMediaSource = (
  pendingCount: number,
  mediaSource: MediaSourceInfo | null | undefined,
): boolean => pendingCount === 1 && !mediaSource?.Id;
