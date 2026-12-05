import type { TFunction } from "i18next";
import type {
  ReceiverLoadError,
  ReceiverLoadOutcome,
} from "@/features/casting/jellyfinReceiver";

export const receiverLoadErrorMessage = (
  t: TFunction,
  error: ReceiverLoadError,
): string => {
  switch (error) {
    case "playback_info_failed":
      return t("player.chromecast_playback_request_failed");
    case "playback_failed":
      return t("player.chromecast_playback_failed");
    default:
      return t("player.could_not_create_stream_for_chromecast");
  }
};

/** Null when the cast started or a newer one replaced it. */
export const castNotStartedMessage = (
  t: TFunction,
  outcome: ReceiverLoadOutcome,
): string | null => {
  switch (outcome.status) {
    case "failed":
      return receiverLoadErrorMessage(t, outcome.error);
    case "timed_out":
      return t("player.chromecast_did_not_start");
    default:
      return null;
  }
};
