import type { Api } from "@jellyfin/sdk";
import { getMediaInfoApi } from "@jellyfin/sdk/lib/utils/api";
import { isAxiosError } from "axios";
import {
  LIVE_STREAM_CLOSE_ATTEMPTS,
  LIVE_STREAM_CLOSE_RETRY_DELAY_MS,
} from "@/constants/Playback";

export type CloseLiveStreamOptions = {
  attempts?: number;
  /** Before the first retry, doubled each time. */
  retryDelayMs?: number;
};

/**
 * Gives one live stream reference back. Not idempotent (the server counts a
 * reference per negotiation), so it is retried only when no answer came at
 * all; any status means it was handled. A lost answer can then drop a second
 * reference, a risk taken so a lost close does not hold the tuner.
 */
export async function closeLiveStream(
  api: Api,
  liveStreamId: string,
  {
    attempts = LIVE_STREAM_CLOSE_ATTEMPTS,
    retryDelayMs = LIVE_STREAM_CLOSE_RETRY_DELAY_MS,
  }: CloseLiveStreamOptions = {},
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await getMediaInfoApi(api).closeLiveStream({ liveStreamId });
      return;
    } catch (error) {
      const unanswered = isAxiosError(error) && !error.response;
      if (!unanswered || attempt >= attempts) throw error;
      const wait = retryDelayMs * 2 ** (attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}
